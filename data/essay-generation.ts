import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDatabase } from "../lib/neon/database";
import { completedEssays, essayFingerprints, essayKinds, essayOutlines, needsEssay, personalizeEssays,
  type EssaySet, type EssaySource } from "../lib/workspace/essays";
import { MAX_TEMPLATE_LENGTH, normalizeAnswers, validateStep } from "../lib/workspace/model";
import { ANSWER_STEPS } from "../lib/workspace/step-progress";
import { providerEssayOutlines } from "../lib/assistant/essays";
import { applicantDetails, applications } from "../src/db/schema";
import { lockApplication, ownedDraft, WorkspaceError, type WorkspaceTransaction } from "./workspace-state";

async function savedAnswers(tx: WorkspaceTransaction, userId: string, id: string) {
  const [details] = await tx.select({ answers: applicantDetails.answers }).from(applicantDetails)
    .where(and(eq(applicantDetails.applicationId, id), eq(applicantDetails.ownerId, userId)));
  if (!details) throw new WorkspaceError("unavailable");
  return normalizeAnswers(details.answers);
}

function requestKey(fingerprints: ReturnType<typeof essayFingerprints>) {
  return essayKinds.map(kind => fingerprints[kind]).join("|");
}

export async function reserveEssayGeneration(userId: string, id: string, source: EssaySource) {
  return getDatabase().transaction(async tx => {
    const draft = await lockApplication(tx, userId, id);
    const answers = await savedAnswers(tx, userId, id);
    const incomplete = ANSWER_STEPS.filter(step => Object.keys(validateStep(step, answers)).length);
    if (incomplete.length) return { status: "incomplete", incomplete } as const;
    const fingerprints = essayFingerprints(answers);
    if (!essayKinds.some(kind => needsEssay(draft.templates[kind], fingerprints[kind], source))) return { status: "ready" } as const;
    const fingerprint = requestKey(fingerprints);
    const lease = draft.essayGeneration;
    if (lease && lease.until > Date.now() && lease.fingerprint === fingerprint) {
      return lease.failed ? { status: "fallback" } as const : { status: "pending" } as const;
    }
    const token = randomUUID();
    await tx.update(applications).set({ essayGeneration: { token, fingerprint, until: Date.now() + 100_000 } })
      .where(ownedDraft(userId, id));
    const outlines = essayOutlines(answers);
    return { status: "reserved", token, outlines, providerOutlines: source === "openai" ? providerEssayOutlines(outlines, answers) : outlines } as const;
  });
}

export async function finishEssayGeneration(userId: string, id: string, token: string, requestedSource: EssaySource,
  output: EssaySet, retryAt?: number) {
  return getDatabase().transaction(async tx => {
    const draft = await lockApplication(tx, userId, id);
    if (draft.essayGeneration?.token !== token) return "changed" as const;
    const answers = await savedAnswers(tx, userId, id);
    const fingerprints = essayFingerprints(answers);
    if (draft.essayGeneration.fingerprint !== requestKey(fingerprints) ||
        ANSWER_STEPS.some(step => Object.keys(validateStep(step, answers)).length)) {
      await tx.update(applications).set({ essayGeneration: null }).where(ownedDraft(userId, id));
      return "changed" as const;
    }
    // Re-read each essay under the lock so an edit saved while OpenAI was running survives.
    let personalized = personalizeEssays(output, answers);
    if (essayKinds.some(kind => Object.values(personalized[kind]).some(text => text.length > MAX_TEMPLATE_LENGTH))) {
      personalized = personalizeEssays(essayOutlines(answers), answers);
      retryAt = Date.now() + 15 * 60_000;
    }
    const source = retryAt ? "local" : requestedSource;
    const templates = completedEssays(draft.templates, personalized, fingerprints, source);
    const essayGeneration = retryAt ? { ...draft.essayGeneration, failed: true, until: retryAt } : null;
    // A background write must not invalidate an applicant currently editing a different step or language.
    await tx.update(applications).set({ templates, essayGeneration })
      .where(ownedDraft(userId, id));
    return retryAt ? "fallback" as const : "ready" as const;
  });
}

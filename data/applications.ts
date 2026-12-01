import "server-only";
import { and, asc, eq, gt } from "drizzle-orm";
import { getDatabase } from "../lib/neon/database";
import { emptyAnswers, GUIDE_VERSION, isRequiredEvidence, missingRequiredEvidence, normalizeAnswers, type Answers, type Step } from "../lib/workspace/model";
import type { RegistrationMode, TripPurpose } from "../lib/workspace/draft-start";
import { invalidateChangedWording, type EnglishWording } from "../lib/workspace/handoff";
import { mergeEssayEdits, type EssayEdits } from "../lib/workspace/essays";
import { applicantDetails, applicationAccounts, applications, documents, evidenceItems } from "../src/db/schema";
import { discardApplication, lockApplication, newExpiry, ownedDraft, validId, WorkspaceError } from "./workspace-state";
export { WorkspaceError } from "./workspace-state";

const summary = {
  id: applications.id, revision: applications.revision, lastStep: applications.lastStep,
  createdAt: applications.createdAt, updatedAt: applications.updatedAt, expiresAt: applications.expiresAt,
  guideVersion: applications.guideVersion, age: applications.age, travellerCount: applications.travellerCount,
};
const fileSummary = {
  id: documents.id, evidenceKey: documents.evidenceKey, kind: documents.kind, originalId: documents.originalId,
  fileName: documents.fileName, mediaType: documents.mediaType, size: documents.size, createdAt: documents.createdAt,
  intendedUse: documents.intendedUse, language: documents.language, fileInspection: documents.fileInspection,
  referenceOnly: documents.referenceOnly,
};

const accountApplication = and(eq(applicationAccounts.applicationId, applications.id), eq(applicationAccounts.ownerId, applications.ownerId));

export async function getApplicationAccount(ownerId: string) {
  const [account] = await getDatabase().select({ applicationId: applicationAccounts.applicationId,
    accountType: applicationAccounts.accountType }).from(applicationAccounts).where(eq(applicationAccounts.ownerId, ownerId));
  return account ?? null;
}

export async function listApplications(ownerId: string) {
  const rows = await getDatabase().select({
    ...summary, accountType: applicationAccounts.accountType, answers: applicantDetails.answers,
  }).from(applications)
    .innerJoin(applicationAccounts, accountApplication)
    .leftJoin(applicantDetails, and(eq(applicantDetails.applicationId, applications.id),
      eq(applicantDetails.ownerId, applications.ownerId)))
    .where(eq(applications.ownerId, ownerId));
  const now = Date.now();
  return rows.map(({ answers, ...draft }) => ({
    ...draft,
    expired: draft.expiresAt.getTime() <= now,
    purpose: answers?.purpose ?? "",
    arrivalDate: answers?.arrivalDate ?? "",
    departureDate: answers?.departureDate ?? "",
  }));
}

export async function getApplication(ownerId: string, id: string) {
  if (!validId(id)) return null;
  return getDatabase().transaction(async tx => {
    const [draft] = await tx.select({ ...summary, accountType: applicationAccounts.accountType, templates: applications.templates })
      .from(applications).innerJoin(applicationAccounts, accountApplication)
      .where(and(eq(applications.id, id), eq(applications.ownerId, ownerId), gt(applications.expiresAt, new Date())))
      .for("share", { of: applications });
    if (!draft || draft.expiresAt.getTime() <= Date.now()) return null;
    const [details] = await tx.select({ answers: applicantDetails.answers, englishWording: applicantDetails.englishWording }).from(applicantDetails)
      .where(and(eq(applicantDetails.applicationId, id), eq(applicantDetails.ownerId, ownerId)));
    const items = await tx.select({ key: evidenceItems.evidenceKey, note: evidenceItems.note, notApplicable: evidenceItems.notApplicable }).from(evidenceItems)
      .where(and(eq(evidenceItems.applicationId, id), eq(evidenceItems.ownerId, ownerId)));
    const files = await tx.select(fileSummary).from(documents).where(and(eq(documents.applicationId, id),
      eq(documents.ownerId, ownerId), eq(documents.state, "ready"))).orderBy(asc(documents.createdAt));
    return { ...draft, answers: normalizeAnswers(details?.answers), englishWording: details?.englishWording ?? {}, documents: files,
      notApplicable: Object.fromEntries(items.filter(item => item.notApplicable).map(item => [item.key, true])) as Record<string, boolean>,
      notes: Object.fromEntries(items.map(item => [item.key, item.note])) as Record<string, string> };
  });
}
export type ApplicationDetail = NonNullable<Awaited<ReturnType<typeof getApplication>>>;
export type ApplicationSummary = Awaited<ReturnType<typeof listApplications>>[number];

export type ApplicationRegistration = {
  accountType: RegistrationMode; purpose?: TripPurpose; age: number | null; travellerCount: number | null;
};

export async function createApplication(ownerId: string, input: ApplicationRegistration) {
  return getDatabase().transaction(async tx => {
    const scope = eq(applicationAccounts.ownerId, ownerId);
    await tx.insert(applicationAccounts).values({ ownerId, accountType: input.accountType }).onConflictDoNothing();
    const [account] = await tx.select().from(applicationAccounts).where(scope).for("update");
    if (account.applicationId) {
      const draft = await lockApplication(tx, ownerId, account.applicationId);
      return { id: draft.id, lastStep: draft.lastStep };
    }
    const createdAt = new Date();
    const [draft] = await tx.insert(applications).values({ ownerId, guideVersion: GUIDE_VERSION, age: input.age,
      travellerCount: input.travellerCount, createdAt, updatedAt: createdAt, expiresAt: newExpiry(createdAt) })
      .returning({ id: applications.id, lastStep: applications.lastStep });
    await tx.insert(applicantDetails).values({ ownerId, applicationId: draft.id, answers: { ...emptyAnswers(), purpose: input.purpose ?? "" } });
    await tx.update(applicationAccounts).set({ applicationId: draft.id }).where(scope);
    return draft;
  });
}

export interface ApplicationChanges {
  lastStep: Step;
  answers?: Partial<Answers>;
  englishWording?: EnglishWording;
  notes?: Record<string, string>;
  notApplicable?: Record<string, boolean>;
  requireCompleteEvidence?: boolean;
  templates?: EssayEdits;
}

export class MissingEvidenceError extends Error {
  constructor(public readonly keys: string[]) {
    super("Required evidence is incomplete");
  }
}

export async function saveApplication(ownerId: string, id: string, revision: number, changes: ApplicationChanges) {
  return getDatabase().transaction(async tx => {
    const draft = await lockApplication(tx, ownerId, id);
    if (draft.revision !== revision) throw new WorkspaceError("conflict");
    if (changes.answers || changes.englishWording) {
      const scope = and(eq(applicantDetails.applicationId, id), eq(applicantDetails.ownerId, ownerId));
      const [old] = await tx.select({ answers: applicantDetails.answers, englishWording: applicantDetails.englishWording })
        .from(applicantDetails).where(scope);
      if (!old) throw new WorkspaceError("unavailable");
      const previous = normalizeAnswers(old.answers);
      const answers = normalizeAnswers({ ...previous, ...changes.answers });
      const englishWording = invalidateChangedWording({ ...old.englishWording, ...changes.englishWording }, previous, answers);
      await tx.update(applicantDetails).set({ answers, englishWording }).where(scope);
    }
    const evidenceKeys = new Set([...Object.keys(changes.notes ?? {}), ...Object.keys(changes.notApplicable ?? {})]);
    for (const evidenceKey of evidenceKeys) {
      const note = changes.notes?.[evidenceKey];
      const notApplicable = changes.notApplicable?.[evidenceKey];
      if (notApplicable !== undefined && (!isRequiredEvidence(evidenceKey) || typeof notApplicable !== "boolean")) {
        throw new WorkspaceError("invalid");
      }
      const entry = { note, notApplicable };
      await tx.insert(evidenceItems).values({ ownerId, applicationId: id, evidenceKey, ...entry })
        .onConflictDoUpdate({ target: [evidenceItems.applicationId, evidenceItems.evidenceKey], set: entry,
          setWhere: eq(evidenceItems.ownerId, ownerId) });
    }
    if (changes.requireCompleteEvidence) {
      const originals = await tx.select({ key: documents.evidenceKey }).from(documents).where(and(
        eq(documents.applicationId, id), eq(documents.ownerId, ownerId), eq(documents.state, "ready"),
        eq(documents.kind, "original"), eq(documents.referenceOnly, false),
      ));
      const waived = await tx.select({ key: evidenceItems.evidenceKey }).from(evidenceItems).where(and(
        eq(evidenceItems.applicationId, id), eq(evidenceItems.ownerId, ownerId), eq(evidenceItems.notApplicable, true),
      ));
      const missing = missingRequiredEvidence(new Set(originals.map(file => file.key)), Object.fromEntries(waived.map(item => [item.key, true])));
      if (missing.length) throw new MissingEvidenceError(missing);
    }
    const now = new Date();
    const [changed] = await tx.update(applications).set({
      lastStep: changes.lastStep, templates: mergeEssayEdits(draft.templates, changes.templates),
      revision: revision + 1, updatedAt: now,
    }).where(ownedDraft(ownerId, id)).returning(summary);
    return changed;
  });
}

export async function resumeApplication(ownerId: string, id: string) {
  return getDatabase().transaction(async tx => {
    const { lastStep, expiresAt } = await lockApplication(tx, ownerId, id);
    return { lastStep, expiresAt };
  });
}

export async function deleteApplication(ownerId: string, id: string) {
  return getDatabase().transaction(async tx => {
    if (!validId(id)) throw new WorkspaceError("unavailable");
    const [account] = await tx.select({ id: applicationAccounts.applicationId }).from(applicationAccounts)
      .where(and(eq(applicationAccounts.ownerId, ownerId), eq(applicationAccounts.applicationId, id))).for("update");
    if (!account) throw new WorkspaceError("unavailable");
    // Serialize with outstanding file writes. Expired data can still be explicitly removed by its owner.
    await tx.select({ id: applications.id }).from(applications).where(ownedDraft(ownerId, id)).for("update");
    await discardApplication(tx, ownerId, id);
  });
}

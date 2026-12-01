import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { getApplication } from "@/data/applications";
import { DraftAssistantBridge } from "@/components/application-assistant";
import { DraftEditor } from "@/components/workspace/draft-editor";
import type { GroupedFiles } from "@/components/workspace/evidence-checklist";
import { buildEvidenceFile } from "@/lib/workspace/storage";
import { STEP_FIELDS, STEPS, legacyFields } from "@/lib/workspace/model";
import { answerProgress } from "@/lib/workspace/step-progress";
import { buildAssistantDraftSnapshot } from "@/lib/assistant/draft-answers";

export const metadata = { title: "申请准备工作区" };
// Allow a full evidence ZIP to stream to private storage before returning its download link.
export const maxDuration = 180;

export default async function DraftPage({ params }: { params: Promise<{id: string; step: string}> }) {
  const { userId, sessionId } = await auth.protect();
  const {id, step: routeStep} = await params;
  const step = STEPS.find((value) => value === routeStep);
  if (!step) notFound();
  const draft = await getApplication(userId, id);
  if (!draft) notFound();
  const needsEvidence = step === "evidence" || step === "review";
  const needsTemplates = step === "templates" || step === "review";
  const files: GroupedFiles = {};
  if (needsEvidence) {
    for (const item of draft.documents) {
      (files[item.evidenceKey] ??= []).push(buildEvidenceFile(item, id));
    }
  }
  const keys = step === "evidence" ? ["purpose", "payer"] as const : [...STEP_FIELDS[step], ...legacyFields(step, draft.answers)];
  const answers = needsTemplates ? draft.answers : Object.fromEntries(keys.map((key) => [key, draft.answers[key]]));
  return (
    <>
      <DraftAssistantBridge draftId={id} step={step} sessionId={sessionId}
        snapshot={buildAssistantDraftSnapshot(draft)} />
      <DraftEditor key={id + step} id={id} step={step} revision={draft.revision} initialAnswers={answers}
        initialWording={step === "review" ? draft.englishWording : {}}
        progress={{ identity: answerProgress("identity", draft.answers), visit: answerProgress("visit", draft.answers),
          funding: answerProgress("funding", draft.answers) }}
        initialNotes={needsEvidence ? draft.notes : {}} initialTemplates={needsTemplates ? draft.templates : {}}
        initialNotApplicable={needsEvidence ? draft.notApplicable : {}}
        updatedAt={draft.updatedAt.toISOString()} expiresAt={draft.expiresAt.toISOString()} files={files} />
    </>
  );
}

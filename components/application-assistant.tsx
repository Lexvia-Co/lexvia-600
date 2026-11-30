"use client";

import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { createContext, Suspense, useContext, useLayoutEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { AssistantDraftSnapshot } from "@/lib/assistant/draft-answers";
import { STEPS, type Step } from "@/lib/workspace/model";
import { PreparationAssistant } from "./workspace/preparation-assistant";
import { useAssistantConversation } from "./workspace/assistant-session";

export type AssistantDraft = {
  draftId: string;
  step: Step;
  sessionId: string;
  snapshot: AssistantDraftSnapshot;
};

const RegisterDraft = createContext<Dispatch<SetStateAction<AssistantDraft | null>> | null>(null);

export function DraftAssistantBridge({ draftId, step, sessionId, snapshot }: AssistantDraft) {
  const register = useContext(RegisterDraft);
  useLayoutEffect(() => {
    const draft = { draftId, step, sessionId, snapshot };
    register?.(draft);
    return () => register?.(current => current === draft ? null : current);
  }, [register, draftId, step, sessionId, snapshot]);
  return null;
}

function AssistantForPage({ draft }: { draft: AssistantDraft | null }) {
  const pathname = usePathname();
  const { sessionId, isLoaded } = useAuth();
  const [identity, setIdentity] = useState({ sessionId: sessionId ?? null, generation: 0 });
  if (isLoaded && identity.sessionId !== (sessionId ?? null)) {
    // A guest can carry their public conversation into their own first sign-in.
    // Switching or leaving an authenticated session starts a fresh conversation.
    setIdentity({ sessionId: sessionId ?? null, generation: identity.generation + (identity.sessionId ? 1 : 0) });
  }
  const segments = pathname.split("/");
  const draftStep = segments[1] === "applications" && segments.length === 4
    ? STEPS.find(step => step === segments[3]) : undefined;
  const draftId = draftStep ? segments[2] : null;
  const activeDraft = isLoaded && draft?.sessionId === sessionId && draft?.draftId === draftId && draft?.step === draftStep
    ? draft : null;

  const key = !isLoaded && identity.sessionId ? "loading" : identity.generation;
  return <SessionAssistant key={key} sessionId={sessionId ?? null} draftId={draftId} draft={activeDraft} />;
}

function SessionAssistant({ draftId, sessionId, draft }: { draftId: string | null; sessionId: string | null; draft: AssistantDraft | null }) {
  const general = useAssistantConversation(null);
  return <PreparationAssistant key={JSON.stringify([sessionId, draftId])} draft={draft} generalConversation={general} />;
}

export function ApplicationAssistantProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<AssistantDraft | null>(null);
  return <RegisterDraft.Provider value={setDraft}>
    {children}
    <Suspense><AssistantForPage draft={draft} /></Suspense>
  </RegisterDraft.Provider>;
}

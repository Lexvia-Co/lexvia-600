"use client";

import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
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

type HelpTopic = { passageId: string; activation: number };
type HelpRequest = { topic: HelpTopic | null; trigger?: HTMLElement };
type HelpControls = {
  open: boolean;
  openHelp: (passageId?: string, trigger?: HTMLElement) => void;
  closeHelp: () => void;
};
const HelpContext = createContext<HelpControls | null>(null);

export function useApplicationAssistant() {
  const controls = useContext(HelpContext);
  if (!controls) throw new Error("ApplicationAssistantProvider is required");
  return controls;
}

export function ApplicationHelpButton({ id = "application-help-trigger", className = "nav-link", children = "申请帮助" }: {
  id?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { open, openHelp, closeHelp } = useApplicationAssistant();
  return <Button id={id} type="button" variant="ghost" size="sm" className={className}
    aria-expanded={open} aria-controls={open ? "application-help-panel" : undefined}
    onClick={event => open ? closeHelp() : openHelp(undefined, event.currentTarget)}>{children}</Button>;
}

export function DraftAssistantBridge({ draftId, step, sessionId, snapshot }: AssistantDraft) {
  const register = useContext(RegisterDraft);
  useLayoutEffect(() => {
    const draft = { draftId, step, sessionId, snapshot };
    register?.(draft);
    return () => register?.(current => current === draft ? null : current);
  }, [register, draftId, step, sessionId, snapshot]);
  return null;
}

type HelpPanelProps = {
  open: boolean;
  topic: HelpTopic | null;
  onClose: () => void;
  onNavigate: () => void;
};

function AssistantForPage({ draft, onNavigate, ...panel }: { draft: AssistantDraft | null } & HelpPanelProps) {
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

  useLayoutEffect(() => onNavigate, [pathname, sessionId, onNavigate]);
  const key = !isLoaded && identity.sessionId ? "loading" : identity.generation;
  return <SessionAssistant key={key} sessionId={sessionId ?? null} draftId={draftId} draft={activeDraft}
    onNavigate={onNavigate} {...panel} />;
}

function SessionAssistant({ draftId, sessionId, draft, ...panel }: { draftId: string | null; sessionId: string | null; draft: AssistantDraft | null } & HelpPanelProps) {
  const general = useAssistantConversation(null);
  return <PreparationAssistant key={JSON.stringify([sessionId, draftId])} draft={draft} generalConversation={general} {...panel} />;
}

export function ApplicationAssistantProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<AssistantDraft | null>(null);
  const [request, setRequest] = useState<HelpRequest | null>(null);
  const activation = useRef(0);
  const openHelp = (passageId?: string, trigger?: HTMLElement) => {
    const topic = passageId ? { passageId, activation: ++activation.current } : null;
    setRequest({ topic, trigger });
  };
  const dismiss = useCallback(() => setRequest(null), []);
  const close = () => {
    const trigger = request?.trigger;
    dismiss();
    requestAnimationFrame(() => {
      const target = trigger?.isConnected && trigger.getClientRects().length ? trigger : document.getElementById("application-help-trigger");
      target?.focus({ preventScroll: true });
    });
  };
  return <RegisterDraft.Provider value={setDraft}>
    <HelpContext.Provider value={{ open: !!request, openHelp, closeHelp: dismiss }}>
      {children}
      <Suspense><AssistantForPage draft={draft} open={!!request} topic={request?.topic ?? null}
        onClose={close} onNavigate={dismiss} /></Suspense>
    </HelpContext.Provider>
  </RegisterDraft.Provider>;
}

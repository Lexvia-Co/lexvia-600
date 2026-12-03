"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { askOpenAiAssistant } from "@/app/assistant/actions";
import { publicConversationContext, reviewedQuestion, reviewedTopic, reviewedTopicAnswer, type ConversationExchange } from "@/lib/assistant/conversation";
import { answerRequestedDraftTools, answerSavedDraftTurn, needsOpenDraft } from "@/lib/assistant/draft-answers";
import { thirdPartyDataReply } from "@/lib/assistant/privacy";
import type { AssistantDraft } from "../application-assistant";

export type GuideReply = Awaited<ReturnType<typeof askOpenAiAssistant>>;
export type Conversation = ReturnType<typeof useAssistantConversation>;

const clarifyField: GuideReply = { kind: "clarify", passageIds: [],
  clarification: "你想核对申请里的哪一项？",
  suggestedQuestions: ["我填写的旅行日期是什么？", "我的申请计划去哪些城市？", "我旅行的预算是多少？", "我已经上传了哪些材料？"] };

export function useAssistantConversation(draft: AssistantDraft | null, initial?: readonly ConversationExchange[]) {
  const [exchanges, setExchanges] = useState<ConversationExchange[]>(() => initial?.filter(turn => turn.result && turn.result.kind !== "draft" && !turn.privateRequest) ?? []);
  const [question, setQuestion] = useState("");
  const activeRequest = useRef<symbol | null>(null);
  const lastActivation = useRef<{ id: string; activation: number } | null>(null);
  const activeDraft = useRef<AssistantDraft | null>(draft);
  useLayoutEffect(() => {
    activeDraft.current = draft;
    return () => { activeDraft.current = null; };
  }, [draft]);

  const selectTopic = useCallback((id: string, activation: number) => {
    const passage = reviewedTopic(id);
    if (!passage || (lastActivation.current?.id === id && lastActivation.current.activation === activation)) return;
    lastActivation.current = { id, activation };
    activeRequest.current = null;
    setExchanges(current => {
      const completed = current.at(-1)?.result ? current : current.slice(0, -1);
      if (completed.at(-1)?.reviewedTopicId === id) return completed;
      return [...completed, { question: passage.question, reviewedTopicId: id, result: reviewedTopicAnswer(passage) }];
    });
  }, []);

  async function submit(question: string) {
    const text = question.trim();
    if (activeRequest.current || !text || text.length > 500) return;
    const reviewed = reviewedQuestion(text);
    if (reviewed) {
      setExchanges(current => [...current, { question: text, reviewedTopicId: reviewed.id, result: reviewedTopicAnswer(reviewed) }]);
      return;
    }
    const request = Symbol();
    activeRequest.current = request;
    setExchanges(previous => [...previous, { question: text }]);
    const previous = exchanges.at(-1)?.result;
    const privacyReply = thirdPartyDataReply(text);
    const privateAnswer = !privacyReply && draft && answerSavedDraftTurn(text, draft.step, draft.snapshot,
      previous?.kind === "draft" ? previous.topic : undefined);
    const savedLookup = !privateAnswer && needsOpenDraft(text);
    let sentToOpenAI = false;
    let privateRequest = Boolean(privacyReply || savedLookup);
    let result: NonNullable<ConversationExchange["result"]>;
    if (privacyReply) {
      result = { kind: "answered", text: privacyReply, passageIds: [] };
    } else if (privateAnswer) {
      result = { kind: "draft", ...privateAnswer };
    } else if (savedLookup && !draft) {
      result = { kind: "open-draft", passageIds: [] };
    } else {
      try {
        const remote = await askOpenAiAssistant({
          question: text, draftId: draft?.draftId, step: draft?.step, ...publicConversationContext(exchanges),
        });
        if (remote.kind === "draft-tools") {
          privateRequest = true;
          if (activeRequest.current !== request) return;
          const current = activeDraft.current;
          const matches = draft && current && current.sessionId === draft.sessionId
            && current.draftId === draft.draftId && current.step === draft.step;
          const saved = matches ? answerRequestedDraftTools(remote.tools ?? [], text, current.step, current.snapshot) : null;
          result = saved ? { kind: "draft", ...saved } : clarifyField;
        } else if (savedLookup && (remote.kind === "answered" || remote.kind === "clarify")) {
          result = clarifyField;
        } else {
          result = remote;
          sentToOpenAI = Boolean(remote.provider || remote.selected || remote.calculated || remote.paragraphs?.length);
        }
      } catch {
        result = { kind: "unavailable", passageIds: [] };
      }
    }
    if (activeRequest.current !== request) return;
    activeRequest.current = null;
    setExchanges(current => [...current.slice(0, -1), { question: text, result, sentToOpenAI, privateRequest }]);
  }

  function clear() {
    activeRequest.current = null;
    setExchanges([]);
    setQuestion("");
  }

  const pending = exchanges.length > 0 && !exchanges.at(-1)?.result;
  return { exchanges, question, setQuestion, selectTopic, submit, clear, pending };
}

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { askOpenAiAssistant } from "@/app/assistant/actions";
import { answerRequestedDraftTools, answerSavedDraftTurn, needsOpenDraft, type DraftTopic } from "@/lib/assistant/draft-answers";
import { thirdPartyDataReply } from "@/lib/assistant/privacy";
import { reviewedPassages } from "@/lib/workspace/assistant-library";
import type { AssistantDraft } from "../application-assistant";

export type GuideReply = Awaited<ReturnType<typeof askOpenAiAssistant>> & { suggestedQuestions?: readonly string[] };
type DraftReply = { kind: "draft"; text: string; topic: DraftTopic };
type Reply = GuideReply | DraftReply;
type Exchange = {
  question: string;
  result?: Reply;
  sentToOpenAI?: boolean;
  privateRequest?: boolean;
};
export type Conversation = ReturnType<typeof useAssistantConversation>;

const passages = new Map(reviewedPassages.map(passage => [passage.id, passage]));
const clarifyField: GuideReply = { kind: "clarify", passageIds: [],
  clarification: "你想核对申请里的哪一项？",
  suggestedQuestions: ["我填写的旅行日期是什么？", "我的申请计划去哪些城市？", "我旅行的预算是多少？", "我已经上传了哪些材料？"] };

function publicHistory(exchanges: readonly Exchange[]) {
  return exchanges.flatMap(({ question, result, sentToOpenAI, privateRequest }) => {
    if (!sentToOpenAI || privateRequest || !result) return [];
    if (result.kind === "clarify" && result.clarification) {
      return [{ question, answer: result.clarification, passageIds: [] }];
    }
    if (result.kind !== "answered") return [];
    const answer = result.text ?? result.paragraphs?.map(p => p.text).join("\n")
      ?? result.passageIds.map(id => passages.get(id)?.answer).filter(Boolean).join("\n");
    return answer ? [{ question, answer: answer.slice(0, 1600), passageIds: result.passageIds.slice(0, 6) }] : [];
  }).slice(-3);
}

export function useAssistantConversation(draft: AssistantDraft | null, initial?: readonly Exchange[]) {
  const [exchanges, setExchanges] = useState<Exchange[]>(() => initial?.filter(turn => turn.result && turn.result.kind !== "draft" && !turn.privateRequest) ?? []);
  const [question, setQuestion] = useState("");
  const activeRequest = useRef<symbol | null>(null);
  const activeDraft = useRef<AssistantDraft | null>(draft);
  useLayoutEffect(() => {
    activeDraft.current = draft;
    return () => { activeDraft.current = null; };
  }, [draft]);

  async function submit(question: string) {
    const text = question.trim();
    if (activeRequest.current || !text || text.length > 500) return;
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
    let result: Reply;
    if (privacyReply) {
      result = { kind: "answered", text: privacyReply, passageIds: [] };
    } else if (privateAnswer) {
      result = { kind: "draft", ...privateAnswer };
    } else if (savedLookup && !draft) {
      result = { kind: "open-draft", passageIds: [] };
    } else {
      const history = publicHistory(exchanges);
      const topics = [...new Set(history.flatMap(turn => turn.passageIds))].slice(-3);
      try {
        const remote = await askOpenAiAssistant({
          question: text, draftId: draft?.draftId, step: draft?.step, history, recentPassageIds: topics,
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
  return { exchanges, question, setQuestion, submit, clear, pending };
}

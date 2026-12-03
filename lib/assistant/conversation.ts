import { reviewedPassages, type ReviewedPassage } from "../workspace/assistant-library";
import type { DraftTopic } from "./draft-answers";
import type { PilotReply } from "./pilot";
import { redactAssistantQuestion } from "./privacy";

type DraftReply = { kind: "draft"; text: string; topic: DraftTopic };
export type ConversationExchange = {
  question: string;
  result?: PilotReply | DraftReply;
  reviewedTopicId?: string;
  sentToOpenAI?: boolean;
  privateRequest?: boolean;
};

const passages = new Map(reviewedPassages.map(passage => [passage.id, passage]));
const questions = new Map(reviewedPassages.map(passage => [passage.question, passage]));
const relatedIds: Record<string, string[]> = {
  "general.start": ["workspace.accounts", "general.materials"],
  "general.materials": ["evidence.checklist", "evidence.translations"],
  "visit.itinerary": ["visit.dates", "visit.tickets"],
  "evidence.return": ["workspace.essays", "evidence.checklist"],
  "evidence.bank-translation": ["evidence.translator", "evidence.scans"],
  "evidence.translations": ["evidence.translator", "evidence.bank-translation"],
};

export function reviewedTopic(id: string) {
  return passages.get(id);
}

export function reviewedQuestion(question: string) {
  return questions.get(question.trim());
}

export function reviewedTopicAnswer(passage: ReviewedPassage): PilotReply {
  const suggestedQuestions = relatedIds[passage.id]?.map(id => passages.get(id)!.question);
  return { kind: "answered", passageIds: [passage.id], ...(suggestedQuestions && { suggestedQuestions }) };
}

export function publicConversationContext(exchanges: readonly ConversationExchange[]) {
  const topicIndex = exchanges.findLastIndex(turn => turn.reviewedTopicId !== undefined);
  const previousPassageId = exchanges[topicIndex]?.reviewedTopicId;
  // Selecting a new topic starts its own public context. Draft answers and
  // pending requests never form part of the provider's conversation history.
  const history = exchanges.slice(Math.max(0, topicIndex)).flatMap(({ question, result, sentToOpenAI, privateRequest }) => {
    if (!sentToOpenAI || privateRequest || !result) return [];
    if (result.kind !== "clarify" && result.kind !== "answered") return [];
    const publicQuestion = redactAssistantQuestion(question);
    if (!publicQuestion) return [];
    const answer = result.kind === "clarify" ? result.clarification : result.text ?? result.paragraphs?.map(p => p.text).join("\n")
      ?? result.passageIds.map(id => passages.get(id)?.answer).filter(Boolean).join("\n");
    const publicAnswer = answer && redactAssistantQuestion(answer);
    return publicAnswer ? [{ question: publicQuestion.slice(0, 500), answer: publicAnswer.slice(0, 1600),
      passageIds: result.kind === "answered" ? result.passageIds.slice(0, 6) : [] }] : [];
  }).slice(-3);
  const recentPassageIds = [...new Set(history.flatMap(turn => turn.passageIds))].slice(-3);
  return { previousPassageId, history, recentPassageIds };
}

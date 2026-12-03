import "server-only";
import type { AssistantAuthorization, AssistantQuota } from "../../data/assistant-usage";
import { reviewedPassages, searchPassages } from "../workspace/assistant-library";
import { STEPS, type Step } from "../workspace/model";
import { isDocumentId } from "../workspace/storage-policy";
import type { AssistantProvider } from "./access";
import { needsOpenDraft, type DraftTopic } from "./draft-answers";
import { thirdPartyDataReply } from "./privacy";
import { answerLocalPreparationQuestion } from "./local-conversation";
import { composeReviewedAnswer, redactAssistantQuestion, type CitedParagraph, type PublicTurn } from "./provider";

export interface PilotQuestion {
  draftId: string;
  step: Step;
  question: string;
  previousPassageId?: string;
  recentPassageIds?: string[];
  consent: boolean;
  consentedProvider?: AssistantProvider;
  history?: PublicTurn[];
}
export type PreparationQuestion = Omit<PilotQuestion, "draftId" | "step"> & {
  draftId?: string;
  step?: Step;
};
export type AssistantMessage = Omit<PreparationQuestion, "consent" | "consentedProvider">;
type Authorize = (needsProvider: boolean) => Promise<AssistantAuthorization>;

export interface PilotReply {
  kind: "answered" | "clarify" | "library" | "unavailable" | "quota" | "invalid" | "open-draft" | "draft-tools";
  passageIds: string[];
  paragraphs?: CitedParagraph[];
  text?: string;
  clarification?: string;
  suggestedQuestions?: readonly string[];
  quota?: AssistantQuota;
  provider?: AssistantProvider;
  calculated?: true;
  selected?: true;
  tools?: DraftTopic[];
}

const passageById = new Map(reviewedPassages.map(passage => [passage.id, passage]));
const bareFollowUp = /^(?:那|请问|好的|嗯)?(?:这个|那个|这些|它们|然后|下一步|之后|为什么|怎么做|怎么办|接下来)(?:呢|吗|呀)?[?？。！!]*$/u;
const referencesEarlier = /^(?:那|如果|刚才|上面|这个|那个|它们|同一|刚刚|再|还有|还要|也要|能否再|能不能再|可以再|改成|换成|改得|短一点|正式一点|what about|and |make it|shorter)/iu;
const asksAboutRules = /(?:需要|要不要|是否要|必须|一定要).{0,5}(?:翻译|译成|认证|公证|递交|出示|提交)|(?:翻译|译员|译本).{0,8}(?:资格|资质|认可|认证|要求)|(?:签证|申请).{0,5}(?:费用|多少钱|几率|多久批|能不能批|获批|被拒)|(?:does|do|must|need to).{0,25}(?:translation|translated|certified|provide|submit)/iu;
const asksWhatToInclude = /(?:该|要|应|适合|可以|通常|一般).{0,5}(?:写|列|放|交|包含|包括|提到|说明).{0,4}(?:哪些|什么|哪几)|(?:怎么|如何|怎样).{0,4}(?:说明|证明)|(?:需|该|要).{0,4}(?:准备|附上|提供).{0,4}(?:什么|哪些)|what (?:should|does).{0,25}(?:include|contain)|how (?:do|can) I (?:show|demonstrate)/iu;
const requestsExample = /(?:给|写|来|拟|起草).{0,7}(?:一封|一段|一个例子|示例|范文)|帮我(?:写|拟|改)|write (?:an?|me)|draft (?:an?|me)/iu;

function validIds(ids: unknown, max: number) {
  return Array.isArray(ids) && ids.length <= max && Array.from(ids).every(id => passageById.has(id));
}

export function validAssistantMessage(input: AssistantMessage) {
  return !!input && (input.draftId === undefined) === (input.step === undefined)
    && (input.draftId === undefined || isDocumentId(input.draftId)) && (input.step === undefined || STEPS.includes(input.step))
    && typeof input.question === "string" && !!input.question.trim() && input.question.length <= 500
    && (input.previousPassageId === undefined || passageById.has(input.previousPassageId))
    && (input.recentPassageIds === undefined || validIds(input.recentPassageIds, 3))
    && (input.history === undefined || (Array.isArray(input.history) && input.history.length <= 3 && Array.from(input.history).every(turn =>
      turn && typeof turn.question === "string" && turn.question.length <= 500 && validIds(turn.passageIds, 6)
      && (turn.answer === undefined || (typeof turn.answer === "string" && turn.answer.length <= 1600)))));
}

function conversationHistory(input: AssistantMessage): PublicTurn[] {
  return (input.history ?? []).map(turn => {
    const question = redactAssistantQuestion(turn.question);
    const answer = turn.answer && redactAssistantQuestion(turn.answer);
    return { question, passageIds: turn.passageIds, ...(answer ? { answer } : {}) };
  }).filter(turn => turn.question);
}

// The benchmark can exercise the offline baseline and both provider adapters explicitly.
export async function answerPilotQuestion(input: PreparationQuestion, route: AssistantProvider | boolean | null,
  authorize: Authorize, send: typeof fetch = fetch): Promise<PilotReply> {
  if (!validAssistantMessage(input) || typeof input.consent !== "boolean"
      || (input.consentedProvider !== undefined && !["openai", "qwen"].includes(input.consentedProvider))) {
    return { kind: "invalid", passageIds: [] };
  }
  const provider = route === true ? "openai" : route || null;
  const enabled = input.consent && (input.consentedProvider === provider || (route === true && input.consentedProvider === undefined));
  return answerPreparationQuestion(input, enabled ? provider : null, authorize, send);
}

export async function answerPreparationQuestion(input: AssistantMessage, provider: AssistantProvider | null,
  authorize: Authorize, send: typeof fetch = fetch): Promise<PilotReply> {
  if (!validAssistantMessage(input)) return { kind: "invalid", passageIds: [] };
  const privacy = thirdPartyDataReply(input.question);
  if (privacy) return { kind: "answered", text: privacy, passageIds: [] };
  if (!input.draftId && needsOpenDraft(input.question)) return { kind: "open-draft", passageIds: [] };

  const question = redactAssistantQuestion(input.question);
  const history = conversationHistory(input);
  const recentIds = [...(input.recentPassageIds ?? [])];
  if (input.previousPassageId) recentIds.push(input.previousPassageId);
  const recent = [...new Set(recentIds.reverse())].slice(0, 3).reverse().map(id => passageById.get(id)!);
  const followUp = referencesEarlier.test(question) || bareFollowUp.test(question);
  const matches = bareFollowUp.test(question) ? [] : searchPassages(input.question, input.step, recent.map(p => p.id));
  const candidates = [...new Set([...matches.slice(0, 5), ...(followUp ? recent : [])])];
  // Keep references for explicitly selected topics even when the new question uses different terminology.
  if (input.previousPassageId && !candidates.includes(passageById.get(input.previousPassageId)!)) {
    candidates.push(passageById.get(input.previousPassageId)!);
  }
  const direct = matches[0]?.kind !== "guide" ? matches[0] : undefined;
  const priorReferral = !matches.length && followUp && recent.at(-1)?.kind === "referral" ? recent.at(-1) : undefined;
  const referral = direct ?? priorReferral;
  if (referral) return { kind: "answered", passageIds: [referral.id] };
  if (!question) return { kind: "clarify", clarification: "请省略个人身份信息，再描述你想了解的问题。", passageIds: [] };

  if (!provider) {
    const local = answerLocalPreparationQuestion(input.question, history.map(turn => ({
      question: turn.question, answer: turn.answer || turn.passageIds.map(id => passageById.get(id)!.answer).join("\n"),
    })));
    if (local) return { kind: "answered", passageIds: local.passageIds, text: local.text,
      ...(local.kind === "calculation" && { calculated: true }) };
    if (!history.length && /(?:没(?:有)?|未)(?:告诉|给|提供).{0,6}(?:具体|详细|背景|信息)/.test(question)) {
      return { kind: "clarify", passageIds: [] };
    }
    const topic = matches[0] ?? (followUp ? recent.at(-1) : undefined);
    if (topic) return { kind: "answered", passageIds: [topic.id] };
    const suggestions = candidates.length ? candidates : searchPassages("", input.step);
    return { kind: "clarify", passageIds: suggestions.slice(0, 3).map(p => p.id) };
  }

  // A weak or empty keyword match must not prevent semantic interpretation of a new question.
  // Give the model a bounded cross-section of reviewed information when retrieval has little to go on.
  const sources = candidates.filter(p => p.kind !== "referral" && p.kind !== "status" && p.kind !== "current");
  if (!sources.length) sources.push(...reviewedPassages.filter(p => p.kind === "guide").slice(0, 18));
  const bankTranslation = sources[0]?.id === "evidence.bank-translation" && !recentIds.includes("evidence.translations");
  const guides = sources.filter(p => !(bankTranslation && p.id === "evidence.translations"));
  const publicIds = recent.filter(p => guides.includes(p)).map(p => p.id);
  // Let the model interpret ordinary wording and revisions, including requests without a topic match.
  // Official requirements always need a reviewed citation and may never use the free-writing channel.
  const writing = !asksAboutRules.test(question) && (!asksWhatToInclude.test(question) || requestsExample.test(question));

  const started = Date.now();
  let called = false;
  let denial: Exclude<AssistantAuthorization, string> | undefined;
  let outcome: PilotReply["kind"] = "library";
  let usage: Awaited<ReturnType<typeof composeReviewedAnswer>>["usage"] = null;
  try {
    const access = await authorize(true);
    if (access !== "allowed") {
      denial = access === "unavailable" ? undefined : access;
      if (denial && denial.reason !== "invalid-config") {
        outcome = "quota";
        return { kind: outcome, quota: denial, passageIds: [] };
      }
      outcome = "unavailable";
      return { kind: outcome, passageIds: [] };
    }
    called = true;
    const result = await composeReviewedAnswer(input.step, question, publicIds, guides, send, provider, history, writing);
    usage = result.usage;
    if (result.answer?.kind === "draft-tools" && input.draftId) {
      outcome = "draft-tools";
      return { kind: outcome, tools: result.answer.tools, passageIds: [] };
    }
    if (result.answer?.kind === "sources") {
      outcome = "answered";
      return { kind: outcome, passageIds: result.answer.ids, selected: true };
    }
    if (result.answer?.kind === "reviewed") {
      outcome = "answered";
      const passageIds = result.answer.ids;
      return { kind: outcome, passageIds, paragraphs: passageIds.map(passageId =>
        ({ passageId, text: passageById.get(passageId)!.answer })) };
    }
    if (result.answer?.kind === "calculation") {
      outcome = "answered";
      return { kind: outcome, text: result.answer.text, passageIds: [], calculated: true };
    }
    if (result.answer?.kind === "clarify") {
      outcome = "clarify";
      return { kind: outcome, passageIds: [], ...(result.answer.message ? { provider, clarification: result.answer.message } : {}) };
    }
    if (result.answer?.kind === "writing" && result.answer.message) {
      outcome = "answered";
      return { kind: outcome, provider, text: result.answer.message, passageIds: [] };
    }
    if (result.answer?.kind !== "answer") {
      outcome = result.answer?.kind === "unanswered" ? "library" : "unavailable";
      return { kind: outcome, passageIds: [] };
    }
    const paragraphs = result.answer.paragraphs;
    outcome = "answered";
    return { kind: outcome, provider, passageIds: [...new Set(paragraphs.map(p => p.passageId))], paragraphs };
  } catch {
    outcome = "unavailable";
    return { kind: outcome, passageIds: [] };
  } finally {
    console.info("assistant_pilot_request", { outcome, provider, providerCalls: Number(called),
      ...(denial && { quotaReason: denial.reason }),
      ...(denial && "limit" in denial && { quotaLimit: denial.limit, quotaResetsAt: denial.resetsAt }),
      answered: Number(outcome === "answered"), latencyMs: Date.now() - started,
      estimatedCostUsd: called ? usage?.estimatedCostUsd ?? null : 0,
      inputTokens: usage?.inputTokens, outputTokens: usage?.outputTokens });
  }
}

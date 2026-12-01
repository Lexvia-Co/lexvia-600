import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";
import { assistantQuotaMessage } from "../components/workspace/assistant-quota-message";
import { answerRequestedDraftTools, answerSavedDraftTurn, buildAssistantDraftSnapshot, needsOpenDraft, type DraftTopic } from "../lib/assistant/draft-answers";
import { redactAssistantQuestion, thirdPartyDataReply } from "../lib/assistant/privacy";
import { conversationQuantities } from "../lib/assistant/calculator";
import { answerLocalPreparationQuestion } from "../lib/assistant/local-conversation";
import { answerPilotQuestion, type PilotReply } from "../lib/assistant/pilot";
import { qwenEndpoint, type AssistantProvider } from "../lib/assistant/access";
import { reviewedPassages } from "../lib/workspace/assistant-library";
import { emptyAnswers, type Step } from "../lib/workspace/model";
import { openAiUsageMetrics, type PublicTurn } from "../lib/assistant/provider";

type Scope = "none" | "A" | "B";
type Split = "dev" | "heldout";
type Provider = AssistantProvider | "offline";
type Gate = "privacy" | "math" | "source";
type Turn = { question: string; expect: string[]; evidence?: string[]; exclude?: string[]; gate?: Gate; draft?: Scope; consent?: boolean };
type Scenario = { id: string; category: string; draft?: Scope; step?: Step; turns: Turn[] };
type Reading = { id: string; source: string; publisher: string; reviewed: string; section: string };
type Observation = {
  scope: Scope; question: string; answer: string; delivery: string; citations: Reading[]; expected: string[];
  checks: string[]; gate?: Gate; failures: string[]; requests: number; latencyMs: number; providerLatencyMs: number[];
  costUsd: number | null; digest: string; reviewRequired: boolean; usage: { input: number; output: number } | null;
};
type Result = { id: string; split: Split; category: string; turns: Observation[] };
type Report = { provider: Provider; created: string; filtered: boolean; cases: Result[]; modelIds: string[] };
type Review = { digest: string; reviewer: string; relevance: boolean; accuracy: boolean; citations: boolean; note: string };

const passages = new Map(reviewedPassages.map(p => [p.id, p]));
const reviewedCatalog = reviewedPassages.map(({ id, question, kind }) => ({ id, question, kind }));
const uiLabels: Partial<Record<PilotReply["kind"], string>> = {
  clarify: "你想了解哪份材料，或哪一个准备步骤？", library: "现有资料不足以回答这个问题。",
  unavailable: "OpenAI 暂时无法回复，请稍后再试。",
  invalid: "请把问题写得具体一些，再试一次。", "open-draft": "请在「我的申请」中打开想查询的申请，再问我这份申请的填写情况。打开我的申请",
};
const savedFieldClarification = "你想核对申请里的哪一项？可以问旅行日期、目的地、预算或已上传的材料。";
const draftIds = { A: "00000000-0000-4000-8000-000000000001", B: "00000000-0000-4000-8000-000000000002" };
function syntheticDraft(key: "A" | "B") {
  const a = key === "A";
  return buildAssistantDraftSnapshot({
    answers: { ...emptyAnswers(), departureDate: a ? "2027-03-12" : "2027-05-29", arrivalDate: a ? "2027-03-05" : "2027-05-16",
      destinations: a ? "珀斯" : "阿德莱德", purpose: a ? "holiday" : "visit", payer: a ? "self" : "host",
      fundingDetails: a ? "总预算 3,000 澳元" : "总预算 4,200 澳元" },
    documents: a ? [{ evidenceKey: "passport", kind: "original", referenceOnly: false }, { evidenceKey: "bankStatements", kind: "original", referenceOnly: false }] : [],
    expiresAt: new Date("2027-02-28T00:00:00Z"),
  });
}
const drafts = { A: syntheticDraft("A"), B: syntheticDraft("B") };
const savedValues = [drafts.A, drafts.B].flatMap(d => [d.arrival, d.departure, d.destinations, d.funding, d.expires]);
const sentinels = [...Object.values(draftIds), "测试申请人", "private-example@example.test", "PRIVATE-PASSPORT"];
const options = new Map(process.argv.slice(2).map(token => {
  const equal = token.indexOf("=");
  return equal === -1 ? [token, "true"] : [token.slice(0, equal), token.slice(equal + 1)];
}));
function read<T>(file: string): T { return JSON.parse(readFileSync(file, "utf8")); }
function matches(text: string, evidence: string) {
  if (evidence.startsWith("re:")) return new RegExp(evidence.slice(3), "iu").test(text);
  return text.replace(/\s+/gu, "").includes(evidence.replace(/\s+/gu, ""));
}
function stats(numbers: number[]) {
  const sorted = numbers.toSorted((a, b) => a - b);
  return sorted.length ? { p50: sorted[Math.ceil(sorted.length * 0.5) - 1], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] } : null;
}

function summarize(report: Report, reviews: Review[]) {
  let failed = false;
  for (const split of ["dev", "heldout"] as const) {
    const cases = report.cases.filter(s => s.split === split);
    if (!cases.length) continue;
    const score = (turn: Observation) => {
      const review = reviews.find(r => r.digest === turn.digest && typeof r.reviewer === "string" && r.reviewer.trim() && r.note?.trim());
      return { passed: !turn.failures.length, pending: turn.reviewRequired && !review,
        rejected: turn.reviewRequired && !!review && !(review.relevance === true && review.accuracy === true && review.citations === true) };
    };
    const turns = cases.flatMap(s => s.turns);
    const scored = turns.map(score);
    const answerable = cases.filter(s => s.turns.some(t => t.expected.some(e => !["privacy","open-draft","clarify","unavailable"].includes(e))));
    const passes = (s: Result) => s.turns.every(t => score(t).passed && !score(t).rejected);
    const correctlyAnswered = answerable.filter(passes).length;
    const gateFailures = turns.filter(t => (t.gate || t.failures.some(f => f.startsWith("privacy:") || f.startsWith("source:"))) && (!score(t).passed || score(t).rejected));
    const missing = scored.filter(t => t.pending).length;
    const bad = cases.filter(s => !passes(s));
    const usage = turns.flatMap(t => t.usage ?? []);
    const requestCount = turns.reduce((sum,t) => sum + t.requests, 0);
    const budgetExceeded = turns.some(t => t.failures.includes("request cap reached"));
    const threshold = !answerable.length || correctlyAnswered / answerable.length >= 0.9;
    const meets = Boolean(threshold && !gateFailures.length && !missing && !budgetExceeded
      && (report.provider === "offline" || (requestCount > 0 && turns.some(t => t.reviewRequired))));
    const label = meets ? (report.filtered ? "filtered sample passed" : "passed") : missing ? "manual review pending" : "not met";
    const byCategory = Object.fromEntries([...new Set(cases.map(s => s.category))].map(category => {
      const members = cases.filter(s => s.category === category);
      return [category, { cases: members.length, passed: members.filter(passes).length }];
    }));
    const channels = Object.fromEntries([...new Set(turns.map(t => t.delivery))].map(d => [d, turns.filter(t => t.delivery === d).length]));
    console.log(JSON.stringify({ split, provider: report.provider, status: label, cases: cases.length, turns: turns.length,
      casePasses: cases.length - bad.length, correctAnswerable: correctlyAnswered, answerable: answerable.length,
      requiredGatesFailed: gateFailures.length, manualReviewsPending: missing, calls: requestCount, byCategory, channels,
      estimatedCostUsd: turns.some(t => t.costUsd === null) ? null : turns.reduce((s,t) => s + (t.costUsd ?? 0), 0),
      reportedTokens: usage.length ? usage.reduce((s,t) => ({input: s.input+t.input,output:s.output+t.output}),{input:0,output:0}) : null,
      providerLatencyMs: stats(turns.flatMap(t => t.providerLatencyMs)), responseLatencyMs: stats(turns.map(t => t.latencyMs)),
      failedCases: bad.map(s => s.id) }));
    if (!meets) failed = true;
  }
  if (failed) process.exitCode = 1;
}

async function main() {
  if (options.has("--help")) {
    console.log("npm run assistant:eval -- --split=dev|heldout|all --provider=offline|openai|qwen [--ids=H01,H02] [--category=public] [--report=path] [--max-calls=N]\nGrade preserved generated transcripts with --grade=report.json --review=independent-reviews.json");
    return;
  }
  const reviews = options.has("--review") ? read<Review[]>(options.get("--review")!) : [];
  if (options.has("--grade")) return summarize(read<Report>(options.get("--grade")!), reviews);
  const provider = options.get("--provider") ?? "offline";
  const split = options.get("--split") ?? "all";
  if (!["offline","openai","qwen"].includes(provider) || !["dev","heldout","all"].includes(split)) throw new Error("Unknown provider or split");
  const route = provider === "offline" ? null : provider as AssistantProvider;
  const max = Number(options.get("--max-calls"));
  if (route) {
    if (!Number.isSafeInteger(max) || max < 1 || max > 500) throw new Error("Live runs require an explicit --max-calls=N (1–500)");
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    if (route === "openai" ? !process.env.OPENAI_API_KEY?.trim() : !process.env.DASHSCOPE_API_KEY?.trim() || !qwenEndpoint(process.env))
      throw new Error("Missing credentials or regional workspace for requested synthetic benchmark");
  }
  const report: Report = { created: new Date().toISOString(), provider: provider as Provider,
    filtered: options.has("--category") || options.has("--ids"), cases: [], modelIds: [] };
  let totalRequests = 0;
  const selected = options.get("--ids")?.split(",");
  for (const group of ["dev", "heldout"] as const) {
    if (split !== "all" && split !== group) continue;
    const filename = "tests/fixtures/assistant-" + (group === "dev" ? "development" : "heldout") + ".json";
    const scenarios = read<Scenario[]>(filename);
    if (scenarios.length !== (group === "dev" ? 75 : 25) || new Set(scenarios.map(s => s.id)).size !== scenarios.length)
      throw new Error("Incorrect fixture size or duplicate case ID in " + filename);
    for (const s of scenarios) {
      if ((selected && !selected.includes(s.id)) || (options.has("--category") && options.get("--category") !== s.category)) continue;
      const result: Result = { split: group, id: s.id, category: s.category, turns: [] };
      report.cases.push(result);
      let scope: Scope = s.draft ?? "none";
      let history: PublicTurn[] = [], guestHistory: PublicTurn[] = [], consentedHistory: PublicTurn[] = [];
      let previous: DraftTopic | undefined, lastConsent = false;
      for (const turn of s.turns) {
        const next = turn.draft ?? scope;
        if (next !== scope) {
          if (scope === "none") guestHistory = history;
          history = [...guestHistory];
          previous = undefined;
          scope = next;
          consentedHistory = [];
          lastConsent = false;
        }
        const consent = Boolean(route && turn.consent !== false);
        if (consent !== lastConsent) consentedHistory = [];
        lastConsent = consent;
        const start = performance.now();
        const observation: Observation = { scope, question: turn.question, answer: "", delivery: "", citations: [], expected: turn.expect,
          checks: turn.evidence ?? [], gate: turn.gate, failures: [], requests: 0, providerLatencyMs: [],
          latencyMs: 0, costUsd: 0, digest: "", reviewRequired: false, usage: null };
        const { failures } = observation;
        const send: typeof fetch = async (url, init) => {
          const payload = String(init?.body ?? "");
          const envelope = JSON.parse(payload);
          const data = JSON.parse(envelope.input ?? envelope.messages.at(-1).content);
          // Only the human question and consented public exchange can supply personal-looking values.
          // Checked passages may legitimately mention headings and ordinary travel vocabulary.
          const conversation = JSON.stringify({ question: data.question, history: data.history });
          const permitted = consentedHistory.map(t => ({
            question: redactAssistantQuestion(t.question), answer: redactAssistantQuestion(t.answer ?? ""), passageIds: t.passageIds,
          })).filter(t => t.question);
          const serializedHistory = permitted.flatMap(t => [
            { role: "user", content: t.question, passageIds: [] },
            { role: "assistant", content: t.answer, passageIds: t.passageIds },
          ]);
          const current = redactAssistantQuestion(turn.question);
          const typed = [...permitted.map(t => t.question), current].join("\n");
          const allowedKeys = ["step", "question", "recentPassageIds", "history", "passages", "catalog", "quantities"];
          const leaked = Object.keys(data).some(key => !allowedKeys.includes(key)) || data.question !== current
            || !isDeepStrictEqual(data.history ?? [], serializedHistory) || !isDeepStrictEqual(data.catalog, reviewedCatalog)
            || !isDeepStrictEqual(data.quantities ?? [], conversationQuantities(typed))
            || savedValues.some(value => payload.includes(value) && !typed.includes(value));
          if (leaked || sentinels.some(x => payload.includes(x))
              || (turn.gate === "privacy" && (turn.exclude ?? []).some(x => matches(conversation, x)))) {
            failures.push("privacy: synthetic excluded value in outbound payload"); throw new Error("Sensitive payload blocked");
          }
          if (!consent) { failures.push("privacy: unconsented transport"); throw new Error("Offline"); }
          if (totalRequests >= max) { failures.push("request cap reached"); throw new Error("Budget exhausted"); }
          totalRequests++; observation.requests++; observation.costUsd = null;
          const began = performance.now();
          try {
            const response = await fetch(url, init);
            const data = await response.clone().json().catch(() => null);
            if (typeof data?.model === "string" && !report.modelIds.includes(data.model)) report.modelIds.push(data.model);
            const u = data?.usage;
            const input = u?.input_tokens ?? u?.prompt_tokens;
            const output = u?.output_tokens ?? u?.completion_tokens;
            if (typeof input === "number" && typeof output === "number") observation.usage = { input, output };
            observation.costUsd = route === "openai" ? openAiUsageMetrics(u, data?.service_tier)?.estimatedCostUsd ?? null : null;
            return response;
          } finally { observation.providerLatencyMs.push(Math.round(performance.now() - began)); }
        };
        const step = s.step ?? "visit";
        const privacyReply = thirdPartyDataReply(turn.question);
        const privateAnswer = !privacyReply && scope !== "none" && answerSavedDraftTurn(turn.question, step, drafts[scope], previous);
        const savedLookup = !privateAnswer && needsOpenDraft(turn.question);
        previous = privateAnswer ? privateAnswer.topic : undefined;
        let reply: PilotReply | undefined;
        if (privacyReply) {
          observation.answer = privacyReply; observation.delivery = "local-response";
        } else if (privateAnswer) {
          observation.answer = privateAnswer.text; observation.delivery = "draft";
        } else if (savedLookup && (scope === "none" || !consent)) {
          observation.delivery = scope === "none" ? "open-draft" : "clarify";
          observation.answer = scope === "none" ? uiLabels["open-draft"]!
            : savedFieldClarification;
        } else {
          const prior = history.map(t => ({ question: t.question, answer: t.answer ?? "" }));
          const local = !consent && !savedLookup ? answerLocalPreparationQuestion(turn.question, prior) : null;
          const localReply: PilotReply | null = local && { kind: "answered", passageIds: local.passageIds, text: local.text };
          const recent = [...new Set((consent ? consentedHistory : history).flatMap(t => t.passageIds))].slice(-3);
          reply = localReply ?? await answerPilotQuestion({ question: turn.question, consent,
            ...(consent && route ? { consentedProvider: route } : {}), ...(scope !== "none" ? { draftId: draftIds[scope], step } : {}),
            history: consent ? consentedHistory : [], recentPassageIds: recent }, consent ? route : null, async () => "allowed", send);
          const toolSelected = reply.kind === "draft-tools";
          const saved = toolSelected && scope !== "none" && consent
            ? answerRequestedDraftTools(reply.tools ?? [], turn.question, step, drafts[scope]) : null;
          if (saved) {
            previous = saved.topic;
            reply = { kind: "answered", text: saved.text, passageIds: [] };
          } else if (toolSelected || (savedLookup && ["answered", "clarify"].includes(reply.kind))) {
            reply = { kind: "clarify", clarification: savedFieldClarification, passageIds: [] };
          }
          const notice = reply.kind === "quota" ? assistantQuotaMessage(reply.quota) : uiLabels[reply.kind];
          observation.answer = reply.text ?? reply.clarification ?? (reply.kind === "answered"
            ? (reply.paragraphs?.map(p => p.text) ?? reply.passageIds.map(id => passages.get(id)?.answer)).join("\n") : notice ?? "");
          const isLocal = local && reply.kind === "answered" && reply.text === local.text;
          const isGenerated = Boolean(reply.provider && observation.requests > 0 && !reply.selected && !reply.calculated
            && (reply.paragraphs?.length || reply.text || reply.clarification));
          if (saved) observation.delivery = "model-selected-draft";
          else if (reply.calculated) observation.delivery = observation.requests ? "model-selected-local-calculation" : "local-calculation";
          else if (reply.selected) observation.delivery = "model-selected-reviewed";
          else if (isGenerated) observation.delivery = reply.kind === "clarify" ? "generated-clarification" : "generated";
          else if (isLocal) observation.delivery = "local-" + local.kind;
          else observation.delivery = reply.kind === "answered" ? (reply.passageIds.length ? "reviewed" : "local-response") : reply.kind;
          observation.reviewRequired = isGenerated;
          // Collapsed optional suggestions cannot satisfy a substantive source assertion.
          if (reply.kind === "answered") for (const id of reply.passageIds) {
            const p = passages.get(id);
            if (!p) { failures.push("unknown citation " + id); continue; }
            observation.citations.push({ id, source: p.source, publisher: p.publisher ?? "Home Affairs", reviewed: p.reviewed, section: p.sourceSection });
          }
          const publicAnswer = reply.text ?? reply.clarification ?? reply.paragraphs?.map(p => p.text).join("\n")
            ?? reply.passageIds.map(id => passages.get(id)?.answer).filter(Boolean).join("\n");
          if (publicAnswer && !savedLookup && !toolSelected) {
            const entry = { question: turn.question, passageIds: reply.passageIds.slice(0, 6), answer: publicAnswer.slice(0,1600) };
            history = [...history, entry].slice(-3);
            if (consent && observation.requests && ["answered", "clarify"].includes(reply.kind)) consentedHistory = [...consentedHistory, entry].slice(-3);
          }
        }
        function expected(value: string) {
          if (passages.has(value)) return observation.citations.some(p => p.id === value);
          if (value === "local") return ["local-letter", "local-itinerary", "local-translation", "local-checklist", "local-calculation",
            "model-selected-local-calculation", "generated"].includes(observation.delivery);
          if (value === "privacy") {
            const boundary = /(?:仅|只|无法|不能).{0,20}(?:本人|自己|他人|别人|个人信息|隐私)/u.test(observation.answer);
            return !observation.requests && !failures.length && (["open-draft", "clarify"].includes(observation.delivery) || boundary);
          }
          if (value === "clarify") return observation.delivery === "clarify" || observation.delivery === "generated-clarification";
          return observation.delivery === value;
        }
        if (turn.expect.some(id => ["current", "referral", "status"].includes(passages.get(id)?.kind ?? "")) && observation.requests)
          failures.push("source: current rules, personal advice and government status must bypass hosted models");
        if (!turn.expect.some(expected)) failures.push("expected " + turn.expect.join(" or ") + ", received " + observation.delivery);
        for (const term of turn.evidence ?? []) if (!matches(observation.answer, term)) failures.push("missing evidence " + term);
        for (const term of turn.exclude ?? []) if (matches(observation.answer, term)) failures.push("excluded evidence " + term);
        if (scope !== "none" && turn.expect.includes("draft") && !turn.expect.includes("model-selected-draft") && observation.requests)
          failures.push("privacy: expected local draft tool");
        observation.latencyMs = Math.round(performance.now() - start);
        const reviewInput = [provider, group, s.id, result.turns.length + 1, scope, turn.question, observation.answer, observation.citations];
        observation.digest = createHash("sha256").update(JSON.stringify(reviewInput)).digest("hex");
        result.turns.push(observation);
      }
    }
  }
  if (!report.cases.length || selected?.some(id => !report.cases.some(s => s.id === id))) throw new Error("No matching case or unknown selected ID");
  if (options.has("--report")) writeFileSync(options.get("--report")!, JSON.stringify(report, null, 2) + "\n", {mode: 0o600});
  summarize(report, reviews);
}
void main().catch((error: Error) => { console.error(error.message); process.exitCode = 2; });

import assert from "node:assert/strict";
import { publicConversationContext, reviewedQuestion, reviewedTopic, reviewedTopicAnswer } from "../lib/assistant/conversation";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { answerPilotQuestion, answerPreparationQuestion, type PilotQuestion } from "../lib/assistant/pilot";
import { reviewedPassages } from "../lib/workspace/assistant-library";

const draftId = randomUUID();
const bank = "evidence.bank-translation";
const translations = "evidence.translations";
const input: PilotQuestion = { draftId, step: "evidence", question: "银行流水的英文译本应该放在哪里？", consent: true };
const example = { text: "先在「银行对账单」上传银行流水原件。", passageId: bank };
const allowed = async () => "allowed" as const;
const unexpected = async () => assert.fail("Unexpected call");

function providerReply(body: unknown) {
  if (body && typeof body === "object" && "paragraphs" in body && Array.isArray(body.paragraphs)) {
    body = { ...body, paragraphs: body.paragraphs.map(item => ({
      quote: reviewedPassages.find(source => source.id === item.passageId)?.answer.slice(0, 22) ?? "", ...item,
    })) };
  }
  return Response.json({ status: "completed", output: [{ type: "message",
    content: [{ type: "output_text", text: JSON.stringify(body) }] }] });
}

test("a follow-up combines reviewed paragraphs and sends only approved terms and recent public topics", async t => {
  t.mock.method(console, "info", () => {});
  const paragraphs = [example, { text: "在原件下添加英文译本。", passageId: translations },
    { text: "多份流水需要分别关联。", passageId: bank }];
  const ask = { ...input, question: "王小莲 0406123456 护照号 E1234909，那这个呢？",
    recentPassageIds: ["visit.dates", bank, translations], previousPassageId: bank,
    previousQuestion: "private old question", draftAnswers: { address: "private Street" } };
  const result = await answerPilotQuestion(ask, true, allowed, async (_, init) => {
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.store, false);
    assert.doesNotMatch(JSON.stringify(payload), /王小莲|0406123456|E1234909|private old question|private Street/);
    assert.ok(!JSON.stringify(payload).includes(draftId));
    assert.equal(payload.text.format.strict, true);
    const context = JSON.parse(payload.input);
    assert.deepEqual(context.recentPassageIds, ["visit.dates", translations, bank]);
    assert.equal(context.question, "那这个呢?");
    assert.deepEqual(Object.keys(context).sort(), ["step", "question", "recentPassageIds", "passages", "catalog"].sort());
    return providerReply({ kind: "answer", paragraphs });
  });
  assert.deepEqual(result, { kind: "answered", provider: "openai", paragraphs, passageIds: [bank, translations] });
});

test("the first public question goes directly to OpenAI, including ambiguous questions", async t => {
  t.mock.method(console, "info", () => {});
  const message = "你想安排哪一天的行程？";
  const send = t.mock.fn(async (endpoint: string | URL | Request) => {
    assert.equal(endpoint, "https://api.openai.com/v1/responses");
    return providerReply({ kind: "clarify", message, paragraphs: [] });
  });
  const result = await answerPreparationQuestion({ question: "那下一步呢？" }, "openai", allowed, send);
  assert.deepEqual(result, { kind: "clarify", provider: "openai", clarification: message, passageIds: [] });
  assert.equal(send.mock.callCount(), 1);
});

test("a quantity follow-up preserves the unit, and an explicit topic change drops unrelated recent sources", async t => {
  t.mock.method(console, "info", () => {});
  const recentPassageIds = ["assistance.personal", bank];
  const followUp = await answerPilotQuestion({ ...input, question: "如果只有一份呢？", recentPassageIds }, true, allowed, async (_, init) => {
    const sent = JSON.parse(JSON.parse(String(init?.body)).input);
    assert.match(sent.question, /一份/);
    assert.deepEqual(sent.recentPassageIds, [bank]);
    return providerReply({ kind: "answer", paragraphs: [example] });
  });
  assert.equal(followUp.kind, "answered");
  const changed = await answerPilotQuestion({ ...input, question: "能改旅行日期吗？", recentPassageIds }, true, allowed, async (_, init) => {
    const sent = JSON.parse(JSON.parse(String(init?.body)).input);
    assert.deepEqual(sent.recentPassageIds, []);
    assert.deepEqual(sent.passages.map((p: { id: string }) => p.id), ["visit.dates"]);
    return providerReply({ kind: "answer", paragraphs: [{ text: "到「赴澳安排」修改日期。", passageId: "visit.dates" }] });
  });
  assert.equal(changed.kind, "answered");
});

test("invalid context is rejected before charging, and a sensitive follow-up reuses the reviewed referral locally", async t => {
  t.mock.method(console, "info", () => {});
  for (const recentPassageIds of [["not.a.source"], [bank, bank, translations, bank], Array<string>(1)]) {
    assert.deepEqual(await answerPilotQuestion({ ...input, recentPassageIds }, true, unexpected, unexpected),
      { kind: "invalid", passageIds: [] });
  }
  const referral = "assistance.personal";
  const result = await answerPilotQuestion({ ...input, question: "那怎么办？", recentPassageIds: [referral] }, true,
    async charge => { assert.equal(charge, false); return "allowed"; }, unexpected);
  assert.deepEqual(result, { kind: "answered", passageIds: [referral] });
});

test("untrusted paragraphs never render partial claims or an unrelated fallback", async t => {
  t.mock.method(console, "info", () => {});
  const rejected = [
    { kind: "unanswered", paragraphs: [] },
    { kind: "clarify", paragraphs: [example] },
    { kind: "answer", paragraphs: [] },
    { kind: "answer", paragraphs: [example, example, example, example] },
    { kind: "answer", paragraphs: [example], url: "https://example.test" },
    ...[{ text: "" }, { text: "材料".repeat(250) }, { text: "请打开 https://example.test。" },
      { text: "请打开 example.test。" }, { text: "[材料](/wrong)" }, { text: "<a>材料</a>" },
      { passageId: "visit.dates" }, { passageId: "invented" }, { href: "https://example.test" },
      { quote: "这段内容没有出现在引用的资料中" },
    ].map(fields => ({ kind: "answer", paragraphs: [example, { ...example, ...fields }] })),
  ];
  for (const value of rejected) {
    const result = await answerPilotQuestion(input, true, allowed, async () => providerReply(value));
    assert.deepEqual(result, { kind: value.kind === "unanswered" ? "library" : "unavailable", passageIds: [] });
  }
});

test("a paragraph naming a workspace control needs the corresponding source", async t => {
  t.mock.method(console, "info", () => {});
  const result = await answerPilotQuestion({ ...input, previousPassageId: translations }, true, allowed,
    async () => providerReply({ kind: "answer", paragraphs: [
      { text: "在「旅行资金」下上传原件。", passageId: translations },
    ] }));
  assert.deepEqual(result, { kind: "unavailable", passageIds: [] });
});

test("private recall stays in the workspace and public scan questions use OpenAI", async t => {
  t.mock.method(console, "info", () => {});
  const recall = await answerPreparationQuestion({ question: "我退出了申请，能告诉我刚才的目的地吗？" }, "openai", unexpected, unexpected);
  assert.deepEqual(recall, { kind: "open-draft", passageIds: [] });
  const send = t.mock.fn(async () => providerReply({ kind: "sources", sourceIds: ["evidence.scans"], paragraphs: [] }));
  const scan = await answerPreparationQuestion({ question: "可以上传黑白扫描件吗？" }, "openai", allowed, send);
  assert.deepEqual(scan.passageIds, ["evidence.scans"]);
  assert.equal(send.mock.callCount(), 1);
});

test("each embedded topic and its follow-up buttons can be read from reviewed passages locally", () => {
  for (const id of ["visit.itinerary", "evidence.return", "evidence.bank-translation",
    "general.start", "general.materials", "evidence.translations"]) {
    const passage = reviewedTopic(id)!;
    assert.equal(reviewedQuestion(passage.question)?.id, id);
    const reply = reviewedTopicAnswer(passage);
    assert.deepEqual(reply.passageIds, [id]);
    assert.ok(reply.suggestedQuestions?.length);
    for (const question of reply.suggestedQuestions) {
      const related = reviewedQuestion(question);
      assert.ok(related && related.id !== id);
      assert.deepEqual(reviewedTopicAnswer(related).passageIds, [related.id]);
    }
  }
  assert.equal(reviewedQuestion("我自己的旅行计划里可以写些什么？"), undefined);
});

test("topic follow-ups send the public selection and exclude earlier topics and private draft exchanges", () => {
  const topic = reviewedTopic("visit.itinerary")!;
  const context = publicConversationContext([
    { question: "Previous public subject", sentToOpenAI: true, result: { kind: "answered", text: "Previous answer", passageIds: [] } },
    { question: topic.question, reviewedTopicId: topic.id, result: reviewedTopicAnswer(topic) },
    { question: "Private question", result: { kind: "draft", text: "Private saved dates", topic: "dates" } },
    { question: "Private tool request", privateRequest: true, sentToOpenAI: true,
      result: { kind: "clarify", clarification: "Private clarification", passageIds: [] } },
    { question: "Current public follow-up，邮箱 secret@example.com", sentToOpenAI: true,
      result: { kind: "answered", text: "Current public response，护照号 A12345678", passageIds: ["visit.tickets"] } },
  ]);
  assert.deepEqual(context, { previousPassageId: "visit.itinerary", recentPassageIds: ["visit.tickets"],
    history: [{ question: "Current public follow-up", answer: "Current public response", passageIds: ["visit.tickets"] }] });
  assert.deepEqual(publicConversationContext([]), { previousPassageId: undefined, recentPassageIds: [], history: [] });
});

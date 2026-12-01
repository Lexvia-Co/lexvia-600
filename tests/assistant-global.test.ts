import assert from "node:assert/strict";
import test from "node:test";
import { answerSavedDraftQuestion, buildAssistantDraftSnapshot } from "../lib/assistant/draft-answers";
import { answerPilotQuestion } from "../lib/assistant/pilot";
import { emptyAnswers } from "../lib/workspace/model";

const never = async () => assert.fail("A general question must not require a draft or an external provider");

test("public questions answer directly from reviewed guidance without an account, quota or provider", async () => {
  for (const [question, id] of [
    ["第一次申澳洲旅游签证怎么开始？", "general.start"],
    ["办澳大利亚旅游签证需要准备什么材料？", "general.materials"],
    ["我还没有申请，办旅游签证需要准备什么材料？", "general.materials"],
    ["中文材料需要翻译吗？", "evidence.translations"],
    ["我的申请通过了吗？", "aftercare.status"],
    ["我去哪递交申请？", "review.handoff"],
  ]) {
    assert.deepEqual(await answerPilotQuestion({ question, consent: true }, false, never, never),
      { kind: "answered", passageIds: [id] });
  }
  const unknown = await answerPilotQuestion({ question: "哪种猫粮好？", consent: false }, false, never, never);
  assert.equal(unknown.kind, "clarify");
  const saved = await answerPilotQuestion({ question: "我的申请还有哪些项目没填？", consent: false }, false, never, never);
  assert.deepEqual(saved, { kind: "open-draft", passageIds: [] });
});

test("saved draft answers distinguish general requirements, uploaded files, missing fields, and official processing", () => {
  const draft = buildAssistantDraftSnapshot({
    answers: { ...emptyAnswers(), familyName: "Private surname", email: "private@example.com",
      purpose: "holiday", payer: "self", fundingDetails: "预算 1 万元，来自工资储蓄", arrivalDate: "2027-03-14", destinations: "墨尔本和悉尼" },
    documents: [{ evidenceKey: "passport", kind: "original", referenceOnly: false }, { evidenceKey: "trip", kind: "original", referenceOnly: false }, { evidenceKey: "trip", kind: "original", referenceOnly: false }],
    expiresAt: new Date("2027-04-01T00:00:00Z"),
  });
  const ask = (question: string) => answerSavedDraftQuestion(question, "visit", draft);
  assert.match(ask("我填写的抵澳日期是什么？")!, /2027-03-14/);
  assert.match(ask("我旅行的起止日期是几号？")!, /2027-03-14/);
  assert.match(ask("我的申请计划去哪些城市？")!, /墨尔本和悉尼/);
  assert.match(ask("我的赴澳目的是什么？")!, /自由行/);
  assert.match(ask("我的申请写的是谁付费？")!, /自己付费/);
  assert.match(ask("我的旅行预算是多少？")!, /预算 1 万元，来自工资储蓄/);
  assert.match(ask("我填的预算是多少钱？")!, /预算 1 万元/);
  assert.match(ask("我填的资金来源是什么？")!, /工资储蓄/);
  assert.match(ask("我已经上传了哪些材料？")!, /3 份文件.*旅行计划（travel plans） 2 份/);
  assert.match(ask("申请里还有哪些材料没上传？")!, /银行对账单/);
  assert.doesNotMatch(ask("申请里还有哪些材料没上传？")!, /护照个人资料页|亲友邀请信/);
  assert.match(ask("这一步还有哪些没填？")!, /离澳日期/);
  assert.doesNotMatch(ask("这一步还有哪些没填？")!, /邀请人|护照姓名|抵澳日期/);
  assert.equal(ask("我需要上传什么材料？"), null);
  assert.equal(ask("我上传的中文材料需要翻译吗？"), null);
  assert.equal(ask("我上传了材料，怎么查签证进度？"), null);
  assert.equal(ask("我上传了银行流水，账户里的钱够不够？"), null);
  assert.match(ask("我的申请进度怎么样了？")!, /离澳日期/);
  assert.equal(ask("在哪里改抵澳日期？"), null);
  assert.equal(ask("我去哪里递交申请？"), null);
  assert.equal(ask("我的签证申请费是多少？"), null);
  assert.equal(ask("我的申请通过了吗？"), null);
  assert.doesNotMatch(JSON.stringify(draft), /Private surname|private@example.com/);
});

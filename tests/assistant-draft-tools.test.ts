import assert from "node:assert/strict";
import test from "node:test";
import { answerRequestedDraftTools, answerSavedDraftTurn, buildAssistantDraftSnapshot, needsOpenDraft, type DraftTopic } from "../lib/assistant/draft-answers";
import { emptyAnswers, type Answers } from "../lib/workspace/model";

function saved(answers: Partial<Answers> = {}) {
  return buildAssistantDraftSnapshot({
    answers: { ...emptyAnswers(), arrivalDate: "2028-02-28", departureDate: "2028-03-02",
      fundingDetails: "旅行总预算：AUD 3,600，来自工资储蓄。", ...answers },
    documents: [{ evidenceKey: "passport", kind: "original", referenceOnly: false }],
    expiresAt: new Date("2028-04-12T00:00:00Z"),
  });
}

test("missing evidence excludes waived categories and looks for a non-reference original", () => {
  const draft = buildAssistantDraftSnapshot({
    answers: emptyAnswers(), expiresAt: new Date("2028-04-12T00:00:00Z"),
    notApplicable: { retirementCertificate: true },
    documents: [
      { evidenceKey: "nationalId", kind: "original", referenceOnly: false },
      { evidenceKey: "leaveLetter", kind: "translation", referenceOnly: false },
      { evidenceKey: "bankStatements", kind: "original", referenceOnly: true },
      { evidenceKey: "finances", kind: "original", referenceOnly: false },
    ],
  });
  const missing = draft.categoriesWithoutFiles.join("、");
  assert.doesNotMatch(missing, /退休证|身份证|旅行资金/);
  assert.match(missing, /准假信/);
  assert.match(missing, /银行对账单（bank statement）/);
});

test("draft date and budget follow-ups use the saved facts and UTC calendar days", () => {
  const draft = saved();
  function ask(question: string, previous?: DraftTopic) {
    const result = answerSavedDraftTurn(question, "visit", draft, previous);
    assert.ok(result);
    return result;
  }
  const dates = ask("我什么时候抵澳？");
  const length = ask("那一共几晚？", dates.topic);
  assert.equal(length.topic, "duration");
  assert.match(length.text, /4 天、3 晚/);
  const night = ask("那平均每晚多少钱？", length.topic);
  assert.match(night.text, /3,600澳元 ÷ 3 晚.*1,200澳元/);
  assert.match(ask("每天呢？", night.topic).text, /3,600澳元 ÷ 4 天.*900澳元/);
  assert.match(ask("还缺哪些材料？", "uploads").text, /银行对账单/);
  assert.match(ask("都有哪几份已经上传的？", "missing-files").text, /1 份/);
});

test("calculations explain missing and inconsistent dates and zero-night itineraries", () => {
  for (const answers of [{ departureDate: "" }, { departureDate: "2028-02-27" }, { departureDate: "2027-02-29" }]) {
    assert.match(answerSavedDraftTurn("我的行程有几晚？", "visit", saved(answers))!.text, /有效的抵澳和离澳日期/);
  }
  const sameDay = saved({ departureDate: "2028-02-28" });
  assert.match(answerSavedDraftTurn("我的行程有几晚？", "visit", sameDay)!.text, /1 天、0 晚/);
  assert.match(answerSavedDraftTurn("按晚分摊预算？", "visit", sameDay)!.text, /0 晚/);
});

test("a budget needs an unambiguous total, preserves currency, and handles units used in Mandarin", () => {
  function daily(fundingDetails: string) {
    return answerSavedDraftTurn("申请预算平均每天多少钱？", "funding", saved({ fundingDetails }))!.text;
  }
  assert.match(daily("预算 1.2 万元"), /12,000元 ÷ 4 天.*3,000元/);
  assert.match(daily("总预算六千澳元"), /6,000澳元 ÷ 4 天.*1,500澳元/);
  assert.match(daily("预计花费 CNY 6,000"), /6,000人民币元 ÷ 4 天.*1,500人民币元/);
  for (const ambiguous of ["", "用工资储蓄付费", "每晚 150 澳元", "机票 3300 元，酒店 4900 元",
    "月薪 20000 元", "预算 1 万到 2 万元", "预算 AUD 3000-4000", "总预算 -2000 元", "总预算 0 澳元"]) {
    assert.match(daily(ambiguous), /明确的总预算/, ambiguous);
  }
  assert.match(daily("机票 3300 元，酒店 4900 元，总预算 12000 元"), /3,000元/);
});

test("saved amount and arrival lookups remain distinct from official fees and travel guidance", () => {
  const draft = saved();
  for (const question of ["本次旅行的经费是多少？", "预算我上次填的多少钱？", "这份申请里记录的预计开支是什么？", "旅费预算是多少？"]) {
    assert.equal(answerSavedDraftTurn(question, "funding", draft)?.topic, "budget", question);
  }
  for (const question of ["打开我之前填的资料，哪一天到澳？", "我的申请保存了哪天抵达？", "申请里我登记的入境日期是什么？", "申请里填报的抵达日是几月几号？"]) {
    assert.equal(needsOpenDraft(question), true, question);
    assert.equal(answerSavedDraftTurn(question, "visit", draft)?.topic, "dates", question);
  }
  for (const question of ["我的签证申请费现在是多少？", "一般应该准备多少预算？", "如何填写预计抵澳日期？", "签证审理一般多少天？"]) {
    assert.equal(needsOpenDraft(question), false, question);
    assert.equal(answerSavedDraftTurn(question, "visit", draft), null, question);
  }
  assert.equal(needsOpenDraft("VBER 申请如果几个月不用能保留多久？"), false);
  assert.equal(answerSavedDraftTurn("VBER 申请如果几个月不用能保留多久？", "review", draft), null);
  assert.equal(needsOpenDraft("我的申请能保留到哪天？"), true);
  assert.equal(answerSavedDraftTurn("我的申请能保留到哪天？", "review", draft)?.topic, "expiry");
  assert.equal(answerSavedDraftTurn("我的旅行费用由谁支付？", "funding", draft)?.topic, "payer");
});

test("a compound question reads dates, average and missing files from the same snapshot", () => {
  const draft = saved();
  const answer = answerSavedDraftTurn("我保存的行程日期是什么，平均每晚预算是多少，还有哪些附件没传？", "visit", draft);
  assert.equal(answer?.topic, "missing-files");
  assert.match(answer.text, /2028-02-28.*2028-03-02/);
  assert.match(answer.text, /每晚约 1,200澳元/);
  assert.match(answer.text, /仍需上传原件.*银行对账单/);
  assert.match(answerSavedDraftTurn("根据我保存的行程，算算一共几天？", "visit", draft)!.text, /4 天、3 晚/);
  const mixed = answerSavedDraftTurn("我的预算是多少，获签概率多高？", "visit", draft);
  assert.equal(mixed?.topic, "budget");
  assert.match(mixed.text, /单独问我/);
  assert.doesNotMatch(mixed.text, /[0-9]%/);
});

test("coordinated places and dates share the trip reference even with one question verb", () => {
  const draft = saved({ destinations: "悉尼与墨尔本" });
  for (const question of [
    "申请里目的地和旅行日期分别是什么？", "看看我填的是去哪儿、哪几天？",
    "我上次填的往返日期与哪几座城市？", "我的这趟行程去哪里哪天回来？",
    "停留的城市和旅行的起止时间各是什么？", "我登记的行程，是去哪里和什么时候？",
    "我的申请里写去哪和哪几天？", "我申请里写的是去哪儿、什么时候过去？",
  ]) {
    const answer = answerSavedDraftTurn(question, "visit", draft);
    assert.ok(answer, question);
    assert.match(answer.text, /悉尼与墨尔本/, question);
    assert.match(answer.text, /2028-02-28.*2028-03-02/, question);
  }
});

test("outside a draft, a reference to its private figure prompts reopening while product guidance stays public", () => {
  for (const question of ["刚才那份申请里的那个数是多少？", "那个数我上次填的是什么？", "能把申请当时填的那项再告诉我吗？"]) {
    assert.equal(needsOpenDraft(question), true, question);
  }
  for (const question of ["还没建过申请，想问旅行开销怎么估算？", "申请支持保存哪些数值？", "我没有申请，能估算我的旅行预算吗？",
    "申请里填写的数字有字数限制吗？", "之前算的那个数是多少？"]) {
    assert.equal(needsOpenDraft(question), false, question);
  }
});

test("model-selected read tools accept only one to three unique tools and use the supplied snapshot", () => {
  const draft = saved({ destinations: "悉尼与墨尔本" });
  const run = (tools: string[]) => answerRequestedDraftTools(tools, "帮我看看之前记下了什么。", "visit", draft);
  const result = run(["destinations", "nightly-budget"]);
  assert.equal(result?.topic, "nightly-budget");
  assert.match(result.text, /悉尼与墨尔本/);
  assert.match(result.text, /每晚约 1,200澳元/);
  for (const names of [[], ["destinations", "unknown"], ["raw-snapshot"], ["budget", "budget"], ["dates", "duration", "purpose", "payer"]]) {
    assert.equal(run(names), null);
  }
});

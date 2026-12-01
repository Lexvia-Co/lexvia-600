import { strict as assert } from "node:assert";
import { test } from "node:test";
import { answerLocalPreparationQuestion as answer, readNumber } from "../lib/assistant/local-conversation";
import { translateTripStatement } from "../lib/assistant/trip-wording";

test("local arithmetic and trip budgets support everyday amounts and updated durations", () => {
  assert.equal(readNumber("一万二千五百零五"), 12505);
  assert.match(answer("简单算一下：1200 / 4")!.text, /300/);
  assert.match(answer("请计算 1 ÷ 0")!.text, /除数为零/);
  const first = "三千澳元住十晚，平均每晚多少？";
  assert.match(answer(first)!.text, /每晚约 300 澳元/);
  assert.match(answer("那如果换成五晚，每晚多少钱？", [{ question: first, answer: "" }])!.text, /每晚约 600 澳元/);
  assert.match(answer("住八个晚上，总价 1200 澳元，一晚要多少钱？")!.text, /每晚约 150 澳元/);
  assert.match(answer("按三天 1200 澳元算，每晚预算多少？")!.text, /实际住宿几晚/);
  assert.equal(answer("行程花费了 -400 澳元，2 晚平均每晚多少？"), null);
});

test("follow-up letter keeps the inviter, traveller and airfare payer distinct", () => {
  const question = "我邀请退休的妈妈来澳洲两周，住我家，机票我付。要准备哪些材料？";
  const checklist = answer(question)!;
  assert.equal(checklist.kind, "checklist");
  assert.match(checklist.text, /机票由邀请人承担/);
  const letter = answer("根据上面写英文邀请信。", [{question, answer: checklist.text}])!.text;
  assert.match(letter, /my mother/);
  assert.match(letter, /2 weeks/);
  assert.match(letter, /stay with me/);
  assert.match(letter, /I will pay for my guest’s airfare/);
  const shorter = answer("能再精简为三个英文句子吗？", [{ question, answer: checklist.text }, { question: "帮我写英文邀请信", answer: letter }])!;
  assert.equal(shorter.text.split(/(?<=\.)\s+/).length, 3);
  assert.match(shorter.text, /my mother/);
  assert.match(shorter.text, /I will pay for the airfare/);
  const selfFunded = answer("妈妈来澳洲看女儿，妈妈自己买机票，住女儿家。帮忙写英文邀请信。")!.text;
  assert.match(selfFunded, /My guest will pay for their own airfare/);
  assert.match(selfFunded, /stay with me/);
});

test("unknown or negated arrangements remain placeholders", () => {
  const letter = answer("我邀请母亲来澳洲，她不住我家，我不出机票。写一封英文邀请函。")!.text;
  assert.match(letter, /accommodation arrangements/);
  assert.match(letter, /Explain who will pay/);
  assert.doesNotMatch(letter, /will stay with me|I will pay/);
});

test("itinerary outlines keep the stated destination, number of days, purpose and pace", () => {
  const business = answer("我要去阿德莱德参加展会三天，请帮我安排行程。");
  assert.equal(business?.kind, "itinerary");
  assert.match(business.text, /阿德莱德3 天行程示例/);
  assert.match(business.text, /第 2 天.+商务拜访/);
  assert.match(business.text, /第 3 天/);
  const family = answer("想去墨尔本探亲一天，请给我一个轻松的行程建议。");
  assert.match(family!.text, /亲友/);
  assert.match(family!.text, /休息时间/);
  assert.doesNotMatch(family!.text, /第 2 天/);
  assert.equal(answer("我去珀斯两天，想知道怎么安排体检？"), null);
});

test("English wording preserves the traveller, relationship, intention, duration and payer", () => {
  assert.equal(answer("请翻译成英文：我们计划到凯恩斯看望我的弟弟，一共住二十一天。")?.text,
    "We plan to visit my younger brother in Cairns. We plan to stay for 21 days in total.");
  assert.equal(translateTripStatement("「我在堪培拉出席行业会议」用英语怎么说？"),
    "I am attending an industry conference in Canberra.");
  assert.equal(translateTripStatement("请将我们会去墨尔本参加展会，共停留一周翻译成英文"),
    "We will attend a trade fair in Melbourne. We will stay for 1 week in total.");
  assert.equal(translateTripStatement('把“我的雇主将支付往返机票和住宿费”译成英语。'),
    "My employer will cover the round-trip airfare and accommodation.");
  assert.equal(translateTripStatement('请把“交通费由我们的公司负责支付”翻译成英文'),
    "Our company will cover transport.");
});

test("partial, negated, past-tense and ambiguous statements do not get a guessed translation", () => {
  for (const source of ["住宿费不由我承担", "我不会去澳洲参加会议", "我们已经在珀斯参加了展会",
    "我去墨尔本参加展会，可能延长两天", "我在悉尼看望她", "交通费由她承担", "停留两晚",
    "我的父母会支付我妹妹的机票", "我到constructor探望父母", "constructor由我承担"]) {
    assert.equal(translateTripStatement(`请把“${source}”翻译成英文。`), null, source);
  }
  assert.equal(translateTripStatement("请将“住宿费由我承担”翻译成英文并公证。"), null);
});

test("itemised daily expenses show the remaining budget or shortfall and preserve currency", () => {
  assert.match(answer("三天预算 400 澳元，每天住宿 100 澳元、吃饭 50 澳元，还剩多少钱？")!.text, /还差 50 澳元/);
  assert.match(answer("两天预算 400 美元，每天用 150 美元，会剩多少？")!.text, /剩余 100 美元/);
  assert.equal(answer("三天预算 400 澳元，每天住宿 100 澳元、吃饭 50 美元，还剩多少钱？"), null);
});

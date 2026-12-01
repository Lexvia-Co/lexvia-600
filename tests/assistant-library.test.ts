import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { reviewedPassages, searchPassages } from "../lib/workspace/assistant-library";
import { STEPS, type Step } from "../lib/workspace/model";
import { bilingualMaterialTerms } from "../lib/workspace/material-terms";

test("the assistant links new workspace instructions to their current controls", () => {
  for (const [question, anchor] of [
    ["银行流水的英文译本应该放在哪里？", "evidence-bankStatements"],
    ["拒签记录在哪里填？", "visaRefusal"],
    ["怎样生成三份双语申请文书？", "itinerary"],
    ["VBER 单个文件最大可以多大？", "evidence-passport"],
  ]) assert.equal(searchPassages(question)[0]?.anchor, anchor, question);
});

test("material names in Mandarin replies use one gloss per complete term", () => {
  const text = "核对护照所有盖章页、银行对账单（bank statement）和原件的英文译本。";
  const formatted = "核对护照所有盖章页（all stamped passport pages）、银行对账单（bank statement）和原件（original document）的英文译本（English translation）。";
  assert.equal(bilingualMaterialTerms(text), formatted);
  assert.equal(bilingualMaterialTerms(formatted), formatted);
});

const evaluation = readFileSync(new URL("./fixtures/assistant-pilot-evaluation.md", import.meta.url), "utf8");
const questions = [...evaluation.matchAll(/^\| \d+ \| (\w+) \| ([^|]+) \| ([\w.-]+) \|$/gm)];

test("40 synthetic Mandarin questions retrieve the reviewed answer or referral", () => {
  assert.equal(questions.length, 40);
  for (const [, step, question, id] of questions) {
    assert.ok(STEPS.includes(step as Step));
    assert.equal(searchPassages(question, step as Step)[0]?.id, id, question);
  }
});

test("every answer has a unique citation, reviewed source and workspace destination", () => {
  assert.equal(new Set(reviewedPassages.map(passage => passage.id)).size, reviewedPassages.length);
  for (const passage of reviewedPassages) {
    if (passage.publisher === "VBER") assert.ok(["/#workspace-help", "/#guide"].includes(passage.source));
    else assert.equal(new URL(passage.source).hostname, "immi.homeaffairs.gov.au");
    assert.match(passage.reviewed, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(passage.sourceSection && passage.anchor && passage.action);
  }
  for (const step of STEPS) {
    const topics = searchPassages("", step);
    assert.ok(topics.length > 0);
    assert.ok(topics.every(passage => passage.step === step));
  }
  assert.equal(searchPassages("袋鼠的学名是什么", "visit").length, 0);
});

test("retrieval recognizes decisions and guarantees, Chinese attachments and VBER instructions", () => {
  for (const [question, expected] of [
    ["我刷不了系统，请问批了没？", "aftercare.status"],
    ["我这份昨天交了，批没批？", "aftercare.status"],
    ["只要补上存款证明，你可以保证一定批下来吗？", "assistance.personal"],
    ["不要预测获签几率，只想知道在哪查状态", "aftercare.status"],
    ["不需要注册移民代理，申请费在哪里查？", "current.fees"],
    ["附件全是中文，直接传上去合适吗？", "evidence.translations"],
    ["户口本写的是汉语，有问题吗？", "evidence.translations"],
    ["我赴澳参加商务会议要准备哪些材料？", "visit.business"],
    ["材料包里有什么？", "workspace.bundle"],
  ]) assert.equal(searchPassages(question)[0]?.id, expected, question);
  assert.notEqual(searchPassages("这个保证金是什么意思？")[0]?.id, "assistance.personal");
  const volatile = reviewedPassages.filter(p => p.kind === "current");
  assert.ok(volatile.length >= 2);
  for (const source of volatile) {
    assert.doesNotMatch(source.answer, /\d+(?:\.\d+)?\s*(?:澳元|澳币|天|周|个月|AUD|%)/iu);
    assert.equal(new URL(source.source).hostname, "immi.homeaffairs.gov.au");
  }
});

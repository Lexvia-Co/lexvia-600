import assert from "node:assert/strict";
import test from "node:test";
import { answerDisplay, answerEnglish, choicesFor, emptyAnswers, legacyFields, normalizeAnswers, validAnswerValue, validateStep, visibleFields } from "../lib/workspace/model";
import { answerSavedDraftQuestion, buildAssistantDraftSnapshot } from "../lib/assistant/draft-answers";

const visit = { ...emptyAnswers(), purpose: "holiday", arrivalDate: "2027-04-02", departureDate: "2027-04-08" };

test("visit preferences allow zero or several options and refusal details follow the answer", () => {
  assert.deepEqual(Object.keys(choicesFor("cities")!), ["sydney", "melbourne", "brisbane", "perth", "adelaide", "hobart"]);
  assert.ok(validateStep("visit", visit).visaRefusal);
  assert.deepEqual(validateStep("visit", { ...visit, visaRefusal: "no" }), {});
  assert.ok(validateStep("visit", { ...visit, visaRefusal: "yes" }).refusalDetails);
  const complete = { ...visit, cities: ["perth", "sydney"], activities: ["culture", "food"], stays: ["friend", "hotel"],
    visaRefusal: "yes", refusalDetails: "2020 年签证被拒" };
  assert.deepEqual(validateStep("visit", complete), {});
  assert.equal(visibleFields("visit", { ...complete, visaRefusal: "no" }).includes("refusalDetails"), false);
  assert.equal(normalizeAnswers({ ...complete, visaRefusal: "no" }).refusalDetails, "");
  assert.deepEqual(normalizeAnswers(complete).cities, ["sydney", "perth"]);
  assert.equal(answerDisplay("activities", complete.activities), "文化、美食");
  assert.equal(answerEnglish("stays", complete.stays), "Staying with friends, Hotel");
  for (const invalid of ["perth", ["unknown"], ["sydney", "sydney"], [null]]) {
    assert.equal(validAnswerValue("cities", invalid), false);
  }
  assert.equal(validAnswerValue("visaRefusal", "unknown"), false);
});

test("historical free text survives an unrelated save and never supplies a refusal answer", () => {
  const old = { destinations: "悉尼：看朋友", accommodation: "市中心酒店", travelHistory: "曾去新加坡", citizenship: "中国", residence: "未列地区" };
  const normalized = normalizeAnswers(old);
  assert.equal(normalized.citizenshipCountry, "CN");
  assert.equal(normalized.residenceCountry, "other");
  assert.equal(normalized.residenceOther, "未列地区");
  assert.deepEqual(legacyFields("visit", normalized), ["destinations", "accommodation", "travelHistory"]);
  assert.deepEqual(normalizeAnswers({ ...normalized, email: "updated@example.com" }), { ...normalized, email: "updated@example.com" });
  assert.deepEqual(normalized.cities, []);
  assert.equal(normalized.visaRefusal, "");
  assert.ok(validateStep("visit", normalized).visaRefusal);
});

test("conditional funding and host questions validate only when visible", () => {
  const funding = { ...emptyAnswers(), payer: "self", fundingAmount: "3000", fundingCurrency: "AUD",
    fundingSources: ["savings"], employmentStatus: "retired", returnPlans: ["home"] };
  assert.deepEqual(validateStep("funding", funding), {});
  assert.ok(validateStep("funding", { ...funding, fundingSources: ["other"] }).fundingOther);
  assert.ok(validateStep("funding", { ...funding, fundingAmount: "abc" }).fundingAmount);
  assert.ok(validateStep("funding", { ...funding, employmentStatus: "other" }).occupationDetails);
  assert.ok(validateStep("funding", { ...funding, returnPlans: ["other"] }).returnOther);
  const host = { ...visit, visaRefusal: "no", purpose: "visit", hostName: "Li", hostAddress: "Sydney", relationshipType: "other" };
  assert.ok(validateStep("visit", host).relationshipOther);
  assert.deepEqual(validateStep("visit", { ...host, relationshipType: "friend" }), {});
});

test("saved trip and funding summaries use selected answers without exposing option IDs", () => {
  const draft = buildAssistantDraftSnapshot({ answers: { ...visit, cities: ["sydney", "perth"], fundingAmount: "1200",
    fundingCurrency: "AUD", fundingSources: ["savings"] }, documents: [], expiresAt: new Date("2027-01-01") });
  assert.equal(draft.destinations, "悉尼、珀斯");
  assert.match(answerSavedDraftQuestion("我旅行的预算是多少？", "funding", draft)!, /1200 澳元，个人储蓄/);
});

import { deepEqual, equal, match, ok } from "node:assert/strict";
import test from "node:test";
import {
  ANSWER_LABELS, emptyAnswers, evidenceFor, normalizeAnswers,
  validateStep,
} from "../lib/workspace/model";

test("evidence follows visit purpose independently of the person covering expenses", () => {
  const keys = (purpose: string, payer: string) => evidenceFor({ ...emptyAnswers(), purpose, payer }).map(item => item.key);
  const basic = keys("holiday", "self");
  deepEqual(basic, ["passport", "trip", "householdRegister", "marriageCertificate", "nationalId", "retirementCertificate",
    "enrolment", "leaveLetter", "passportStamps", "bankStatements", "assetOwnership"]);
  deepEqual(keys("visit", "self"), [...basic, "invitation"]);
  deepEqual(keys("visit", "host"), [...basic, "invitation", "support"]);
  deepEqual(keys("holiday", "other"), [...basic, "support"]);
  deepEqual(keys("business", "other"), [...basic, "business", "support"]);
  ok(evidenceFor(emptyAnswers()).every(rule => rule.source.startsWith("https://immi.homeaffairs.gov.au/") && rule.reviewed));
});

test("partial identity answers round trip and validation respects a single passport name", () => {
  deepEqual(normalizeAnswers({ givenNames: "欣", purpose: 17 }), { ...emptyAnswers(), givenNames: "欣" });
  const answers = { ...emptyAnswers(), givenNames: "欣", birthDate: "2008-11-26", citizenshipCountry: "CN", residenceCountry: "CN",
    email: "traveler@example.invalid", passportExpiry: "2030-12-01" };
  const today = new Date("2026-11-26T12:00:00Z");
  deepEqual(validateStep("identity", answers, today), {});
  deepEqual(validateStep("identity", { ...answers, birthDate: "2018-11-27" }, today), {});
  ok(validateStep("identity", { ...answers, birthDate: "2005-02-30" }, today).birthDate);
  ok(validateStep("identity", { ...answers, birthDate: "2026-11-27" }, today).birthDate);
  deepEqual(validateStep("identity", answers, new Date("2026-11-25T16:01:00Z")), {});
});

test("passport expiry must be a real date after birth and still valid on the Beijing calendar day", () => {
  const answers = { ...emptyAnswers(), givenNames: "欣", birthDate: "1995-06-12", citizenshipCountry: "CN",
    residenceCountry: "CN", email: "traveler@example.invalid", passportExpiry: "2026-11-26" };
  const beforeMidnight = new Date("2026-11-26T15:59:59Z");
  const afterMidnight = new Date("2026-11-26T16:00:00Z");
  equal(ANSWER_LABELS.passportExpiry, "护照（passport）到期日期");
  equal(validateStep("identity", { ...answers, passportExpiry: "" }, beforeMidnight).passportExpiry, "请填写护照（passport）的到期日期。");
  match(validateStep("identity", { ...answers, passportExpiry: "1990-01-01" }, beforeMidnight).passportExpiry ?? "", /早于出生日期/);
  match(validateStep("identity", { ...answers, passportExpiry: "2030-02-30" }, beforeMidnight).passportExpiry ?? "", /有效的护照（passport）到期日期/);
  deepEqual(validateStep("identity", answers, beforeMidnight), {});
  match(validateStep("identity", answers, afterMidnight).passportExpiry ?? "", /护照（passport）已过期/);
});

test("only guests receive host questions and planned dates must be in order", () => {
  const trip = { ...emptyAnswers(), purpose: "holiday", arrivalDate: "2027-06-01", departureDate: "2027-06-10",
    visaRefusal: "no" };
  deepEqual(validateStep("visit", trip), {});
  deepEqual(validateStep("visit", { ...trip, purpose: "business" }), {});
  ok(validateStep("visit", {...trip, purpose: "visit"}).hostName);
  ok(validateStep("visit", {...trip, departureDate: "2027-05-31"}).departureDate);
});

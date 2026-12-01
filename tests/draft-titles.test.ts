import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationTitle } from "../components/workspace/draft-titles";

test("the application title uses the trip purpose and the most useful available date", () => {
  const trip = { createdAt: new Date("2026-11-27T16:00:00Z"), arrivalDate: "", departureDate: "", purpose: "" };
  assert.equal(applicationTitle(trip), "赴澳行程 · 2026年11月28日 00:00 创建");
  assert.equal(applicationTitle({ ...trip, purpose: "visit", arrivalDate: "2027-02-10" }), "探亲 · 2027年2月赴澳");
  assert.equal(applicationTitle({ ...trip, purpose: "holiday", departureDate: "2027-03-01" }), "自由行 · 2027年3月离澳");
  assert.equal(applicationTitle({ ...trip, purpose: "business", arrivalDate: "2027-02-30" }), "商业 · 2026年11月28日 00:00 创建");
});

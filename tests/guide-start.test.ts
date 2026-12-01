import assert from "node:assert/strict";
import test from "node:test";
import {
  applicationStartPath, guideParams, isTripPurpose, isValidAge, isValidCount, MAX_AGE, MAX_TRAVELLERS, recommendAccountType,
} from "../lib/workspace/draft-start";

test("recommendations include solo minors, adult solo travellers and groups", () => {
  assert.equal(recommendAccountType(0, 1, "holiday"), "family");
  assert.equal(recommendAccountType(17, 1, "visit"), "family");
  assert.equal(recommendAccountType(18, 1, "business"), "individual");
  assert.equal(recommendAccountType(30, 2, "business"), "group");
  assert.equal(recommendAccountType(30, 4, "holiday"), "family");
  assert.equal(recommendAccountType(30, 5, "holiday"), "group");
});

test("exact age and party size use whole numbers within the storage range", () => {
  for (const age of [0, MAX_AGE]) assert.ok(isValidAge(age));
  for (const age of [-1, MAX_AGE + 1, 1.5, "", null]) assert.equal(isValidAge(age), false);
  for (const count of [1, MAX_TRAVELLERS]) assert.ok(isValidCount(count));
  for (const count of [0, MAX_TRAVELLERS + 1, 1.5, "", null]) assert.equal(isValidCount(count), false);
  assert.equal(isTripPurpose("constructor"), false);
});

test("guide handoff to registration and login preserves all validated answers and the selected account type", () => {
  const answers = new URLSearchParams({ age: "0", count: "2", purpose: "business", mode: "group" });
  for (const route of ["/sign-up", "/sign-in"]) {
    const entry = new URL(route, "https://example.com");
    entry.searchParams.set("redirect_url", applicationStartPath(answers));
    const checked = guideParams(entry.searchParams.get("redirect_url"));
    assert.deepEqual(Object.fromEntries(checked!), Object.fromEntries(answers));
  }
  assert.equal(applicationStartPath(new URLSearchParams()), "/applications/new");
  assert.equal(guideParams("/applications/new?age=&count=-1&mode=staff&purpose=constructor&url=other")?.size, 0);
  for (const url of ["//example.com/applications/new", "/applications/123", null]) assert.equal(guideParams(url), null);
});

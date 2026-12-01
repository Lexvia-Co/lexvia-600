import assert from "node:assert/strict";
import test from "node:test";
import { providerEssayOutlines, writeOpenAiEssays } from "../lib/assistant/essays";
import { emptyAnswers, MAX_TEMPLATE_LENGTH } from "../lib/workspace/model";
import { completedEssays, essayFingerprints, essayKinds, essayOutlines, mergeEssayEdits, needsEssay, personalizeEssays,
  validEssayEdits, type EssaySet } from "../lib/workspace/essays";

const answers = { ...emptyAnswers(), givenNames: "晓文", familyName: "陈", email: "applicant@example.invalid",
  hostName: "Lin Example", hostAddress: "123 Example Road", purpose: "visit", relationshipType: "other",
  relationshipOther: "我的表姐", arrivalDate: "2028-04-01", departureDate: "2028-04-17", visaRefusal: "yes", refusalDetails: "Private history",
  cities: ["melbourne", "perth"], activities: ["food"], stays: ["friend"], fundingAmount: "4500", fundingCurrency: "other",
  currencyOther: "NZD", employmentStatus: "employed", occupationDetails: "我的工作邮箱是 abc@example.invalid",
  payer: "self", fundingSources: ["savings"], returnPlans: ["work"] };

test("bilingual drafts personalize profile facts locally and reserve unconfirmed facts for their signer", () => {
  const pair = personalizeEssays(essayOutlines(answers), answers);
  assert.match(pair.itinerary.body, /Melbourne, Perth/);
  assert.match(pair.itinerary.mandarin, /墨尔本、珀斯/);
  assert.match(pair.itinerary.body, /4500 NZD/);
  assert.match(pair.invitation.mandarin, /我的表姐/);
  assert.match(pair.invitation.body, /English translation to confirm/);
  assert.match(pair.employment.body, /Approved leave dates: \[Employer to confirm\]/);
  assert.match(pair.employment.body, /as reported by the applicant: Return to work/);
  assert.ok(!JSON.stringify(pair).includes("Private history"));
  const publicDraft = JSON.stringify(providerEssayOutlines(essayOutlines(answers), answers));
  for (const secret of [answers.hostAddress, answers.hostName, answers.givenNames, answers.email, "abc@example.invalid", answers.refusalDetails]) {
    assert.ok(!publicDraft.includes(secret), secret);
  }
  assert.ok(publicDraft.includes(answers.relationshipOther));
  const changedHost = essayFingerprints({ ...answers, hostName: "Another host" });
  const original = essayFingerprints(answers);
  assert.notEqual(changedHost.invitation, original.invitation);
  assert.equal(changedHost.itinerary, original.itinerary);
  assert.equal(changedHost.employment, original.employment);
});

test("only reviewable prior travel details enter a new draft and unrelated host facts stay out", () => {
  const holiday = { ...answers, purpose: "holiday", cities: [], activities: [], stays: [], destinations: "布里斯班植物园", accommodation: "酒店" };
  const set = personalizeEssays(essayOutlines(holiday), holiday);
  assert.match(set.itinerary.mandarin, /布里斯班植物园/);
  assert.match(set.itinerary.body, /Previously recorded accommodation/);
  assert.ok(!set.invitation.body.includes(answers.hostAddress));
  assert.match(set.invitation.body, /if applicable/);
  assert.ok(!personalizeEssays(essayOutlines({ ...holiday, cities: ["perth"] }), holiday).itinerary.mandarin.includes(holiday.destinations));
});

test("an English-only prior version and applicant edits survive automatic updates", () => {
  const set = personalizeEssays(essayOutlines(answers), answers), fingerprints = essayFingerprints(answers);
  const local = completedEssays({ invitation: { body: "Already edited", fingerprint: "old" } }, set, fingerprints, "local");
  assert.equal(local.invitation!.body, "Already edited");
  assert.equal(local.invitation!.mandarin, set.invitation.mandarin);
  assert.equal(local.invitation!.source, undefined);
  assert.equal(local.invitation!.mandarinSource, "local");
  assert.equal(local.invitation!.fingerprint, "old");
  assert.ok(needsEssay(local.itinerary, fingerprints.itinerary, "openai"));
  assert.ok(needsEssay(local.invitation, fingerprints.invitation, "openai"));
  const edit = { itinerary: { body: "Custom", fingerprint: fingerprints.itinerary } };
  assert.ok(validEssayEdits(edit));
  assert.ok(!validEssayEdits({ itinerary: { ...edit.itinerary, source: "openai" } }));
  const updated = completedEssays(mergeEssayEdits(local, edit), set, fingerprints, "openai");
  assert.equal(updated.itinerary!.body, "Custom");
  assert.equal(updated.itinerary!.source, "local");
  assert.equal(updated.itinerary!.mandarinSource, "openai");
  assert.equal(updated.invitation!.mandarinSource, "openai");
  assert.equal(updated.invitation!.body, "Already edited");
  assert.equal(updated.employment!.source, "openai");
});

test("all local essay pairs fit the editor for longest allowed fields", () => {
  const text = "文".repeat(4000);
  const longest = { ...answers, givenNames: text, familyName: text, hostName: text, hostAddress: text, fundingAmount: "1".repeat(4000),
    currencyOther: text, fundingSources: ["other"], fundingOther: text, relationshipOther: text,
    occupationDetails: text, returnOther: text, returnPlans: ["other"], cities: [], activities: [], stays: [], destinations: text, accommodation: text };
  const set = personalizeEssays(essayOutlines(longest), longest);
  for (const kind of essayKinds) for (const field of ["body", "mandarin"] as const) {
    assert.ok(set[kind][field].length <= MAX_TEMPLATE_LENGTH, kind + " " + field + ": " + set[kind][field].length);
  }
});

test("the editor can layer a typed Mandarin change over a newer generated English snapshot and confirm either version independently", () => {
  const pairs = personalizeEssays(essayOutlines(answers), answers), prints = essayFingerprints(answers);
  const local = completedEssays({}, pairs, prints, "local");
  const typed = { itinerary: { mandarin: "我自己修改的中文", mandarinFingerprint: prints.itinerary } };
  const changed = { ...answers, cities: ["sydney"] }, newPrints = essayFingerprints(changed);
  const fresh = completedEssays(local, personalizeEssays(essayOutlines(changed), changed), newPrints, "openai");
  const editor = mergeEssayEdits(fresh, typed);
  assert.equal(editor.itinerary?.mandarin, typed.itinerary.mandarin);
  assert.match(editor.itinerary!.body, /Sydney/);
  assert.equal(editor.itinerary!.fingerprint, newPrints.itinerary);
  assert.equal(editor.itinerary!.mandarinFingerprint, prints.itinerary);
  assert.equal(editor.itinerary!.edited, undefined);
  assert.equal(editor.itinerary!.mandarinEdited, true);
  assert.ok(validEssayEdits(typed));
  assert.ok(!validEssayEdits({ itinerary: { mandarin: "changed", fingerprint: "English fingerprint" } }));
  const confirmed = mergeEssayEdits(editor, { itinerary: { mandarinFingerprint: newPrints.itinerary } });
  assert.equal(confirmed.itinerary!.mandarinFingerprint, newPrints.itinerary);
  assert.equal(confirmed.itinerary!.edited, undefined);
});

test("one strict OpenAI Responses request covers all six texts and rejects incomplete or malformed provider results", async () => {
  const outlines = providerEssayOutlines(essayOutlines(answers), answers);
  let calls = 0;
  function respond(payload: unknown): typeof fetch {
    return async (url, init) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.equal(body.text.format.strict, true);
      assert.deepEqual(body.text.format.schema.required, essayKinds);
      return Response.json(payload);
    };
  }
  const response = (set: EssaySet) => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(set) }] }] });
  const translated = structuredClone(outlines);
  translated.invitation.body = translated.invitation.body.replace("我的表姐", "my cousin");
  const result = await writeOpenAiEssays(outlines, respond(response(translated)));
  assert.equal(result.itinerary.body, outlines.itinerary.body);
  assert.equal(calls, 1);
  await assert.rejects(writeOpenAiEssays(outlines, respond({ status: "incomplete" })));
  await assert.rejects(writeOpenAiEssays(outlines, respond(response(outlines))));
  await assert.rejects(writeOpenAiEssays(outlines, respond(response({ ...outlines, itinerary: { ...outlines.itinerary, body: "Only half the facts." } }))));
});

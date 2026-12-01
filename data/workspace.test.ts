import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDatabase } from "../lib/neon/database";
import { REQUIRED_EVIDENCE_KEYS } from "../lib/workspace/model";
import { readExportSelection, reserveEvidenceExport } from "./evidence-export";
import { applicantDetails, applicationAccounts, applications, assistantUsage, documents, storageCleanup } from "../src/db/schema";
import { assistantQuotaKey, authorizeAssistantTurn, expireGuestCounters } from "./assistant-usage";
import {
  createApplication, deleteApplication, getApplication, getApplicationAccount, listApplications, resumeApplication, saveApplication, type ApplicationRegistration,
} from "./applications";
import {
  discardPendingUpload, finalizeUpload, inspectDocumentFile, readUpload, removeDocument, reserveUpload, runStorageCleanup,
  updateDocumentDetails, type UploadInput,
} from "./documents";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a dedicated disposable PostgreSQL database.");
process.env.DATABASE_URL = url;
const db = getDatabase();
let owner: string;
const owners = new Set<string>();
const other = "test-" + randomUUID();
const ids = new Set<string>();
const registration: ApplicationRegistration = { accountType: "individual", age: null, travellerCount: null };

beforeEach(() => { owner = "test-" + randomUUID(); owners.add(owner); });
async function newDraft(settings: Partial<ApplicationRegistration> = {}) {
  return (await createApplication(owner, { ...registration, ...settings })).id;
}

before(async () => { await migrate(db, { migrationsFolder: "./migrations" }); });
after(async () => {
  const files = await db.select({ id: documents.id }).from(documents).where(inArray(documents.ownerId, [...owners]));
  for (const file of files) ids.add(file.id);
  await db.delete(applications).where(inArray(applications.ownerId, [...owners]));
  await db.delete(applicationAccounts).where(inArray(applicationAccounts.ownerId, [...owners]));
  if (ids.size) await db.delete(storageCleanup).where(inArray(storageCleanup.documentId, [...ids]));
  await db.delete(assistantUsage).where(inArray(assistantUsage.ownerId, [...owners, other].map(assistantQuotaKey)));
  await db.$client.end();
});

function upload(extra: Partial<UploadInput> = {}): UploadInput {
  return { id: randomUUID(), kind: "original", evidenceKey: "passport", fileName: "fixture.pdf",
    mediaType: "application/pdf", size: 1024, ...extra };
}

test("accounts receive 50 attempts and regain their allowance at UTC midnight", async t => {
  const resetsAt = "2028-01-01T00:00:00.000Z";
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(resetsAt) - 1 });
  const draft = await newDraft();
  assert.equal(await authorizeAssistantTurn({ userId: other, guestKey: null, draftId: draft }, "openai"), "unavailable");
  const attempts = await Promise.all(Array.from({ length: 51 }, () =>
    authorizeAssistantTurn({ userId: owner, guestKey: null, draftId: draft }, "openai")));
  assert.equal(attempts.filter(result => result === "allowed").length, 50);
  assert.deepEqual(attempts.filter(result => result !== "allowed"), [{ reason: "account", limit: 50, resetsAt }]);
  const counterScope = eq(assistantUsage.ownerId, assistantQuotaKey(owner));
  t.mock.timers.setTime(Date.parse(resetsAt));
  assert.equal(await authorizeAssistantTurn({ userId: owner, guestKey: null, draftId: draft }, "openai"), "allowed");
  await db.update(applications).set({ expiresAt: new Date(0) })
    .where(and(eq(applications.id, draft), eq(applications.ownerId, owner)));
  assert.equal(await authorizeAssistantTurn({ userId: owner, guestKey: null, draftId: draft }, "openai"), "unavailable");
  const [counter] = await db.select().from(assistantUsage).where(counterScope);
  assert.equal(counter.day, "2028-01-01");
  assert.equal(counter.attempts, 1);
});
test("guests receive 10 attempts and share the provider cap with accounts", async t => {
  const resetsAt = "2028-03-01T00:00:00.000Z";
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(resetsAt) - 1 });
  const guest = assistantQuotaKey(randomUUID());
  const scope = { userId: null, guestKey: guest };
  const providerKey = "provider:qwen";
  const existing = process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT;
  t.after(async () => {
    if (existing === undefined) delete process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT;
    else process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT = existing;
    await db.delete(assistantUsage).where(eq(assistantUsage.ownerId, providerKey));
  });
  for (const invalidLimit of ["", "0", "-1", "1.5", "invalid"]) {
    process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT = invalidLimit;
    assert.deepEqual(await authorizeAssistantTurn(scope, "qwen"), { reason: "invalid-config" });
  }
  process.env.VBER_ASSISTANT_DAILY_PROVIDER_LIMIT = "11";
  assert.equal(await authorizeAssistantTurn({ ...scope, draftId: randomUUID() }, "qwen"), "unavailable");
  assert.equal(await authorizeAssistantTurn({ userId: null, guestKey: null }, "qwen"), "unavailable");
  const results = await Promise.all(Array.from({ length: 11 }, () => authorizeAssistantTurn(scope, "qwen")));
  assert.equal(results.filter(result => result === "allowed").length, 10);
  assert.deepEqual(results.filter(result => result !== "allowed"), [{ reason: "guest", limit: 10, resetsAt }]);
  assert.equal(await authorizeAssistantTurn({ userId: other, guestKey: null }, "qwen"), "allowed");
  assert.deepEqual(await authorizeAssistantTurn({ userId: other, guestKey: null }, "qwen"),
    { reason: "provider", limit: 11, resetsAt });
  t.mock.timers.setTime(Date.parse(resetsAt));
  assert.equal(await authorizeAssistantTurn(scope, "qwen"), "allowed");
  const [provider] = await db.select().from(assistantUsage).where(eq(assistantUsage.ownerId, providerKey));
  assert.equal(provider.attempts, 1);
  const guestRow = eq(assistantUsage.ownerId, "guest:" + guest);
  await db.update(assistantUsage).set({ day: "2000-01-01" }).where(guestRow);
  await expireGuestCounters();
  assert.deepEqual(await db.select().from(assistantUsage).where(guestRow), []);
});

async function reserve(draftId: string, input = upload()) {
  const record = await reserveUpload(owner, draftId, input);
  ids.add(record.id);
  return record;
}

test("save, resume, revision conflicts and owner isolation", async () => {
  const id = await newDraft({ purpose: "visit" });
  assert.equal(await getApplication(other, id), null);
  assert.deepEqual(await listApplications(other), []);
  await assert.rejects(resumeApplication(other, id), { code: "unavailable" });
  await assert.rejects(deleteApplication(other, id), { code: "unavailable" });
  await assert.rejects(saveApplication(other, id, 1, { lastStep: "identity" }), { code: "unavailable" });
  const original = await getApplication(owner, id);
  assert.ok(original);
  assert.equal(original.answers.purpose, "visit");
  const [listed] = await listApplications(owner);
  assert.equal(listed.id, id);
  assert.equal(listed.purpose, "visit");
  assert.equal(listed.arrivalDate, "");
  assert.ok(!Object.hasOwn(listed, "answers"));
  const saves = await Promise.allSettled(["FIRST", "SECOND"].map(givenNames =>
    saveApplication(owner, id, original.revision, { lastStep: "visit", answers: { givenNames } })));
  assert.equal(saves.filter(save => save.status === "fulfilled").length, 1);
  assert.equal(saves.find(save => save.status === "rejected")?.reason.code, "conflict");
  const draft = await getApplication(owner, id);
  assert.ok(draft);
  assert.equal(draft.lastStep, "visit");
  assert.match(draft.answers.givenNames, /^(FIRST|SECOND)$/);
  assert.equal(draft.revision, original.revision + 1);
  const resumed = await resumeApplication(owner, id);
  assert.equal(original.lastStep, "identity");
  assert.equal(resumed.lastStep, "visit");
  assert.deepEqual(resumed.expiresAt, original.expiresAt);
  assert.equal((await getApplication(owner, id))?.revision, draft.revision);
});

test("deletion racing a successful finalize keeps both object keys queued", async () => {
  const id = await newDraft();
  const file = await reserve(id);
  let notifyStarted!: () => void;
  let releaseWrite!: () => void;
  const started = new Promise<void>(resolve => { notifyStarted = resolve; });
  const pause = new Promise<void>(resolve => { releaseWrite = resolve; });
  const finalizing = finalizeUpload(owner, id, file.id, async () => {
    notifyStarted();
    await pause;
    return "clear";
  });
  await started;
  const deleting = deleteApplication(owner, id);
  releaseWrite();
  await Promise.all([finalizing, deleting]);
  assert.equal(await getApplication(owner, id), null);
  await assert.rejects(resumeApplication(owner, id), { code: "unavailable" });
  await assert.rejects(finalizeUpload(owner, id, file.id, async () => assert.fail()), { code: "unavailable" });
  const jobs = await db.select().from(storageCleanup).where(eq(storageCleanup.documentId, file.id));
  assert.deepEqual(jobs.map(job => job.kind).sort(), ["final", "staging"]);
});

test("edited trip preserves inactive evidence notes and customized templates", async () => {
  const id = await newDraft();
  await saveApplication(owner, id, 1, { lastStep: "templates", answers: { purpose: "visit", payer: "host" },
    notes: { invitation: "Synthetic note" }, templates: { invitation: { body: "My original words", fingerprint: "v1" } } });
  await saveApplication(owner, id, 2, { lastStep: "review", answers: { purpose: "holiday", payer: "self" } });
  const persisted = await getApplication(owner, id);
  assert.equal(persisted?.answers.purpose, "holiday");
  assert.equal(persisted?.notes.invitation, "Synthetic note");
  assert.equal(persisted?.templates.invitation?.body, "My original words");
});

test("reviewed English wording follows the source answer and the draft revision", async () => {
  const id = await newDraft();
  await saveApplication(owner, id, 1, { lastStep: "review", answers: { occupation: "教师", travelHistory: "无" } });
  const translation = { text: "Teacher", confirmed: true };
  await saveApplication(owner, id, 2, { lastStep: "review", englishWording: { occupation: translation } });
  await assert.rejects(saveApplication(other, id, 3, { lastStep: "review", englishWording: {} }), { code: "unavailable" });
  await saveApplication(owner, id, 3, { lastStep: "funding", answers: { travelHistory: "日本" } });
  assert.deepEqual((await getApplication(owner, id))?.englishWording.occupation, translation);
  await saveApplication(owner, id, 4, { lastStep: "review", answers: { occupation: "退休教师" } });
  await assert.rejects(saveApplication(owner, id, 4, { lastStep: "review", englishWording: { occupation: translation } }),
    { code: "conflict" });
  assert.deepEqual((await getApplication(owner, id))?.englishWording.occupation, { text: "Teacher", confirmed: false });
});

test("uploads retry safely, reserve quota, pair translations, and revoke access on deletion", async () => {
  const id = await newDraft();
  const input = upload();
  const reservations = await Promise.all([reserve(id, input), reserve(id, input)]);
  const fileId = reservations[0].id;
  assert.equal(fileId, reservations[1].id);
  assert.notEqual(fileId, input.id);
  assert.equal(await readUpload(other, id, fileId), null);
  await assert.rejects(finalizeUpload(other, id, fileId, async () => assert.fail()), { code: "unavailable" });
  await assert.rejects(reserve(id, { ...input, size: 2048 }), { code: "conflict" });
  await assert.rejects(finalizeUpload(owner, id, fileId, async () => { throw new Error("temporary storage failure"); }));
  assert.equal((await getApplication(owner, id))?.documents.length, 0);
  await finalizeUpload(owner, id, fileId, async row => { assert.equal(row.size, input.size); return "secured"; });
  await finalizeUpload(owner, id, fileId, async () => assert.fail("A successful retry need not rewrite bytes"));
  await discardPendingUpload(owner, id, fileId);
  assert.equal((await readUpload(owner, id, fileId))?.state, "ready");
  assert.equal((await readUpload(owner, id, fileId))?.fileInspection, "secured");
  assert.deepEqual((await readUpload(owner, id, fileId))?.expiresAt, (await getApplication(owner, id))?.expiresAt);
  await assert.rejects(reserve(id, upload({ kind: "translation", originalId: fileId, evidenceKey: "trip" })), { code: "unavailable" });
  const translation = await reserve(id, upload({ kind: "translation", originalId: fileId }));
  await finalizeUpload(owner, id, translation.id, async () => "clear");
  await assert.rejects(updateDocumentDetails(owner, id, translation.id, { language: "nonEnglish" }), { code: "invalid" });
  assert.equal((await getApplication(owner, id))?.documents.find(f => f.id === translation.id)?.originalId, fileId);
  await removeDocument(owner, id, fileId);
  assert.equal(await readUpload(owner, id, translation.id), null);
  assert.equal((await getApplication(owner, id))?.documents.length, 0);
  const queued = await db.select().from(storageCleanup).where(inArray(storageCleanup.documentId, [fileId, translation.id]));
  assert.equal(queued.length, 4);
});

test("exports require an owned, unexpired draft and an exact set of ready files", async () => {
  const draft = await newDraft();
  const original = await reserve(draft);
  await finalizeUpload(owner, draft, original.id, async () => "clear");
  const pending = await reserve(draft, upload({ originalId: original.id, kind: "translation" }));
  await assert.rejects(reserveEvidenceExport(other, draft, [original.id]), { code: "unavailable" });
  await assert.rejects(reserveEvidenceExport(owner, draft, [original.id, pending.id]), { code: "unavailable" });
  await assert.rejects(reserveEvidenceExport(owner, randomUUID(), [original.id]), { code: "unavailable" });
  await assert.rejects(readExportSelection(owner, draft, [original.id, original.id]), { code: "invalid" });
  await finalizeUpload(owner, draft, pending.id, async () => "clear");
  const [translationOnly] = await readExportSelection(owner, draft, [pending.id]);
  assert.equal(translationOnly.originalName, "fixture.pdf");
  assert.deepEqual((await readExportSelection(owner, draft, [pending.id, original.id])).map(file => file.id),
    [pending.id, original.id]);
  const prepared = await reserveEvidenceExport(owner, draft, [original.id]);
  ids.add(prepared.archiveId);
  assert.deepEqual(prepared.files.map(row => row.id), [original.id]);
  const [cleanup] = await db.select().from(storageCleanup).where(eq(storageCleanup.documentId, prepared.archiveId));
  assert.equal(cleanup.kind, "final");
  assert.ok(cleanup.dueAt.getTime() > Date.now());
  await db.update(applications).set({ expiresAt: new Date(0) }).where(and(eq(applications.id, draft), eq(applications.ownerId, owner)));
  await assert.rejects(readExportSelection(owner, draft, [original.id]), { code: "unavailable" });
});

test("file details are owner-scoped, update independently and preserve draft revision", async () => {
  const id = await newDraft();
  const image = await reserve(id, upload({ fileName: "原件.png", mediaType: "image/png" }));
  const change = { language: "nonEnglish" } as const;
  await assert.rejects(updateDocumentDetails(owner, id, image.id, change), { code: "unavailable" });
  await finalizeUpload(owner, id, image.id, async () => "unknown");
  await assert.rejects(updateDocumentDetails(other, id, image.id, change), { code: "unavailable" });
  await Promise.all([
    updateDocumentDetails(owner, id, image.id, change),
    updateDocumentDetails(owner, id, image.id, { intendedUse: "document" }),
    updateDocumentDetails(owner, id, image.id, { referenceOnly: true }),
  ]);
  const draft = await getApplication(owner, id);
  assert.equal(draft?.revision, 1);
  const stored = draft?.documents.find(doc => doc.id === image.id);
  assert.equal(stored?.language, "nonEnglish");
  assert.equal(stored?.intendedUse, "document");
  assert.equal(stored?.referenceOnly, true);
  await updateDocumentDetails(owner, id, image.id, { referenceOnly: false });
  assert.equal((await readUpload(owner, id, image.id))?.referenceOnly, false);
  await inspectDocumentFile(owner, id, image.id, async () => "clear");
  assert.equal((await readUpload(owner, id, image.id))?.fileInspection, "clear");
});

test("legacy PDF inspection retries transient failures and only inspects an owned ready PDF", async () => {
  const id = await newDraft();
  const file = await reserve(id);
  await finalizeUpload(owner, id, file.id, async () => "unknown");
  assert.equal((await readUpload(owner, id, file.id))?.language, "unknown");
  await assert.rejects(inspectDocumentFile(other, id, file.id, async () => assert.fail()), { code: "unavailable" });
  await assert.rejects(inspectDocumentFile(owner, id, file.id, async () => { throw new Error("Storage unavailable"); }));
  assert.equal((await readUpload(owner, id, file.id))?.fileInspection, "unknown");
  await inspectDocumentFile(owner, id, file.id, async row => { assert.equal(row.id, file.id); return "unreadable"; });
  await inspectDocumentFile(owner, id, file.id, async () => assert.fail("Reuse the verified result"));
  assert.equal((await getApplication(owner, id))?.documents[0]?.fileInspection, "unreadable");
});

test("concurrent reservations respect count and byte limits including pending files", async () => {
  for (const [size, maximum] of [[1, 40], [4_000_000, 26]]) {
    const id = await newDraft();
    for (let i = 0; i < maximum - 1; i++) await reserve(id, upload({ size }));
    const contenders = await Promise.allSettled([reserve(id, upload({ size })), reserve(id, upload({ size }))]);
    assert.equal(contenders.filter(row => row.status === "fulfilled").length, 1);
    assert.equal(contenders.find(row => row.status === "rejected")?.reason.code, "quota");
    await deleteApplication(owner, id);
  }
});

test("nine evidence requirements need a ready original or a saved applicability choice", async () => {
  const id = await newDraft();
  const bank = "bankStatements";
  const eightNotApplicable = Object.fromEntries(REQUIRED_EVIDENCE_KEYS.filter(key => key !== bank).map(key => [key, true]));
  const partial = await saveApplication(owner, id, 1, { lastStep: "evidence", notApplicable: eightNotApplicable,
    notes: { [bank]: "will upload" } });
  assert.deepEqual((await getApplication(owner, id))?.notApplicable, eightNotApplicable);
  const advance = { lastStep: "templates", requireCompleteEvidence: true } as const;
  const file = await reserve(id, upload({ evidenceKey: bank, size: 4_000_000 }));
  await assert.rejects(saveApplication(owner, id, partial.revision, advance), { keys: [bank] });
  await finalizeUpload(owner, id, file.id, async () => "clear");
  const translation = await reserve(id, upload({ evidenceKey: bank, kind: "translation", originalId: file.id }));
  await finalizeUpload(owner, id, translation.id, async () => "clear");
  await updateDocumentDetails(owner, id, file.id, { referenceOnly: true });
  await assert.rejects(saveApplication(owner, id, partial.revision, advance), { keys: [bank] });
  await updateDocumentDetails(owner, id, file.id, { referenceOnly: false });
  const complete = await saveApplication(owner, id, partial.revision, advance);
  assert.equal(complete.lastStep, "templates");
  await assert.rejects(saveApplication(owner, id, complete.revision,
    { ...advance, notApplicable: { enrolment: false } }), { keys: ["enrolment"] });
  assert.equal((await getApplication(owner, id))?.notApplicable.enrolment, true);
  // Applicants can choose to upload immediately after unchecking a saved opt-out.
  const enrolment = await reserve(id, upload({ evidenceKey: "enrolment" }));
  await finalizeUpload(owner, id, enrolment.id, async () => "clear");
  await saveApplication(owner, id, complete.revision, { ...advance, notApplicable: { enrolment: false } });
  const resumed = await getApplication(owner, id);
  assert.equal(resumed?.notApplicable.enrolment, undefined);
  assert.equal(resumed?.notes[bank], "will upload");
});

test("originals and translations use a decimal 4 MB limit; retired categories reject new uploads", async () => {
  const id = await newDraft();
  const file = await reserve(id, upload({ evidenceKey: "nationalId", size: 4_000_000 }));
  await finalizeUpload(owner, id, file.id, async () => "clear");
  for (const role of [{ kind: "original" }, { kind: "translation", originalId: file.id }] as const) {
    await assert.rejects(reserve(id, upload({ ...role, evidenceKey: "nationalId", size: 4_000_001 })), { code: "invalid" });
    for (const evidenceKey of ["return", "finances", "history"]) {
      await assert.rejects(reserve(id, upload({ ...role, evidenceKey })), { code: "invalid" });
    }
  }
});

test("previously saved evidence remains accessible while obsolete pending uploads cannot finalize", async () => {
  const id = await newDraft();
  for (const state of ["ready", "pending"] as const) {
    const [file] = await db.insert(documents).values({ applicationId: id, ownerId: owner, requestId: randomUUID(),
      evidenceKey: "finances", kind: "original", fileName: "old.pdf", mediaType: "application/pdf", size: 8_000_000, state })
      .returning({ id: documents.id });
    if (state === "ready") {
      assert.equal((await readUpload(owner, id, file.id))?.size, 8_000_000);
      const [record] = await readExportSelection(owner, id, [file.id]);
      assert.equal(record.evidenceKey, "finances");
      assert.equal(await readUpload(other, id, file.id), null);
    } else {
      await assert.rejects(finalizeUpload(owner, id, file.id, async () => assert.fail()), { code: "invalid" });
      await discardPendingUpload(owner, id, file.id);
      ids.add(file.id);
      assert.equal(await readUpload(owner, id, file.id), null);
    }
  }
});

test("expiry blocks use and recreation while retaining saved answers, files and the account type", async () => {
  const id = await newDraft({ accountType: "family", age: 38, travellerCount: 3, purpose: "business" });
  const file = await reserve(id);
  await finalizeUpload(owner, id, file.id, async () => "clear");
  await saveApplication(owner, id, 1, { lastStep: "visit", answers: { givenNames: "Retained" } });
  await db.update(applications).set({ expiresAt: new Date(0) })
    .where(and(eq(applications.id, id), eq(applications.ownerId, owner)));
  assert.equal(await getApplication(owner, id), null);
  assert.equal(await readUpload(owner, id, file.id), null);
  await assert.rejects(resumeApplication(owner, id), { code: "unavailable" });
  await assert.rejects(newDraft(), { code: "unavailable" });
  await assert.rejects(reserve(id), { code: "unavailable" });
  await assert.rejects(saveApplication(owner, id, 2, { lastStep: "review" }), { code: "unavailable" });
  await runStorageCleanup(async () => {});
  const [summary] = await listApplications(owner);
  assert.equal(summary.id, id);
  assert.equal(summary.accountType, "family");
  const [stored] = await db.select().from(applicantDetails).where(eq(applicantDetails.applicationId, id));
  assert.equal(stored.answers.givenNames, "Retained");
  assert.equal((await db.select().from(documents).where(eq(documents.id, file.id)))[0].state, "ready");
  assert.deepEqual(await db.select().from(storageCleanup).where(and(eq(storageCleanup.documentId, file.id),
    eq(storageCleanup.kind, "final"))), []);
  await deleteApplication(owner, id);
  assert.deepEqual(await listApplications(owner), []);
  assert.deepEqual(await getApplicationAccount(owner), { applicationId: null, accountType: "family" });
  const replacement = await newDraft({ accountType: "individual" });
  assert.notEqual(replacement, id);
  assert.equal((await getApplication(owner, replacement))?.accountType, "family");
});

test("concurrent registrations share one application and never reset its answers or fixed deadline", async () => {
  const choices = { accountType: "group", age: 16, travellerCount: 3, purpose: "business" } as const;
  const creations = await Promise.all(Array.from({ length: 5 }, () => newDraft(choices)));
  assert.equal(new Set(creations).size, 1);
  const [id] = creations;
  const first = await getApplication(owner, id);
  assert.ok(first);
  assert.equal(first.expiresAt.getTime() - first.createdAt.getTime(), 30 * 24 * 60 * 60 * 1000);
  assert.equal(first.accountType, "group");
  assert.equal(first.age, 16);
  assert.equal(first.travellerCount, 3);
  assert.equal(first.answers.purpose, "business");
  const saved = await saveApplication(owner, id, 1, { lastStep: "visit", answers: { givenNames: "Unchanged" } });
  assert.deepEqual(saved.expiresAt, first.expiresAt);
  const file = await reserve(id);
  await finalizeUpload(owner, id, file.id, async () => "clear");
  assert.deepEqual(await createApplication(owner, registration), { id, lastStep: "visit" });
  const draft = await getApplication(owner, id);
  assert.deepEqual(draft?.expiresAt, first.expiresAt);
  assert.equal(draft?.answers.givenNames, "Unchanged");
  assert.equal(draft?.answers.purpose, "business");
  assert.deepEqual((await listApplications(owner)).map(row => row.id), [id]);
});

test("legacy secondary application IDs are excluded from reads, changes, exports and assistant access", async () => {
  const current = await newDraft();
  const [legacy] = await db.insert(applications).values({ ownerId: owner, guideVersion: "legacy",
    expiresAt: new Date(Date.now() + 86400000) }).returning({ id: applications.id });
  const [file] = await db.insert(documents).values({ ownerId: owner, applicationId: legacy.id,
    evidenceKey: "passport", requestId: randomUUID(), kind: "original", fileName: "old.pdf",
    mediaType: "application/pdf", size: 1024, state: "ready" }).returning({ id: documents.id });
  assert.deepEqual((await listApplications(owner)).map(row => row.id), [current]);
  assert.equal(await getApplication(owner, legacy.id), null);
  assert.equal(await readUpload(owner, legacy.id, file.id), null);
  await assert.rejects(readExportSelection(owner, legacy.id, [file.id]), { code: "unavailable" });
  await assert.rejects(saveApplication(owner, legacy.id, 1, { lastStep: "visit" }), { code: "unavailable" });
  await assert.rejects(deleteApplication(owner, legacy.id), { code: "unavailable" });
  assert.equal(await authorizeAssistantTurn({ userId: owner, guestKey: null, draftId: legacy.id }, "openai"), "unavailable");
});

test("cleanup removes abandoned uploads and retries an interrupted deletion", async () => {
  const draft = await newDraft();
  const abandoned = await reserve(draft);
  await db.update(documents).set({ createdAt: new Date(0) }).where(and(
    eq(documents.id, abandoned.id), eq(documents.applicationId, draft), eq(documents.ownerId, owner)));
  const interrupted = await runStorageCleanup(async () => { throw new Error("storage offline"); });
  assert.ok(interrupted.abandonedUploads >= 1);
  assert.equal(await readUpload(owner, draft, abandoned.id), null);
  assert.ok(interrupted.failed >= 1);
  const [job] = await db.select().from(storageCleanup)
    .where(and(eq(storageCleanup.documentId, abandoned.id), eq(storageCleanup.kind, "final")));
  assert.equal(job.attempts, 1);
  await db.update(storageCleanup).set({ dueAt: new Date(0) }).where(eq(storageCleanup.documentId, abandoned.id));
  const removed: string[] = [];
  await runStorageCleanup(async (key, kind) => {
    if (key !== abandoned.id) throw new Error("Unrelated cleanup job");
    removed.push(kind);
  });
  assert.deepEqual(removed.sort(), ["final", "staging"]);
  assert.equal((await db.select().from(storageCleanup).where(eq(storageCleanup.documentId, abandoned.id))).length, 0);
});

test("essay leases deduplicate, respect ownership, discard stale responses and protect saved edits", async () => {
  const { reserveEssayGeneration, finishEssayGeneration } = await import("./essay-generation");
  const id = await newDraft();
  const facts = {
    givenNames: "Synthetic", birthDate: "1990-01-01", citizenshipCountry: "CN", residenceCountry: "CN",
    email: "synthetic@example.invalid", passportExpiry: "2090-01-01", purpose: "holiday", arrivalDate: "2028-04-01",
    departureDate: "2028-04-03", visaRefusal: "no", payer: "self", fundingAmount: "1000", fundingCurrency: "AUD",
    fundingSources: ["savings"], employmentStatus: "retired", returnPlans: ["home"],
  };
  assert.equal((await reserveEssayGeneration(owner, id, "openai")).status, "incomplete");
  await saveApplication(owner, id, 1, { answers: facts, lastStep: "templates" });
  await assert.rejects(reserveEssayGeneration(other, id, "openai"), { code: "unavailable" });
  const parallel = await Promise.all([reserveEssayGeneration(owner, id, "openai"), reserveEssayGeneration(owner, id, "openai")]);
  assert.deepEqual(parallel.map(result => result.status).sort(), ["pending", "reserved"]);
  const first = parallel.find(result => result.status === "reserved")!;
  assert.equal((await reserveEssayGeneration(owner, id, "local")).status, "pending");
  await saveApplication(owner, id, 2, { answers: { cities: ["hobart"] }, lastStep: "templates" });
  assert.equal(await finishEssayGeneration(owner, id, first.token, "openai", first.outlines), "changed");
  assert.deepEqual((await getApplication(owner, id))!.templates, {});
  const second = await reserveEssayGeneration(owner, id, "openai");
  assert.equal(second.status, "reserved");
  await saveApplication(owner, id, 3, { templates: { itinerary: { body: "Manually written itinerary", fingerprint: "legacy" } }, lastStep: "templates" });
  const cooldown = Date.now() + 60_000;
  assert.equal(await finishEssayGeneration(owner, id, second.token, "openai", second.outlines, cooldown), "fallback");
  assert.equal((await reserveEssayGeneration(owner, id, "openai")).status, "fallback");
  const draft = await getApplication(owner, id);
  assert.equal(draft?.templates.itinerary?.body, "Manually written itinerary");
  assert.ok(draft?.templates.itinerary?.mandarin?.includes("霍巴特"));
  assert.equal(draft?.templates.employment?.source, "local");
  // A form opened before generation can still save its own language without reverting the untouched version.
  assert.equal(draft?.revision, 4);
  const update = await saveApplication(owner, id, 4, { templates: { employment: {
    mandarin: "Manually checked Mandarin", mandarinFingerprint: draft!.templates.employment!.mandarinFingerprint,
  } }, lastStep: "templates" });
  assert.equal(update.revision, 5);
  assert.equal((await getApplication(owner, id))!.templates.employment!.body, draft!.templates.employment!.body);
  await assert.rejects(saveApplication(owner, id, 4, { lastStep: "visit" }), { code: "conflict" });
  assert.equal((await reserveEssayGeneration(owner, id, "local")).status, "ready");
  await db.update(applications).set({ expiresAt: new Date(0) }).where(eq(applications.id, id));
  await assert.rejects(finishEssayGeneration(owner, id, second.token, "openai", second.outlines), { code: "unavailable" });
});

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import cleanup from "../functions/cleanup";
import { buildEvidenceFile, identifyFile, inspectStoredFile, readExactBytes, recordFileFailure, signDownload, signUpload, verifyAndPublish } from "../lib/workspace/storage";
import { MAX_FILE_BYTES, validEvidenceChange, validFileName, validFileSize, validStoredFileSize } from "../lib/workspace/storage-policy";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZsAAAAASUVORK5CYII=", "base64");
const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);

test("supported names, size boundaries, and identifiable file bytes", () => {
  assert.equal(validFileName("户口本（英文）.PDF"), true);
  for (const name of ["../abc.pdf", "a\u0000.pdf", "abc\u202e.pdf", "file.exe", "\ud800.pdf", ""]) {
    assert.equal(validFileName(name), false);
  }
  for (const n of [0, -1, 1.5, Infinity, NaN, MAX_FILE_BYTES + 1]) assert.equal(validFileSize(n), false);
  assert.equal(MAX_FILE_BYTES, 4_000_000);
  assert.equal(validFileSize(4_000_000), true);
  assert.equal(identifyFile(pdf), "application/pdf");
  assert.equal(identifyFile(png), "image/png");
  assert.equal(identifyFile(jpeg), "image/jpeg");
  for (const bytes of [pdf, png, jpeg]) assert.equal(identifyFile(bytes.subarray(0, -3)), undefined);
});

test("downloaded byte count is bounded even when Content-Length is absent or wrong", async () => {
  const stream = () => new ReadableStream({ start(controller) {
    controller.enqueue(Uint8Array.of(1)); controller.enqueue(Uint8Array.of(2)); controller.close();
  } });
  assert.deepEqual(await readExactBytes(new Response(stream()), 2), Uint8Array.of(1, 2));
  await assert.rejects(readExactBytes(new Response(stream()), 1));
  await assert.rejects(readExactBytes(new Response(stream()), 3));
  await assert.rejects(readExactBytes(new Response(stream(), { headers: { "content-length": "9" } }), 2));
  const legacySize = 4_000_001;
  const legacy = new Uint8Array(legacySize);
  await assert.rejects(readExactBytes(new Response(legacy), legacySize));
  assert.equal((await readExactBytes(new Response(legacy), legacySize, validStoredFileSize)).length, legacySize);
});

test("legacy metadata preserves unknowns and only exposes applicable applicant choices", () => {
  const draftId = randomUUID();
  const legacy = {
    id: randomUUID(), fileName: "原件.pdf", size: 128, mediaType: "application/pdf", kind: "original",
    originalId: null, language: "unknown", intendedUse: "unknown", fileInspection: "unknown", referenceOnly: false,
  } as const;
  const pdfFile = buildEvidenceFile(legacy, draftId);
  assert.equal(pdfFile.language, "unknown");
  assert.equal(pdfFile.intendedUse, "document");
  assert.equal(pdfFile.fileInspection, "unknown");
  assert.equal(pdfFile.referenceOnly, false);
  const image = { ...legacy, mediaType: "image/png", fileName: "扫描件.png" };
  assert.equal(buildEvidenceFile(image, draftId).intendedUse, "unknown");
  const translation = buildEvidenceFile({ ...image, kind: "translation", originalId: legacy.id }, draftId);
  assert.equal(translation.language, "english");
  assert.equal(translation.intendedUse, "document");
  for (const change of [null, [], { language: 1 }, { intendedUse: "image" },
    { referenceOnly: "true" }, { language: "english", referenceOnly: true }, { fileInspection: "clear" }]) {
    assert.equal(validEvidenceChange(change), false);
  }
  for (const change of [{ language: "unknown" }, { intendedUse: "portrait" }, { referenceOnly: false }]) {
    assert.equal(validEvidenceChange(change), true);
  }
});

test("reserve a bounded staging PUT, then publish only server-checked bytes", async t => {
  // This test signs only against a fake host using disposable credentials.
  const env = {
    AWS_ENDPOINT_URL_S3: "https://bucket.example", AWS_ACCESS_KEY_ID: "test-key",
    AWS_SECRET_ACCESS_KEY: "test-secret", AWS_REGION: "us-east-2",
  };
  const oldEnv = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => { for (const key of Object.keys(env)) {
    if (oldEnv[key] === undefined) delete process.env[key]; else process.env[key] = oldEnv[key];
  } });
  const id = randomUUID();
  await assert.rejects(signUpload(id, 4_000_001));
  await assert.rejects(verifyAndPublish({ id, size: 4_000_001, fileName: "a.pdf", mediaType: "application/pdf" }));
  const url = new URL(await signUpload(id, pdf.length));
  assert.equal(url.pathname, `/assets/workspace/staging/${id}`);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  assert.match(url.searchParams.get("X-Amz-SignedHeaders") ?? "", /content-length/);
  assert.equal(new URL(await signDownload(id)).searchParams.get("X-Amz-Expires"), "60");
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    calls.push(`${request.method} ${new URL(request.url).pathname}`);
    if (request.method === "GET") return new Response(pdf);
    assert.equal(request.headers.get("content-length"), String(pdf.byteLength));
    assert.deepEqual(Buffer.from(await request.arrayBuffer()), pdf);
    assert.equal(request.headers.get("content-type"), "application/pdf");
    assert.match(request.headers.get("content-disposition") ?? "", /^attachment;/);
    return new Response(null, { status: 200 });
  });
  // This fixture has PDF start/end markers, but its catalog has no pages.
  assert.equal(await verifyAndPublish({ id, size: pdf.length, fileName: "邀请信.pdf", mediaType: "application/pdf" }), "unreadable");
  assert.deepEqual(calls, [`GET /assets/workspace/staging/${id}`, `PUT /assets/workspace/final/${id}`]);
  await assert.rejects(verifyAndPublish({ id, size: pdf.length, fileName: "改名.png", mediaType: "image/png" }));
  assert.equal(calls.filter(call => call.startsWith("PUT")).length, 1);
  assert.equal(await inspectStoredFile({ id, size: pdf.length, mediaType: "application/pdf" }), "unreadable");
  assert.equal(calls.at(-1), `GET /assets/workspace/final/${id}`);
});

test("scheduled cleanup refuses ordinary HTTP calls before opening Postgres", async () => {
  const url = "https://cleanup.example/";
  assert.equal((await cleanup(new Request(url))).status, 405);
  assert.equal((await cleanup(new Request(url, { method: "POST", body: "{}" }))).status, 403);
});

test("file failures only emit operation and category and throttle repeated events", t => {
  let now = 1_000;
  t.mock.method(Date, "now", () => now);
  const warnings = t.mock.method(console, "warn", () => {});
  recordFileFailure("finalize", "file_contents");
  recordFileFailure("finalize", "file_contents");
  recordFileFailure("finalize", "service");
  now += 300_000;
  recordFileFailure("finalize", "file_contents");
  assert.deepEqual(warnings.mock.calls.map(call => call.arguments), [
    ["workspace.file.failure", { operation: "finalize", category: "file_contents" }],
    ["workspace.file.failure", { operation: "finalize", category: "service" }],
    ["workspace.file.failure", { operation: "finalize", category: "file_contents" }],
  ]);
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../src/media-source.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { NotesMediaBlobSource, NOTES_MEDIA_MAX_BYTES } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const id = n => `walkthru-media:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test("reload resolves a stable reference once through the scoped host and shares concurrent reads", async () => {
  let reads = 0;
  const held = deferred(), blob = photo();
  const media = new NotesMediaBlobSource(async (sourceId, signal) => { reads++; assert.equal(sourceId, id(1)); assert.equal(signal.aborted, false); return held.promise; });
  try {
    const first = media.get(id(1)), second = media.get(id(1));
    assert.equal(first, second); await Promise.resolve(); await Promise.resolve(); assert.equal(reads, 1);
    held.resolve(blob); assert.equal(await first, blob); assert.equal(await media.get(id(1)), blob); assert.equal(reads, 1);
  } finally { media.dispose(); }
});

test("external URLs, temporary IDs and arbitrary native hashes never reach the host loader", async () => {
  let reads = 0;
  const media = new NotesMediaBlobSource(async () => { reads++; return photo(); });
  try {
    for (const key of ["https://example.test/photo.png", "blob:temporary", "data:image/png;base64,aA==", "/api/private/media", "ab".repeat(32), "walkthru-media:wrong"]) assert.equal(await media.get(key), null);
    assert.equal(reads, 0); await assert.rejects(media.set(id(1), photo()), /authorized/); await assert.rejects(media.delete(id(1)), /does not delete/);
  } finally { media.dispose(); }
});

test("explicit seeding uses the exact stable ID while invalid MIME and oversized blobs are refused", async () => {
  const media = new NotesMediaBlobSource();
  class OversizedBlob extends Blob { get size() { return NOTES_MEDIA_MAX_BYTES + 1; } }
  try {
    const blob = photo(); assert.equal(media.seed(id(1), blob), true); assert.equal(await media.get(id(1)), blob);
    assert.equal(media.seed("blob:temporary", blob), false);
    for (const invalid of [new Blob(), new Blob(["<svg/>"], { type: "image/svg+xml" }), new Blob(["hello"], { type: "text/html" }), new OversizedBlob(["small"], { type: "video/webm" })]) assert.equal(media.seed(id(2), invalid), false);
    assert.equal(await media.get(id(2)), null);
  } finally { media.dispose(); }
});

test("changing authorization aborts pending reads and withholds stale bytes even when the loader ignores cancellation", async () => {
  const old = deferred(); let signal;
  const media = new NotesMediaBlobSource(async (_id, nextSignal) => { signal = nextSignal; return old.promise; });
  const stale = media.get(id(1)); await Promise.resolve(); await Promise.resolve();
  const next = photo(); media.setLoader(async () => next);
  assert.equal(signal.aborted, true); assert.equal(await stale, null); assert.equal(await media.get(id(1)), next);
  old.resolve(new Blob(["old"], { type: "image/jpeg" })); await Promise.resolve(); assert.equal(await media.get(id(1)), next);
  media.dispose(); assert.equal(await media.get(id(1)), null);
});

test("disposal promptly releases a pending read and prevents future remote work", async () => {
  const held = deferred(); let signal, reads = 0;
  const media = new NotesMediaBlobSource(async (_id, nextSignal) => { reads++; signal = nextSignal; return held.promise; });
  const request = media.get(id(1)); await Promise.resolve(); await Promise.resolve(); media.dispose();
  assert.equal(signal.aborted, true); assert.equal(await request, null); assert.equal(await media.get(id(2)), null); assert.equal(reads, 1);
  held.resolve(photo());
});

test("native media downloads have bounded concurrency and abort queued work before loading", async () => {
  const held = [], started = [];
  const media = new NotesMediaBlobSource(async (key, signal) => { const wait = deferred(); held.push(wait); started.push([key, signal]); return wait.promise; });
  const requests = [1, 2, 3, 4].map(n => media.get(id(n)));
  await Promise.resolve(); await Promise.resolve(); assert.equal(started.length, 2);
  held[0].resolve(photo()); await requests[0]; await Promise.resolve(); assert.equal(started.length, 3);
  media.dispose(); assert.deepEqual(await Promise.all(requests.slice(1)), [null, null, null]); assert.equal(started.length, 3);
  for (const wait of held) wait.resolve(photo());
});

test("unavailable or malformed remote media remains retryable without retaining invalid content", async () => {
  let reads = 0;
  const media = new NotesMediaBlobSource(async () => { reads++; return reads === 1 ? null : reads === 2 ? new Blob(["<svg/>"], { type: "image/svg+xml" }) : photo(); });
  try {
    assert.equal(await media.get(id(1)), null); await assert.rejects(media.get(id(1)), /unsupported/);
    assert.equal((await media.get(id(1))).type, "image/png"); assert.equal(reads, 3);
  } finally { media.dispose(); }
});

test("bounded cache retains recently used references rather than accumulating every canvas attachment", async () => {
  let reads = 0;
  const media = new NotesMediaBlobSource(async () => { reads++; return photo(); });
  try {
    for (let n = 1; n <= 16; n++) assert.equal(media.seed(id(n), photo()), true);
    await media.get(id(1)); media.seed(id(17), photo());
    assert.equal((await media.list()).length, 16); await media.get(id(1)); assert.equal(reads, 0);
    await media.get(id(2)); assert.equal(reads, 1);
  } finally { media.dispose(); }
});

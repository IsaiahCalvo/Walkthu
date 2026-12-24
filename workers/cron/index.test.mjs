import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JOBS, MAX_PASSES, passFoundWork, runJob } from "./runner.mjs";

const env = { CRON_SECRET: "s3cret", TARGET_ORIGIN: "https://walkthru.kalvoe.com/" };

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, auth: init.headers.authorization });
    const next = responses.length > 1 ? responses.shift() : responses[0];
    return new Response(JSON.stringify(next.body), { status: next.status });
  };
  return { impl, calls };
}

test("entry module exports only the default Worker handler", async () => {
  const entry = await import("./index.mjs");
  assert.deepEqual(Object.keys(entry), ["default"]);
  assert.equal(typeof entry.default.scheduled, "function");
});

test("crons in wrangler.toml match the jobs", () => {
  const toml = readFileSync(new URL("./wrangler.toml", import.meta.url), "utf8");
  const crons = JSON.parse(/crons = (\[.*\])/.exec(toml)[1]);
  assert.deepEqual(crons.sort(), Object.keys(JOBS).sort());
  const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  if (Array.isArray(vercel.crons)) {
    for (const { path, schedule } of vercel.crons) {
      assert.equal(JOBS[schedule].path, path);
    }
  }
});

test("crash summary is called once with the secret", async () => {
  const { impl, calls } = fakeFetch([{ status: 200, body: { ok: true } }]);
  const out = await runJob("15 7 * * *", env, impl);
  assert.equal(out.ok, true);
  assert.deepEqual(calls, [{ url: "https://walkthru.kalvoe.com/api/internal/crash-summary", auth: "Bearer s3cret" }]);
});

test("cleanup repeats while the backlog still has work", async () => {
  const { impl, calls } = fakeFetch([
    { status: 200, body: { ok: true, backlog: { after: { due_recording_purges: 4 } } } },
    { status: 503, body: { ok: false } },
    { status: 200, body: { ok: true, backlog: { after: { due_recording_purges: 0 } } } },
  ]);
  const out = await runJob("0 3 * * *", env, impl);
  assert.equal(calls.length, 2);
  assert.equal(out.ok, false);
});

test("cleanup stops when a pass comes back empty", async () => {
  const { impl, calls } = fakeFetch([
    { status: 200, body: { ok: true, backlog: { after: { due_recording_purges: 2, due_walkthrough_purges: 0 } } } },
    { status: 200, body: { ok: true, backlog: { after: { due_recording_purges: 0, due_walkthrough_purges: 0, unclassified_live_objects: 7 } } } },
  ]);
  const out = await runJob("0 3 * * *", env, impl);
  assert.equal(calls.length, 2);
  assert.equal(out.ok, true);
});

test("cleanup never passes MAX_PASSES", async () => {
  const { impl, calls } = fakeFetch([{ status: 200, body: { ok: true, backlog: { after: { expired_reservations: 9 } } } }]);
  await runJob("0 3 * * *", env, impl);
  assert.equal(calls.length, MAX_PASSES);
  assert.ok(MAX_PASSES < 50);
});

test("a wrong secret stops at once", async () => {
  const { impl, calls } = fakeFetch([{ status: 401, body: { ok: false } }]);
  const out = await runJob("0 3 * * *", env, impl);
  assert.equal(calls.length, 1);
  assert.equal(out.ok, false);
});

test("refuses to run without a secret or an https origin", async () => {
  await assert.rejects(runJob("0 3 * * *", { TARGET_ORIGIN: "https://x.y" }), /CRON_SECRET/);
  await assert.rejects(runJob("0 3 * * *", { CRON_SECRET: "a", TARGET_ORIGIN: "http://x.y" }), /https/);
  await assert.rejects(runJob("1 1 * * *", env), /No job/);
});

test("passFoundWork reads the backlog counts", () => {
  assert.equal(passFoundWork(null), false);
  assert.equal(passFoundWork({ backlog: { after: null } }), false);
  assert.equal(passFoundWork({ backlog: { after: { expired_reservations: 0, unclassified_live_objects: 5 } } }), false);
  assert.equal(passFoundWork({ backlog: { after: { due_walkthrough_purges: 1 } } }), true);
  assert.equal(passFoundWork({ backlog: { after: {} }, pdfPreviews: { claimed: 3 } }), true);
  assert.equal(passFoundWork({ backlog: { after: {} }, floorUploads: { claimed: 0 } }), false);
  assert.equal(passFoundWork({ backlog: { after: {} }, deletedMedia: { claimed: 200, purged: 200 } }), true);
  assert.equal(passFoundWork({ backlog: { after: {} }, deletedMedia: { claimed: 200, purged: 0, failed: 1 } }), false);
});

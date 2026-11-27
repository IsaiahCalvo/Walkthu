// Walkthru's nightly jobs, run by Cloudflare Cron Triggers.
//
// Each cron calls a route on the Pages site with the shared CRON_SECRET.
// Audio cleanup runs in small passes (the site sets CLEANUP_PROFILE=small,
// because a free-plan invocation may make only 50 outside requests), so this
// Worker calls it again while the last pass still found work, up to MAX_PASSES.

export const JOBS = {
  "0 3 * * *": { path: "/api/internal/audio-cleanup", repeat: true },
  "15 7 * * *": { path: "/api/internal/crash-summary", repeat: false },
};

// Stays well inside this Worker's own 50-request limit.
export const MAX_PASSES = 30;

// Backlog counters (from the audio_cleanup_backlog database function) that
// a later pass can bring down. unclassified_live_objects is left out: cleanup
// doesn't act on it, so it would keep this loop going for nothing.
const DUE_COUNTERS = ["expired_reservations", "due_recording_purges", "due_walkthrough_purges"];

// True when the last cleanup pass left work a further pass can do.
export function passFoundWork(body) {
  if (!body || typeof body !== "object") return false;
  const after = body.backlog && body.backlog.after;
  if (after && typeof after === "object") {
    if (DUE_COUNTERS.some((k) => Number(after[k]) > 0)) return true;
  }
  // Floor uploads and PDF previews aren't in the backlog counters; a pass that
  // claimed any may have left more behind.
  return ["floorUploads", "pdfPreviews"].some((k) => Number(body[k] && body[k].claimed) > 0);
}

export async function runJob(cron, env, fetchImpl = fetch) {
  const job = JOBS[cron];
  if (!job) throw new Error(`No job for cron "${cron}"`);
  if (!env.CRON_SECRET) throw new Error("CRON_SECRET is not set");
  const origin = (env.TARGET_ORIGIN || "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(origin)) throw new Error("TARGET_ORIGIN must be an https address");

  const url = `${origin}${job.path}`;
  const results = [];
  const passes = job.repeat ? MAX_PASSES : 1;
  for (let i = 0; i < passes; i += 1) {
    const res = await fetchImpl(url, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    results.push({ status: res.status, body });
    if (res.status === 401) break; // wrong secret; retrying won't help
    if (!job.repeat || !passFoundWork(body)) break;
  }
  const last = results[results.length - 1];
  return { path: job.path, passes: results.length, ok: last.status === 200, last };
}

export default {
  async scheduled(controller, env, ctx) {
    const summary = await runJob(controller.cron, env);
    console.log(JSON.stringify(summary));
    if (!summary.ok) throw new Error(`${summary.path} failed with ${summary.last.status}`);
  },
};

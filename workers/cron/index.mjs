// Walkthru's nightly jobs, run by Cloudflare Cron Triggers.
//
// Each cron calls a route on the Pages site with the shared CRON_SECRET.
// Keep this entrypoint exporting ONLY the default handler — Cloudflare Workers
// rejects non-handler named exports (such as constants) on the entry module.

import { runJob } from "./runner.mjs";

export default {
  async scheduled(controller, env, ctx) {
    const summary = await runJob(controller.cron, env);
    console.log(JSON.stringify(summary));
    if (!summary.ok) throw new Error(`${summary.path} failed with ${summary.last.status}`);
  },
};

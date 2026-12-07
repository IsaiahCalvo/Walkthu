# Watch window 4, cycle 1 — transcription poll Function (#769)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA. Latest READY still `qa-evidence` `75961e30`. Git deploys on Nightly stay **disabled**. #811 still draft 04:41. Leftover Vercel `walkthrough` still **CANCELED** on watch-30 (`8939301f`, `dpl_kyYDy7ZHkp14etmwbvovPZmyKkBg`). Nothing in #759–#866 to close.

## Poll path

`useGlobalWorkspaceTranscription` (`enabled: audioTabActive`):

- `AI_JOB_POLL_INTERVAL_MS = 4_000` → **15 / min** while `transcriptionJob.presentation.isActive`.
- Each tick: `GET /api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId={recordingId}&limit=1` with `cache: "no-store"`.
- One fetch also runs when the Audio tab opens with a recording, even if no job is active.
- On success it calls `router.refresh()`.

The route (`ai-jobs/route.ts`) is a Pages Function (`_routes.json` `/api/*`): `requireUser()`, then Supabase `ai_jobs` select of **25 columns**, `eq` walkthrough/surface/source, `limit 1`.

Live unsigned (`walkthru-ey6.pages.dev`, dummy UUIDs, 4 hits):

| Path | HTTP | First | Warm median | Warm min–max |
| --- | ---: | ---: | ---: | --- |
| `/` static | 200 | 48 ms | **68 ms** | 53–83 |
| `/api/walkthroughs/…/ai-jobs` | **307** `/auth` | 325 ms | **313 ms** | 52–453 |

A 10-minute transcribe with the Audio tab open is **150 Function hits** through the 5.9 MiB isolate (#820), plus 150 `ai_jobs` reads. Cheapest: poll only while `document.visibilityState === "visible"`, back off to 15–30 s, or subscribe to `ai_jobs` realtime instead of HTTP.

Do not close #769. Pair with #820 / #866.

Raw: `watch-31-ai-jobs.json`.

# Watch window 4, cycle 8 — master moved; deleted-media purge still 50 (#819)

`origin/master` moved `e2712a0f` → **`519a930a`** (2026-12-07 16:18 UTC, *Polish Microsoft 365 browsing and add Excel node export*, #879). Nightly **0** of that SHA (git deploys still disabled; last READY `qa-evidence` `75961e30`). Live Pages still serves `app-BQeNwd4v.js` (the previous web). #811 still draft 04:41. Leftover `walkthrough` latest CANCELED is a mobile-store branch, not this SHA.

#879 touched OneDrive picker, HTTPS save links, and `node-list?format=xlsx`. It did **not** change `_routes.json`, `pdf.worker`, Home search, transcription poll, asset-url TTL, lucide, or fonts. Node-list xlsx is JSZip XML (JSZip was already in the isolate via walk-package zip). `exceljs` (~22 MiB source) was already imported from `node-sheet-workbook.ts` / server actions. **Nothing in #759–#868 to close.**

## #819 still live

`purgeDeletedMediaFiles` default `limit = 50`. The 03:00 cron (`audio-cleanup/route.ts`) calls it **once** after the drain loop. Recordings/walkthroughs/floor assets retry up to **5** batches; deleted photo files do not. `.catch` turns a throw into `{ failed: 1 }` and the run still returns. A 5.4 GiB bulk delete still takes ~72 days at 50/night.

## Node-list Function (unchanged cost, new xlsx branch)

`GET /api/walkthroughs/{id}/node-list` still `getWalkthroughDetails({ detailLevel: "full" })` + **20,000** cues, now optionally JSZip xlsx. Live unsigned (old Pages deploy): **401** (not 307), first **400 ms**, warm **254 ms** vs static **55 ms**. `?format=xlsx` 401 warm **304 ms**.

Do not close #819 / #817 / #820.

Raw: `watch-38-master.json`.

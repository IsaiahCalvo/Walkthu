# Watch window 3, cycle 1 — live Pages Function TTFB vs static

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41, 23 files, still no `vite.config`). Other open PRs ignored. Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830).

Probe: curl TTFB (`time_starttransfer`) against live `https://walkthru-ey6.pages.dev` from this VM (IAD). Five hits per path, 150 ms apart. No sign-in.

`_routes.json` still sends `/api/*`, `/manifest.webmanifest`, `/auth/callback`, and storage-sign to the Function. Everything else is static.

## TTFB (ms)

| Path | Kind | HTTP | Bytes | First | Warm median | Warm min–max | Cache-Control |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- |
| `/` | static | 200 | 2,650 | 52 | **43** | 37–55 | `public, max-age=0, must-revalidate` |
| `/icon-192.png` | static | 200 | 3,647 | 50 | 51 | 45–128 | same |
| `/pdf.worker.min.mjs` | static | 200 | 1,046,214 | 55 | 58 | 53–73 | same |
| **`/manifest.webmanifest`** | **Function** | 200 | **382** | **311** | **170** | **37–415** | **(none)** |
| `/api/_page-data/bootstrap` | Function | 200 | 201 | 235 | 154 | 42–267 | (none) |
| `/auth/callback` | Function | 307 | 0 | 260 | 45 | 38–250 | (none) |

Static HTML is a tight **37–55 ms**. The 382 B manifest is a Function with **no Cache-Control**. Warm hits swing **37–415 ms** (isolate cold vs hot). Gzip of the manifest is **233 B**.

That matches #759 (static file + a cache header) and #820 (the isolate is the 5.9 MiB bundle). Local first hit was 35 ms → ~2 ms once small. Live first hit is **311 ms** for 382 B.

Leftover Vercel project `walkthrough` still exists. Latest deploys are **CANCELED** on every `qa-evidence` push (including watch-19 `6016681e`). #763 stays open. Nightly still builds `qa-evidence` (#817).

Raw: `watch-21-ttfb.json`.

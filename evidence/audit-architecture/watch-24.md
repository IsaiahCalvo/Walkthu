# Watch window 3, cycle 4 — missing `/assets` still cached as HTML for a year (#835)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: GET live `walkthru-ey6.pages.dev`. No sign-in. `public/_headers` still has `/assets/*` → `public, max-age=31536000, immutable`. SPA fallback is not excluded.

## Live responses

| Path | HTTP | Body | Cache-Control |
| --- | ---: | --- | --- |
| `/` | 200 | HTML 2,650 B | `max-age=0, must-revalidate` |
| `/walkthroughs/no-such` | 200 | HTML 2,650 B | `max-age=0` |
| `/cmaps/UniJIS-UTF16-H.bcmap` | 200 | HTML 2,650 B | `max-age=0` |
| **`/assets/does-not-exist-BkKO91N0.js`** | **200** | **HTML 2,650 B** | **`max-age=31536000, immutable`** |
| **`/assets/app-BQeNwd4v-missing.js`** | **200** | **HTML 2,650 B** | **same 1y immutable** |
| `/assets/app-BQeNwd4v.js` (real) | 200 | JS 508,951 B | 1y immutable (correct) |
| `/pdf.worker.min.mjs` | 200 | JS 1,046,214 B | `max-age=0` |

A rolled hash after deploy would stick the SPA HTML in the browser as “that JS file” for a year. Pair with #812 (hash the worker under `/assets` only after 404s stop being HTML). Do not close.

Raw: `watch-24-assets.json`.

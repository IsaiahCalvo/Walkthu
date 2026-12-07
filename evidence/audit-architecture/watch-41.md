# Watch window 5, cycle 2 — Function TTFB after ~20 min idle

`origin/master` still **`01bd22ac`**. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on later `qa-evidence` `7ab46cde`. Nothing in #759–#868 to close.

Probe: first curl wave after the previous tick (~20 min). Chrome UA. `walkthru-ey6.pages.dev`. No sign-in.

Wrong `/api/bootstrap` and `/api/auth/state` 404s still go through the isolate (useful as Function-only hits). Real paths are `/api/_page-data/bootstrap` (**201 B**) and `/api/_page-data/auth-state` (**53 B**).

## First wave (after idle)

| Tag | Path | HTTP | Bytes | TTFB |
| --- | --- | ---: | ---: | ---: |
| static `/` | `/` | 200 | 2,650 | **76 ms** |
| manifest | `/manifest.webmanifest` | 200 | 382 | 48 ms |
| wrong bootstrap | `/api/bootstrap` | 404 | 22 | **329 ms** |
| wrong auth-state | `/api/auth/state` | 404 | 22 | **418 ms** |
| storage-sign miss | `/storage/v1/object/sign/walkthrough-assets/missing-watch-41` | 404 | 22 | **562 ms** |
| missing cmap | `/cmaps/missing-audit-watch-41.bcmap` | 404 | 0 | 89 ms |
| cmap hit | `/cmaps/Adobe-Japan1-0.bcmap` | 200 | 225 | 70 ms (`max-age=0`) |
| hashed JS | `/assets/app-qw5rubXU.js` | 200 | 510,948 | 64 ms (1y) |

Repeat of the same paths (isolate already up): storage-sign **251 ms**, manifest **293 ms**, cmap hit **309 ms**, wrong bootstrap **45 ms**.

## Real page-data paths (warm isolate)

| Path | HTTP | Bytes | TTFB 1 | TTFB 2 |
| --- | ---: | ---: | ---: | ---: |
| `/api/_page-data/bootstrap` | 200 | **201** | 72 ms | 74 ms |
| `/api/_page-data/auth-state` | 200 | **53** | 59 ms | 54 ms |
| `/manifest.webmanifest` | 200 | 382 | 187 ms | 62 ms |
| storage-sign miss | 404 | 22 | 55 ms | 57 ms |
| static `/` | 200 | 2,650 | 50 ms | 52 ms |

No multi-second Worker cold start after 20 min idle. Worst first Function was storage-sign **562 ms**. Once warm, bootstrap/auth-state match static HTML (~50–75 ms). Manifest still has **no Cache-Control** and still a Function (#759). Storage-sign 22 B miss still 55–562 ms (#762). Split (#820) is the 300–560 ms first wave, not seconds.

Raw: `watch-41-cold.json`.

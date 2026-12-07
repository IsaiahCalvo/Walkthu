# Watch window 4, cycle 9 — #881 live: close #812 and #835

`origin/master` moved again **`519a930a` → `01bd22ac`** (2026-12-07 16:25 UTC, *Fix Walkthru web audit regressions*, #881). Nightly **0** of that SHA. Live Pages now `app-qw5rubXU.js` (was `app-BQeNwd4v.js`). #811 still draft 04:41.

#881 hashes the PDF.js worker, copies cmaps on `postinstall`, and sends missing `/assets` through the Pages Function which returns **404 `no-store`**.

Live `walkthru-ey6.pages.dev` (2026-12-07T16:40Z):

| Path | HTTP | Bytes | Cache | TTFB |
| --- | ---: | ---: | --- | ---: |
| `/assets/pdf.worker.min-qwK7q_zL.mjs` | **200** | **1,046,214** | **1y immutable** | **70 ms** |
| `/pdf.worker.min.mjs` (deleted in git) | 200 | 1,046,214 | **s-maxage=604800** CDN ghost | 77 ms |
| `/assets/missing-audit-watch-39-bbbbbbbb.js` | **404** 0 B | **no-store** | **436 ms** (Function) |
| `/cmaps/Adobe-Japan1-0.bcmap` | 200 | 225 | max-age=0 | **439 ms** |
| `/cmaps/Adobe-GB1-UCS2.bcmap` | 200 | 33,974 | max-age=0 | **489 ms** |
| `/standard_fonts/LiberationSans-Regular.otf` | **404** | 0 | no-store | 92 ms |
| `/embedpdf/pdfium.wasm` | 200 | 4,626,775 | max-age=0 | 81 ms |
| hashed `/assets/*.js` | 200 | — | 1y immutable | 60–74 ms |

Close **#812** (hashed worker, 1y, 70 ms). Close **#835** (missing hash is 404 no-store, not HTML). Do **not** close #864: cmaps exist but `/cmaps/*` is a Function include (~450 ms, max-age=0); `standard_fonts` still 404 for LiberationSans. Do not close #761 (Home still modulepreloads editor + pdfjs) or #764.

Raw: `watch-39-881.json`.

# Watch window 4, cycle 6 — live cache headers (#812 / #835 / #764)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-35 `e3ddfcdc` (`dpl_EQHdQKpU5cbmWpAR5diukpBkURZU`). Nothing in #759–#868 to close.

Live `walkthru-ey6.pages.dev` (Home HTML still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-Be45Eedx.js` — #761). `_headers` gives `/assets/*` 1y immutable; everything else `max-age=0, must-revalidate`.

| Path | HTTP | Bytes | Cache | Body |
| --- | ---: | ---: | --- | --- |
| `/` | 200 | 2,650 | max-age=0 | HTML |
| `/pdf.worker.min.mjs` | 200 | **1,046,214** (gzip-9 **287,697**) | **max-age=0** | JS worker |
| `/assets/vendor-pdfjs-Be45Eedx.js` | 200 | 420,336 | 1y immutable | hashed JS |
| `/assets/app-BQeNwd4v.js` | 200 | 508,951 | 1y immutable | hashed JS |
| `/assets/missing-audit-watch-36-aaaaaaaa.js` | **200** | 2,650 | **1y immutable** | **SPA HTML** |
| `/embedpdf/pdfium.wasm` | 200 | **4,626,775** | **max-age=0** | real wasm |
| `/pdfium.wasm` | 200 | 2,650 | max-age=0 | SPA HTML (wrong path) |
| `/cmaps/Adobe-GB1-UCS2` | 200 | 2,650 | max-age=0 | SPA HTML (#864) |
| `/standard_fonts/LiberationSans-Regular.otf` | 200 | 2,650 | max-age=0 | SPA HTML |

Do not close #812 (worker still unhashed, revalidate **1,022 KiB** every walk that starts PDF.js). Do not close #835 (missing `/assets` hash is HTML with a 1-year cache). Do not close #764 (wasm still on the deploy at `/embedpdf/pdfium.wasm`, **4,518 KiB**, max-age=0).

Raw: `watch-36-cache.json`.

# Watch window 2, cycle 10 — walk-open PDF extra fetches

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: open `/try` with the same tiny 1-page PDF as the memory run, log every response. Local preview `40c870b8`. Then HEAD live `walkthru-ey6.pages.dev` for cache and gzip. No sign-in.

## Local `/try` walk open (41 responses, 4.29 MB)

| File | Bytes | Notes |
| --- | ---: | --- |
| `/pdf.worker.min.mjs` | **1,046,214** | unhashed, first request on canvas |
| `/assets/walkthrough-viewer-*.js` | 977,589 | viewer chunk |
| `/assets/app-*.js` | 508,949 | already on Home |
| `/assets/vendor-editor-*.js` | 494,148 | TipTap still pulled (#761) |
| `/assets/vendor-pdfjs-*.js` | 420,336 | PDF.js main |
| `/assets/pdf-renderer-*.js` | 96,008 | |
| Google Fonts CSS + Geist latin | 11,572 + 29,400 | no Mono on `/try` |
| `/embedpdf/pdfium.wasm` | **0** | not fetched |
| cmaps / standard fonts | **0** | not fetched |
| `*.map` | **0** | none in `dist/` (100 files, 11.9 MB) |

No cmap GETs. Worker is the extra **1,022 KiB** on every walk that starts PDF.js.

## Live Pages (`walkthru-ey6.pages.dev`)

| Path | Raw | Gzip | `Cache-Control` |
| --- | ---: | ---: | --- |
| `/pdf.worker.min.mjs` | 1,046,214 | **286,964** | `public, max-age=0, must-revalidate` |
| `/embedpdf/pdfium.wasm` | 4,626,775 | 2,128,117 | same (`max-age=0`) |
| `/cmaps/UniJIS-UTF16-H.bcmap` | 2,650 HTML | — | SPA fallback, `text/html` |

#812 still open: hashing the worker under `/assets` would make this **280 KiB gzip** immutable for a year instead of revalidating on every walk. Do not close. No new issue (cmaps unused on this PDF; SPA fallback is the same class as #835).

Raw: `watch-20-pdf-net.json`.

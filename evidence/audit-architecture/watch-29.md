# Watch window 3, cycle 9 — Home idle viewer preload (#761)

`origin/master` still `e2712a0f`. Nightly **0** deployments of that SHA. Latest READY still `qa-evidence` `75961e30`. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

## What Home downloads without a walk

`index.html` modulepreloads TipTap + PDF.js on **every** SPA entry, including signed-out `/` and `/auth`. Puppeteer, 4.5 s, no sign-in:

| Page | Landed | Total bytes | vendor-pdfjs | vendor-editor | app | walkthrough-viewer | heic-decode |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| local `/` | `/` | 1,850,498 | 429,434 | 494,148 | 508,949 | 0 | 0 |
| local `/auth` | `/auth` | 1,852,922 | 429,434 | 494,148 | 508,949 | 0 | 0 |
| local `/try` | `/try` | 1,850,498 | 429,434 | 494,148 | 508,949 | 0 | 0 |
| live `/` | `/` | 1,849,351 | 429,434 | 494,148 | 508,951 | 0 | 0 |
| live `/auth` | `/auth` | 1,848,654 | 429,434 | 494,148 | 508,951 | 0 | 0 |

gzip-9 of those chunks: vendor-pdfjs **122 KiB**, vendor-editor **153 KiB**, app **152 KiB**. A bounce on Sign in still pays **~275 KiB gzip** of PDF.js + TipTap that the auth form never uses. Live manifest is the Function **382 B** (#759); local preview falls back to HTML.

`/try` does **not** fetch `walkthrough-viewer` until a file is chosen (CJK probe later loads `/pdf.worker.min.mjs`). HEIC (**1,460,801 B / 519 KiB gzip**) stayed lazy. Do not close #779.

## Signed-in Home idle preload (code)

`HomeTabContent` mounts an empty-deps effect that `requestIdleCallback`s `preloadWalkthroughViewerCode()` with a **3,000 ms** timeout (or `setTimeout` 1,500 ms). That dynamic-imports `@/components/viewer/walkthrough-viewer`.

`dist/assets/walkthrough-viewer-CgvA_V21.js` is **977,589 B / 286,828 B gzip**. It is not a Home modulepreload, so signed-out visits skip it. A signed-in Home that never opens a walk still pulls **~287 KiB gzip** of viewer after idle, on top of the 275 KiB already preloaded.

`heic-decode` is in the viewer's `mapDeps` (dynamic). Idle preload does not download the 1.4 MiB decoder until a HEIC floor is shown.

Do not close #761. Drop the two vendor modulepreloads from `index.html`, and only call `preloadWalkthroughViewerCode` on hover/press (`warmWalkthroughOpen` already does that).

Raw: `watch-29-net.json`.

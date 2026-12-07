# Watch window 2, cycle 7 — Google Fonts bytes on Home

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830). Nothing to re-measure.

All six window probes are done. Follow-on: live bytes for [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775). No sign-in. Chrome mobile UA. `walkthru.tools` is 403 from this VM; measured `walkthru-ey6.pages.dev` and local preview.

## Home HTML

Both local `40c870b8` (`2,424 B`) and live Pages (`2,650 B`) still `<link>` Google Fonts CSS for Geist 400/500/600/700 and Geist Mono 400/500, plus preconnect to `fonts.googleapis.com` and `fonts.gstatic.com`. The stylesheet is render-blocking in `<head>`.

## What the CSS pulls (2026-12-07)

| Asset | Bytes | Time | Cache |
| --- | ---: | ---: | --- |
| `css2` stylesheet | **11,740** | 30 ms (this VM) | `private, max-age=86400` |
| Geist latin woff2 (400–700 share one file) | **29,288** | 20 ms | `public, max-age=31536000` |
| Geist Mono latin woff2 (400–500 share one file) | **23,108** | 19 ms | `public, max-age=31536000` |
| **English Home, used files** | **64,136** | CSS then 2 fonts | not on Cloudflare |
| All 11 unique unicode-range files | **146,464** | if every range loads | same |

32 `@font-face` rules, **11** unique woff2 URLs. A US English Home loads **3** third-party GETs after the two preconnects (CSS + 2 latin files), **63 KiB**. Fast 3G (~1.6 Mbps, 562 ms RTT) is about **one extra RTT for CSS**, then ~320 ms of font transfer. Smaller than unused JS (**417 KiB**, #761). Still not on the Pages CDN, and a locked-down job-site network can stall text.

Self-host the two latin woff2 files next to `dist/assets` and drop the Google `<link>`. Preload Geist 400 only if Home needs it.

Do not close #775. Do not put it in the top-15; #761 is still the first-visit win.

## 60-min memory sampler (still running)

Started 09:26 UTC. At **871 s** (~14.5 min idle after the 8 min interactive): DOM **1,127**, listeners **997**, heap **9.58 MB**, same as t8. Harvest at ~10:26.

`PdfRenderer` now keys the session on `storagePath`, not `signedUrl` (test in `idle-memory-leak.test.tsx`). That is why a signed-in URL refresh should not remount PDF.js. `/try` uses a blob URL, so it never hits the 30–60 s PDF sign timer. [#432](https://github.com/IsaiahCalvo/Walkthu/issues/432) stays closed.

Raw: `watch-17-fonts.json`

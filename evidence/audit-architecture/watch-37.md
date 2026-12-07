# Watch window 4, cycle 7 — live Google Fonts on Home (#775)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-36 `8d6c3378` (`dpl_DU3JkBiC8wjWykJ1fzyczxzcbYsu`). Nothing in #759–#868 to close.

Live Home HTML (`walkthru-ey6.pages.dev`) still has a **render-blocking** `stylesheet` to Google Fonts:

`css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap`

Chrome UA, 2026-12-07T16:00Z:

| What | Count / bytes |
| --- | ---: |
| CSS | **11,572 B**, **32** `@font-face` |
| Unique woff2 | **11** files, **146,868 B** |
| Latin files (U+0000, 2 variable fonts) | **52,528 B** |
| CSS + latin (English Home) | **64,100 B** / **3 GETs** |
| CSS + all ranges | **158,440 B** |

Weights still 400/500/600/700 + Mono 400/500. `display=swap` does not stop the CSS from blocking first paint. Phone loads the same six faces as local TTFs (`566 KiB`, watch-33); web still goes to `fonts.googleapis.com` / `fonts.gstatic.com` (CSP allows both).

Do not close #775. Cheapest: self-host the two latin woff2 under `/assets` (hashed, 1y) and drop the blocking stylesheet.

Raw: `watch-37-fonts.json`.

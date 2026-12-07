# Watch window 5, cycle 1 — CJK paint after #881; cmaps still Function `max-age=0`

`origin/master` still **`01bd22ac`**. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED**.

[#864](https://github.com/IsaiahCalvo/Walkthu/issues/864) is already closed by #881. Live `/try` (no sign-in) with the same 1,014 B KozMinPro / `90ms-RKSJ-H` fixture now **paints**:

- canvas 800×400, **1,163** non-white pixels (was a blank white page on watch-28)
- fetches hashed worker `/assets/pdf.worker.min-qwK7q_zL.mjs` (1y immutable)
- then `/cmaps/90ms-RKSJ-H.bcmap` **200** 721 B and `/cmaps/Adobe-Japan1-UCS2.bcmap` **200** 40,951 B, both **`max-age=0`**
- console: `Cannot load system font: KozMinPro-Regular` (substitute), not the old `cMapUrl` error

Screenshot: `watch-40-cjk.png` (glyphs `0 B` — CID 0x3042 through the cmap).

`LiberationSans-Regular.otf` 404 was the **wrong name**. Live `/standard_fonts/LiberationSans-Regular.ttf` is **200** 139,512 B. `FoxitSerif.pfb` **200** 19,469 B.

`_routes.json` still **includes** `/cmaps/*` and `/standard_fonts/*`. The Function 404s HTML fallbacks (`no-store`) but does **not** stamp a long cache on hits, so every CJK open revalidates through the isolate:

| Path | HTTP | Bytes | Cache | TTFB |
| --- | ---: | ---: | --- | ---: |
| `/cmaps/Adobe-Japan1-0.bcmap` | 200 | 225 | max-age=0 | **284 ms** |
| `/cmaps/Adobe-Japan1-UCS2.bcmap` | 200 | 40,951 | max-age=0 | **211 ms** |
| `/cmaps/90ms-RKSJ-H.bcmap` | 200 | 721 | max-age=0 | **474 ms** |
| `/cmaps/UniJIS-UTF16-H.bcmap` | 200 | 39,443 | max-age=0 | **236 ms** |
| `/standard_fonts/FoxitSerif.pfb` | 200 | 19,469 | max-age=0 | 86 ms |
| `/standard_fonts/LiberationSans-Regular.ttf` | 200 | 139,512 | max-age=0 | 79 ms |
| `/assets/app-qw5rubXU.js` | 200 | 510,948 | **1y immutable** | 225 ms |
| `/cmaps/missing-audit-watch-40.bcmap` | **404** 0 B | **no-store** | 87 ms |

Do not reopen #864. New follow-on: stamp 1y cache on successful cmap/font hits (same branch already used for hashed `/assets`), or drop those prefixes from `_routes.json` once misses are safe.

Raw: `watch-40-cjk.json`, `watch-40-headers.json`.

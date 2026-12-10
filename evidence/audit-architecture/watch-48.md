# Watch window 6 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. No live sign-in.

Live host `https://walkthru-ey6.pages.dev` (`app-B0Zvs1pa.js`). No local `vite preview` this tick — Pages is that SHA.

Throttle: Chrome Fast 3G applied (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Lighthouse 13.7.0 `throttlingMethod: simulate` (same numbers).

Signed-in walk is not measured. `/try` is the no-account analog: DeviceTry, tiny 1-page PDF, wait for `[data-testid=recording-toggle]`.

## Already-filed media issues (Isaiah 03:21)

Do **not** file again.

| Surface | Issue | Watch-47 size | Fix already in the issue |
| --- | --- | --- | --- |
| Node strip 56–80 px | [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) | 12 MP JPEG **2,573,395 B** → 160×120 **5,434 B** | Thumb variant **at upload**; carousel `src` = thumb; original for lightbox |
| Home 88×62 cards | [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) | First paint ~10 × 300 KiB = **~3,000 KiB**; 176×124 would be **5,994 B** each | Home-sized raster **at upload** (max edge ~256); keep 1280 px for the viewer |

## Lighthouse 13.7 simulate (production)

| | Home pages.dev | `/try` pages.dev |
| --- | ---: | ---: |
| Performance | 0.99 | 0.99 |
| FCP / LCP / TTI | **1.56 s** | **1.56 s** |
| TBT | 0 | 0 |
| TTFB (observe) | 18 ms | 19 ms |
| Unused JS | **439 KiB** | **439 KiB** |

TTI equals FCP because the HTML `boot-frame` paints and TBT is 0. That is **not** app-ready. Watch-14’s 5.7 / 8.5 s TTI was before this skeleton counted as LCP.

Unused transfer:

| Chunk | Transfer | Unused | Raw |
| --- | ---: | ---: | ---: |
| `vendor-editor-BYEsJdUD.js` | 152 KiB | 140 KiB | 483 KiB |
| `app-B0Zvs1pa.js` | 172 KiB | 131 KiB | 577 KiB |
| `vendor-pdfjs-D1Jhe0SC.js` | 121 KiB | 116 KiB | 411 KiB |
| `vendor-supabase-DzH-GSKa.js` | 54 KiB | 52 KiB | 211 KiB |

## Puppeteer CDP (real throttle)

| Step | pages.dev |
| ---: | ---: |
| Home first `button` / `a` / `input` | **5,080 ms** (watch-14: 4,895 ms) |
| Home TTFB / `domInteractive` / `load` | 583 / 1,196 / 4,411 ms |
| `/try` `[data-testid=device-open]` | **1,558 ms** |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,158 ms** |
| Record toggle visible | yes |

Walk open / Record is still faster than Home. Home’s 5 s wait is still TipTap + PDF.js preload (#761) under Fast 3G. Do not file a second issue. Do not close #761.

Raw: `watch-48-tti.json`

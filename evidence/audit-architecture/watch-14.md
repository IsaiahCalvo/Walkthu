# Watch window 2, cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Closed in #759–#839: only #830 (SSO, not planned). No #759–#821 close.

No sign-in. `walkthru.tools` is 403 from this VM; live host is `https://walkthru-ey6.pages.dev`. Local host is `vite preview` of `apps/web/dist` (`40c870b8`) on `http://127.0.0.1:4173`. Pages web JS is `app-BQeNwd4v.js` (`e2712a0f`); local is `app-BkKO91N0.js`. Same packing besides favicon.

Throttle: Chrome Fast 3G (562.5 ms RTT, ~1,475 kbps down, 675 kbps up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625 (Moto G Power). Lighthouse 13.7.0 `throttlingMethod: simulate`. Puppeteer CDP uses the same numbers on a real Chrome.

Signed-in walk open / Record is not measured (needs an account). `/try` is the no-account analog: DeviceTry, then a tiny 1-page PDF, wait for `[data-testid=recording-toggle]`.

## Lighthouse 13.7 simulate

| | Home local | `/try` local | Home pages.dev |
| --- | ---: | ---: | ---: |
| Performance | 63 | 68 | 65 |
| FCP | 5.1 s | 5.1 s | 5.7 s |
| LCP | **8.5 s** | **5.1 s** | **5.7 s** |
| TTI | **8.5 s** | **5.1 s** | **5.7 s** |
| TBT | 0 | 0 | 0 |
| TTFB (unthrottled observe) | 7 ms | 1 ms | 37 ms |
| Unused JS | **417 KiB** | **417 KiB** | **417 KiB** |

TTI equals LCP. TBT is 0, so the wait is download + first paint, not main-thread blocking.

Unused transfer on Home (same chunks as watch-1 Slow 4G):

| Chunk | Transfer | Unused |
| --- | ---: | ---: |
| `vendor-editor-*.js` | 150 KiB | 139 KiB |
| `vendor-pdfjs-*.js` | 120 KiB | 116 KiB |
| `app-*.js` | 149 KiB | 110 KiB |
| `vendor-supabase-*.js` | 54 KiB | 52 KiB |

Google Fonts still on the chain (CSS 1.3 KiB + Geist woff2 29.8 KiB). Already #775.

## Puppeteer CDP (real throttle)

| Step | local | pages.dev |
| --- | ---: | ---: |
| Home first `button` / `a` / `input` | 4,898 ms | 4,895 ms |
| Home TTFB / `domInteractive` / `load` | 564 / 602 / 4,191 ms | 579 / 624 / 4,190 ms |
| `/try` `[data-testid=device-open]` | 2,115 ms | 931 ms |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,092 ms** | **3,056 ms** |
| Record toggle visible | yes | yes |

Walk open / Record is **not** slower than Home. The 8.5 s Home Lighthouse TTI is the same TipTap + PDF.js preload as #761 under Fast 3G instead of Slow 4G (4.2 s). Do not file a second issue. Do not close #761.

## Verdict

#761 stays open. Top-15 #761 row now carries Fast 3G TTI. Next probe is hosting cost.

Raw: `watch-14-tti.json`

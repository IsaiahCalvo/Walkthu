# Watch window 47 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. CSS still `app-DIVjO9yB.css`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 837 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,738 ms** on `app-CWmCmblv.js` (**−55 ms** vs watch-452 **5,793 ms**; **+557 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps still `max-age=0`
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed `qa-evidence` `00a47567` **CANCELED** (`dpl_DFA4qisCXMsqumkX8uKgyVbkSDFP`). Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-CWmCmblv.js`) | Watch-452 (`app-CWmCmblv.js`) | Watch-442 (`app-CWmCmblv.js`) | Watch-382 (`app-BgyHRw60.js`) |
| --- | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,738 ms** | 5,793 | 5,768 | 5,181 |
| Home TTFB / `domInteractive` / `load` | 584 / 1,313 / 4,954 ms | 583 / 1,395 / 4,993 | 585 / 1,213 / 4,976 | 585 / 1,204 / 4,442 |
| `/try` `[data-testid=device-open]` **cache off** | **5,018 ms** | 5,016 | 5,021 | 4,560 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,589 ms** | 3,666 | 3,605 | 3,259 |
| Record toggle visible | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,738 ms** on `app-CWmCmblv.js` is **−55 ms** vs watch-452 (same 744,866 B raw; jitter). Fast 3G app transfer **225,480 B**. `load` **4,954 ms**. Still the same packing: editor + pdfjs on first paint. #761 is not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-CWmCmblv.js` | 225,480 | 225,180 | 4,079 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,689 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,818 | 123,518 | 3,347 |
| `vendor-supabase-eBpIWY2m.js` | 55,448 | 55,148 | 2,250 |
| `app-DIVjO9yB.css` | 34,166 | 33,866 | 1,833 |
| `manifest.webmanifest` | 536 | 236 | 837 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-462-tti.json`

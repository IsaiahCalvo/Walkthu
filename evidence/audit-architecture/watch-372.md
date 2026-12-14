# Watch window 38 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 754 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-364 `a88bf5ce` **CANCELED** (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365–371 not listed. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-362 | Watch-352 | Watch-342 | Watch-332 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,288 ms** | 5,160 | 5,189 | 5,243 | 5,247 |
| Home TTFB / `domInteractive` / `load` | 583 / 1,215 / 4,475 ms | 587 / 1,316 / 4,440 | 584 / 1,212 / 4,454 | 582 / 1,308 / 4,462 | 588 / 1,322 / 4,466 |
| `/try` `[data-testid=device-open]` **cache off** | **4,664 ms** | 4,575 | 4,537 | 4,535 | 4,515 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,605 ms** | 3,244 | 3,297 | 3,230 | 3,220 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.7 s**, same TipTap + PDF.js preload as Home. Home first-control **5,288 ms** on `app-BgyHRw60.js` is **+128 ms** vs watch-362 (5,160). Fast 3G app transfer **178,484 B** (same as watch-362). `load` **4,475 ms** vs watch-362 **4,440 ms**. Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BgyHRw60.js` | 178,484 | 178,184 | 3,598 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,478 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,879 | 123,579 | 3,143 |
| `vendor-supabase-DzH-GSKa.js` | 55,306 | 55,006 | 2,038 |
| `app-B5LNoOt5.css` | 24,643 | 24,343 | 1,425 |
| `manifest.webmanifest` | 536 | 236 | 754 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-372-tti.json`

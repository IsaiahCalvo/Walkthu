# Watch window 35 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 753 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-339 `10efc84c` **CANCELED** (`dpl_8SvTC6jPxoSGeDQtMYerMo4hNA2t`). Watch-340–341 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-332 | Watch-322 | Watch-312 | Watch-302 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,243 ms** | 5,247 | 5,208 | 5,163 | 5,161 |
| Home TTFB / `domInteractive` / `load` | 582 / 1,308 / 4,462 ms | 588 / 1,322 / 4,466 | 584 / 1,317 / 4,475 | 583 / 1,316 / 4,426 | 582 / 1,204 / 4,428 |
| `/try` `[data-testid=device-open]` **cache off** | **4,535 ms** | 4,515 | 4,583 | 4,529 | 4,537 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,230 ms** | 3,220 | 3,240 | 3,262 | 3,241 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,243 ms** on `app-BgyHRw60.js` is **−4 ms** vs watch-332 (5,247). Fast 3G app transfer **178,484 B** (same as watch-332). `load` **4,462 ms** vs watch-332 **4,466 ms**. Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BgyHRw60.js` | 178,484 | 178,184 | 3,602 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 | 3,490 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,133 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,020 |
| `app-B5LNoOt5.css` | 24,617 | 24,317 | 1,375 |
| `manifest.webmanifest` | 536 | 236 | 753 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-342-tti.json`

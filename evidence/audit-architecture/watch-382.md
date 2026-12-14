# Watch window 39 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 757 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-381 `4ab13f04` **CANCELED** (`dpl_9nh2dXED5nuN6cfKxGEXgytzPxQ2`). Watch-373–380 not listed. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-372 | Watch-362 | Watch-352 | Watch-342 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,181 ms** | 5,288 | 5,160 | 5,189 | 5,243 |
| Home TTFB / `domInteractive` / `load` | 585 / 1,204 / 4,442 ms | 583 / 1,215 / 4,475 | 587 / 1,316 / 4,440 | 584 / 1,212 / 4,454 | 582 / 1,308 / 4,462 |
| `/try` `[data-testid=device-open]` **cache off** | **4,560 ms** | 4,664 | 4,575 | 4,537 | 4,535 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,259 ms** | 3,605 | 3,244 | 3,297 | 3,230 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.6 s**, same TipTap + PDF.js preload as Home. Home first-control **5,181 ms** on `app-BgyHRw60.js` is **−107 ms** vs watch-372 (5,288) / **+21 ms** vs watch-362 (5,160). Fast 3G app transfer **178,535 B** (watch-372 178,484). `load` **4,442 ms** vs watch-372 **4,475 ms**. Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BgyHRw60.js` | 178,535 | 178,235 | 3,600 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 | 3,479 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,122 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,032 |
| `app-B5LNoOt5.css` | 24,643 | 24,343 | 1,388 |
| `manifest.webmanifest` | 536 | 236 | 757 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-382-tti.json`

# Watch window 40 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 846 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,702 ms** on `app-CezY70Fr.js` (**+521 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-391 `0550b7f6` **CANCELED** (`dpl_J4ZaiczspyCDhJ9Lp61QcSiMQHA4`). Current master leftover `7efa49e2` **CANCELED**. Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-CezY70Fr.js`) | Watch-382 (`app-BgyHRw60.js`) | Watch-372 | Watch-362 | Watch-352 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,702 ms** | 5,181 | 5,288 | 5,160 | 5,189 |
| Home TTFB / `domInteractive` / `load` | 586 / 1,206 / 4,933 ms | 585 / 1,204 / 4,442 | 583 / 1,215 / 4,475 | 587 / 1,316 / 4,440 | 584 / 1,212 / 4,454 |
| `/try` `[data-testid=device-open]` **cache off** | **5,005 ms** | 4,560 | 4,664 | 4,575 | 4,537 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,651 ms** | 3,259 | 3,605 | 3,244 | 3,297 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,702 ms** on `app-CezY70Fr.js` is **+521 ms** vs watch-382 (5,181 on the smaller `app-BgyHRw60.js`). Fast 3G app transfer **225,265 B** (watch-382 **178,535 B**, **+46,730 B**). `load` **4,933 ms** vs watch-382 **4,442 ms**. Still the same packing: editor + pdfjs on first paint. #761 is worse, not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-CezY70Fr.js` | 225,265 | 224,965 | 4,070 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,688 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,875 | 123,575 | 3,362 |
| `vendor-supabase-eBpIWY2m.js` | 55,378 | 55,078 | 2,250 |
| `app-DHrQ7U4R.css` | 33,541 | 33,241 | 1,848 |
| `manifest.webmanifest` | 536 | 236 | 846 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-392-tti.json`

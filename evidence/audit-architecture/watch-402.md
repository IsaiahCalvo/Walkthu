# Watch window 41 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30`; current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 843 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,706 ms** on `app-CezY70Fr.js` (**+4 ms** vs watch-392 **5,702 ms**; **+525 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-401 `08a7b333` **CANCELED** (`dpl_Gbb8JCtsZ88v7M5WHd2wGJbgjyNC`). Current master leftover `7efa49e2` **CANCELED**. Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-CezY70Fr.js`) | Watch-392 | Watch-382 (`app-BgyHRw60.js`) | Watch-372 | Watch-362 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,706 ms** | 5,702 | 5,181 | 5,288 | 5,160 |
| Home TTFB / `domInteractive` / `load` | 585 / 1,363 / 4,931 ms | 586 / 1,206 / 4,933 | 585 / 1,204 / 4,442 | 583 / 1,215 / 4,475 | 587 / 1,316 / 4,440 |
| `/try` `[data-testid=device-open]` **cache off** | **5,005 ms** | 5,005 | 4,560 | 4,664 | 4,575 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,570 ms** | 3,651 | 3,259 | 3,605 | 3,244 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,706 ms** on `app-CezY70Fr.js` is **+4 ms** vs watch-392 and **+525 ms** vs watch-382 (5,181 on the smaller `app-BgyHRw60.js`). Fast 3G app transfer **225,246 B** (watch-392 **225,265 B**). `load` **4,931 ms**. Still the same packing: editor + pdfjs on first paint. #761 is not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-CezY70Fr.js` | 225,246 | 224,946 | 4,071 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,703 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,818 | 123,518 | 3,345 |
| `vendor-supabase-eBpIWY2m.js` | 55,378 | 55,078 | 2,257 |
| `app-DHrQ7U4R.css` | 33,578 | 33,278 | 1,806 |
| `manifest.webmanifest` | 536 | 236 | 843 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-402-tti.json`

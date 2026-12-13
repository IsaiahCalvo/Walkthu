# Watch window 31 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 743 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed this tick `55e1f4ab` **CANCELED** (`dpl_35WoLyPbs7MPcZmtLiN9YthufqGT`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-292 | Watch-282 | Watch-272 | Watch-262 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,161 ms** | 5,222 | 5,190 | 5,266 | 5,176 |
| Home TTFB / `domInteractive` / `load` | 582 / 1,204 / 4,428 ms | 610 / 1,236 / 4,488 | 583 / 1,204 / 4,451 | 583 / 1,205 / 4,470 | 584 / 1,205 / 4,440 |
| `/try` `[data-testid=device-open]` **cache off** | **4,537 ms** | 4,553 | 4,542 | 4,556 | 4,520 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,241 ms** | 3,257 | 3,243 | 3,252 | 3,245 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,161 ms** on `app-BgyHRw60.js` is ~61 ms below watch-292 (5,222) and ~29 ms below watch-282 (5,190). Fast 3G app transfer **178,484 B** (watch-292 178,586). Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BgyHRw60.js` | 178,484 | 178,184 | 3,593 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,481 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,803 | 123,503 | 3,123 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,018 |
| `app-B5LNoOt5.css` | 24,643 | 24,343 | 1,395 |
| `manifest.webmanifest` | 536 | 236 | 743 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-302-tti.json`

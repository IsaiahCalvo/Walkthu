# Watch window 27 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`9aef86ac`** (#1042 auth-link hash). Nightly latest listed READY still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). Live Pages still `app-DR9LaSYY.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 755 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-261 `0af1a246` **CANCELED** (`dpl_DdqcYkJAQ99v9r3bECce2h7ikfMf`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-252 | Watch-242 | Watch-232 | Watch-222 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,176 ms** | 5,175 | 5,119 | 5,128 | 5,158 |
| Home TTFB / `domInteractive` / `load` | 584 / 1,205 / 4,440 ms | 583 / 1,315 / 4,447 | 583 / 1,196 / 4,431 | 584 / 1,203 / 4,438 | 598 / 1,222 / 4,443 |
| `/try` `[data-testid=device-open]` **cache off** | **4,520 ms** | 4,520 | 4,541 | 4,509 | 4,514 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,245 ms** | 3,270 | 3,275 | 3,231 | 3,263 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,176 ms** is in the 5,119–5,191 cluster on the new `app-DR9LaSYY.js` (same as previous `app-B0Zvs1pa.js` within 1 ms).

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-DR9LaSYY.js` | 175,460 | 175,160 | 3,582 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,471 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,833 | 123,533 | 3,143 |
| `vendor-supabase-DzH-GSKa.js` | 55,375 | 55,075 | 2,070 |
| `app-Bp2CW_4c.css` | 24,600 | 24,300 | 1,400 |
| `manifest.webmanifest` | 536 | 236 | 755 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-262-tti.json`

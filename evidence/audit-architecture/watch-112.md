# Watch window 12 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 777 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` **CANCELED** on watch-111 `d6a30984` (`dpl_f5pmwPMQTEF4zctE4UNG2dWGnMqb`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/58/63/72/82/92/102). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-102 | Watch-92 |
| --- | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,195 ms** | 5,160 | 5,188 |
| Home TTFB / `domInteractive` / `load` | 583 / 1,209 / 4,466 ms | 598 / 1,222 / 4,470 | 588 / 1,217 / 4,465 |
| `/try` `[data-testid=device-open]` **cache off** | **4,531 ms** | 4,515 | 4,528 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,226 ms** | 3,259 | 3,257 |
| Record toggle visible | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,732 | 175,432 | 3,596 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 | 3,476 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,150 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,021 |
| `app-Bp2CW_4c.css` | 24,600 | 24,300 | 1,407 |
| `manifest.webmanifest` | 536 | 236 | 777 |

Do **not** close #761. No new issue.

Raw: `watch-112-tti.json`

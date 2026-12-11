# Watch window 14 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 754 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` **CANCELED** on watch-131 `c2f1d5e0` (`dpl_5KAJN1ewkqN1auoddHFBpnDZBRf7`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/58/63/72/82/92/102/112/122). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-122 | Watch-112 |
| --- | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,153 ms** | 5,196 | 5,195 |
| Home TTFB / `domInteractive` / `load` | 585 / 1,205 / 4,437 ms | 603 / 1,227 / 4,469 | 583 / 1,209 / 4,466 |
| `/try` `[data-testid=device-open]` **cache off** | **4,513 ms** | 4,522 | 4,531 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,258 ms** | 3,237 | 3,226 |
| Record toggle visible | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,732 | 175,432 | 3,580 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,468 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,126 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,061 |
| `app-Bp2CW_4c.css` | 24,581 | 24,281 | 1,390 |
| `manifest.webmanifest` | 536 | 236 | 754 |

Do **not** close #761. No new issue.

Raw: `watch-132-tti.json`

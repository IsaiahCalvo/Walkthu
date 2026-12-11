# Watch window 16 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 757 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` **CANCELED** on watch-151 `c69aee80` (`dpl_H56FGjJzDUUEemCC7fpQQKVJZtVv`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/58/63/72/82/92/102/112/122/132/142). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-142 | Watch-132 |
| --- | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,145 ms** | 5,141 | 5,153 |
| Home TTFB / `domInteractive` / `load` | 587 / 1,213 / 4,451 ms | 582 / 1,332 / 4,434 | 585 / 1,205 / 4,437 |
| `/try` `[data-testid=device-open]` **cache off** | **4,521 ms** | 4,529 | 4,513 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,252 ms** | 3,254 | 3,258 |
| Record toggle visible | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,732 | 175,432 | 3,591 |
| `vendor-editor-BYEsJdUD.js` | 155,470 | 155,170 | 3,479 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,137 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 | 2,040 |
| `app-Bp2CW_4c.css` | 24,546 | 24,246 | 1,410 |
| `manifest.webmanifest` | 536 | 236 | 757 |

Do **not** close #761. No new issue.

Raw: `watch-152-tti.json`

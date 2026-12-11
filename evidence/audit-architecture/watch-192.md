# Watch window 20 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 766 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-191 `4357eaf3` **CANCELED** (`dpl_44YuuyiRFyeFeYJuHdjpApv7WjM2`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/…/182). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-182 | Watch-172 | Watch-162 |
| --- | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,150 ms** | 5,139 | 5,449 | 5,153 |
| Home TTFB / `domInteractive` / `load` | 588 / 1,324 / 4,439 ms | 602 / 1,235 / 4,439 | 621 / 1,348 / 4,473 | 583 / 1,213 / 4,439 |
| `/try` `[data-testid=device-open]` **cache off** | **4,515 ms** | 4,511 | 4,527 | 4,511 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,251 ms** | 3,260 | 3,290 | 3,267 |
| Record toggle visible | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,150 ms** is in the 5,139–5,153 cluster; watch-172 **5,449 ms** was Fast 3G jitter on the same live JS.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,821 | 175,521 | 3,598 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,485 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,879 | 123,579 | 3,150 |
| `vendor-supabase-DzH-GSKa.js` | 55,446 | 55,146 | 2,069 |
| `app-Bp2CW_4c.css` | 24,600 | 24,300 | 1,405 |
| `manifest.webmanifest` | 536 | 236 | 766 |

Do **not** close #761. No new issue.

Raw: `watch-192-tti.json`

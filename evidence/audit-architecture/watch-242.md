# Watch window 25 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 756 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-241 `ef555cbc` **CANCELED** (`dpl_EfU5NZmVJeQk8SkPBqn6Hh9Vvf7S`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/…/232). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-232 | Watch-222 | Watch-212 | Watch-202 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,119 ms** | 5,128 | 5,158 | 5,184 | 5,191 |
| Home TTFB / `domInteractive` / `load` | 583 / 1,196 / 4,431 ms | 584 / 1,203 / 4,438 | 598 / 1,222 / 4,443 | 609 / 1,385 / 4,458 | 602 / 1,330 / 4,460 |
| `/try` `[data-testid=device-open]` **cache off** | **4,541 ms** | 4,509 | 4,514 | 4,532 | 4,529 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,275 ms** | 3,231 | 3,263 | 3,235 | 3,287 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,119 ms** is in the 5,119–5,191 cluster; watch-172 **5,449 ms** was Fast 3G jitter on the same live JS.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,732 | 175,432 | 3,593 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 | 3,489 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,131 |
| `vendor-supabase-DzH-GSKa.js` | 55,446 | 55,146 | 2,026 |
| `app-Bp2CW_4c.css` | 24,581 | 24,281 | 1,405 |
| `manifest.webmanifest` | 536 | 236 | 756 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-242-tti.json`

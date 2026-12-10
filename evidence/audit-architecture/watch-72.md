# Watch window 8 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **522 ms** (Fast 3G transfer **536 B / 748 ms**)
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): partial from watch-60; path-filter not landed

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run (same live JS as watch-48/58/63). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-63 | Watch-58 |
| --- | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,163 ms** | 5,147 | 5,134 |
| Home TTFB / `domInteractive` / `load` | 585 / 1,197 / 4,425 ms | 583 / 1,196 / 4,436 | 584 / 1,222 / 4,419 |
| `/try` `[data-testid=device-open]` **cache off** | **4,519 ms** | 4,521 | 4,524 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,291 ms** | 3,212 | 3,265 |
| Record toggle visible | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,821 | 175,521 | 3,576 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,456 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,129 |
| `vendor-supabase-DzH-GSKa.js` | 55,446 | 55,146 | 2,024 |
| `app-Bp2CW_4c.css` | 24,581 | 24,281 | 1,395 |
| `manifest.webmanifest` | 536 | 236 | 748 |

Do **not** close #761. No new issue.

Leftover Vercel `walkthrough` CANCELED on watch-71 `86ff633d` (`dpl_ErxGcB3i9Koj31Foxup47tWQsjuY`).

Raw: `watch-72-tti.json`

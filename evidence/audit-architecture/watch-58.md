# Watch window 6 cycle 14 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function TTFB **254 ms** (Fast 3G transfer **536 B / 764 ms**)
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` still **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): `loading="lazy"` live; **1280 px / 300 KiB** remains

Throttle: Chrome Fast 3G applied (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog: DeviceTry, tiny 1-page PDF, wait for `[data-testid=recording-toggle]`.

Lighthouse simulate was **not** re-run (same SHA as watch-48). Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-48 |
| --- | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,134 ms** | 5,080 ms |
| Home TTFB / `domInteractive` / `load` | 584 / 1,222 / 4,419 ms | 583 / 1,196 / 4,411 |
| `/try` `[data-testid=device-open]` **cache off** | **4,524 ms** | (not measured; cache was on) |
| `/try` same-browser after Home (HTTP cache on) | **1,563 ms** | 1,558 ms |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,265 ms** | 3,158 ms |
| Record toggle visible | yes | yes |

Watch-48’s `/try` 1.5 s was **warm JS** after Home in the same Chrome. Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded |
| --- | ---: | ---: |
| `app-B0Zvs1pa.js` | 175,821 | 175,521 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 |
| `vendor-supabase-DzH-GSKa.js` | 55,376 | 55,076 |
| `app-Bp2CW_4c.css` | 24,581 | 24,281 |

Live gzip (curl): app **176,005**, editor **153,548**, pdfjs **122,802**, supabase **55,584**. Raw: **590,909 / 494,148 / 420,381 / 216,128**.

Do **not** close #761. No new issue. Leftover Vercel `walkthrough` CANCELED on watch-57 `bfe241d8` (`dpl_4skXLz74eCwXh4CxDGENs835odNN`).

Raw: `watch-58-tti.json`

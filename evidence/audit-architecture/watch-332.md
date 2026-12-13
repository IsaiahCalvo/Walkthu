# Watch window 34 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 764 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-325 `176bce59` **CANCELED** (`dpl_vq9C3ohWHGrbLBoQ4rgVKqD3Mrb3`). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-322 | Watch-312 | Watch-302 | Watch-292 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,247 ms** | 5,208 | 5,163 | 5,161 | 5,222 |
| Home TTFB / `domInteractive` / `load` | 588 / 1,322 / 4,466 ms | 584 / 1,317 / 4,475 | 583 / 1,316 / 4,426 | 582 / 1,204 / 4,428 | 610 / 1,236 / 4,488 |
| `/try` `[data-testid=device-open]` **cache off** | **4,515 ms** | 4,583 | 4,529 | 4,537 | 4,553 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,220 ms** | 3,240 | 3,262 | 3,241 | 3,257 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.5 s**, same TipTap + PDF.js preload as Home. Home first-control **5,247 ms** on `app-BgyHRw60.js` is **+39 ms** vs watch-322 (5,208). Fast 3G app transfer **178,484 B** (same as watch-322). `load` **4,466 ms** vs watch-322 **4,475 ms**. Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BgyHRw60.js` | 178,484 | 178,184 | 3,607 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,487 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,820 | 123,520 | 3,152 |
| `vendor-supabase-DzH-GSKa.js` | 55,446 | 55,146 | 2,078 |
| `app-B5LNoOt5.css` | 24,665 | 24,365 | 1,409 |
| `manifest.webmanifest` | 536 | 236 | 764 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-332-tti.json`

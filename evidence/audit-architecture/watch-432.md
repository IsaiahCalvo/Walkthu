# Watch window 44 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`70b23b53`** (#1128 KAL-957). Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`, ignored-build-step). Live Pages still **`app-CvGg6GTN.js`** (**744,866 B / 226,050 B gzip9**; was `app-BxAHGJD4.js` **225,863 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. CSS hash moved to `app-DIVjO9yB.css`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 828 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,685 ms** on `app-CvGg6GTN.js` (**+9 ms** vs watch-422 **5,676 ms**; **+504 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed `qa-evidence` `2a6d2d28` **CANCELED** (`dpl_Fq882k4qMbnfZAdTQkVTYMR14uVt`). Current master leftover `70b23b53` **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-CvGg6GTN.js`) | Watch-422 (`app-BxAHGJD4.js`) | Watch-412 (`app-CezY70Fr.js`) | Watch-382 (`app-BgyHRw60.js`) |
| --- | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,685 ms** | 5,676 | 5,702 | 5,181 |
| Home TTFB / `domInteractive` / `load` | 591 / 1,217 / 4,929 ms | 588 / 1,209 / 4,929 | 586 / 1,216 / 4,941 | 585 / 1,204 / 4,442 |
| `/try` `[data-testid=device-open]` **cache off** | **5,003 ms** | 5,021 | 5,028 | 4,560 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,571 ms** | 3,603 | 3,599 | 3,259 |
| Record toggle visible | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,685 ms** on `app-CvGg6GTN.js` is **+9 ms** vs watch-422 (raw **+282 B**; gzip9 **+187 B**). Fast 3G app transfer **225,485 B**. `load` **4,929 ms**. Still the same packing: editor + pdfjs on first paint. #761 is not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-CvGg6GTN.js` | 225,485 | 225,185 | 4,076 |
| `vendor-editor-BYEsJdUD.js` | 155,689 | 155,389 | 3,718 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,818 | 123,518 | 3,320 |
| `vendor-supabase-eBpIWY2m.js` | 55,378 | 55,078 | 2,231 |
| `app-DIVjO9yB.css` | 34,166 | 33,866 | 1,782 |
| `manifest.webmanifest` | 536 | 236 | 828 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-432-tti.json`

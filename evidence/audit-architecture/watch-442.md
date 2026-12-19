# Watch window 45 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**; was `app-CvGg6GTN.js` **226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. CSS still `app-DIVjO9yB.css`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 846 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,768 ms** on `app-CWmCmblv.js` (**+83 ms** vs watch-432 **5,685 ms**; **+587 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed `qa-evidence` `50ab68c9` **CANCELED** (`dpl_B92yGr7wcMTn49x7bAc3pSBvdjzZ`). Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-CWmCmblv.js`) | Watch-432 (`app-CvGg6GTN.js`) | Watch-422 (`app-BxAHGJD4.js`) | Watch-382 (`app-BgyHRw60.js`) |
| --- | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,768 ms** | 5,685 | 5,676 | 5,181 |
| Home TTFB / `domInteractive` / `load` | 585 / 1,213 / 4,976 ms | 591 / 1,217 / 4,929 | 588 / 1,209 / 4,929 | 585 / 1,204 / 4,442 |
| `/try` `[data-testid=device-open]` **cache off** | **5,021 ms** | 5,003 | 5,021 | 4,560 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,605 ms** | 3,571 | 3,603 | 3,259 |
| Record toggle visible | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,768 ms** on `app-CWmCmblv.js` is **+83 ms** vs watch-432 (same 744,866 B raw; gzip9 **−8 B**). Fast 3G app transfer **225,480 B**. `load` **4,976 ms**. Still the same packing: editor + pdfjs on first paint. #761 is not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-CWmCmblv.js` | 225,480 | 225,180 | 4,072 |
| `vendor-editor-BYEsJdUD.js` | 155,593 | 155,293 | 3,698 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,875 | 123,575 | 3,362 |
| `vendor-supabase-eBpIWY2m.js` | 55,448 | 55,148 | 2,266 |
| `app-DIVjO9yB.css` | 34,166 | 33,866 | 1,849 |
| `manifest.webmanifest` | 536 | 236 | 846 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-442-tti.json`

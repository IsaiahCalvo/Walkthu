# Watch window 43 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` **`545f2f25`** (#1125 KAL-953 Expo Nightly phone workflow). Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_3YL22Qk4qxDQ5yvYKrWT5vePKNtB`). Live Pages now **`app-BxAHGJD4.js`** (**744,584 B / 225,863 B gzip9**; was `app-CezY70Fr.js` **225,873 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. CSS hash moved to `app-D7ZOJxMA.css`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 838 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,676 ms** on `app-BxAHGJD4.js` (**−26 ms** vs watch-412 **5,702 ms**; **+495 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed `nightly` `545f2f25` **CANCELED** (`dpl_8ePj89ixobFkPkaVHVa4r9DyDXMP`). Current master leftover `545f2f25` **CANCELED** production (`dpl_3Q6x3D3L7YkkgDiMKrNg6kd4YmRV`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still editor+pdfjs.

## Puppeteer CDP (real throttle)

| Step | This tick (`app-BxAHGJD4.js`) | Watch-412 (`app-CezY70Fr.js`) | Watch-402 | Watch-382 (`app-BgyHRw60.js`) |
| --- | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,676 ms** | 5,702 | 5,706 | 5,181 |
| Home TTFB / `domInteractive` / `load` | 588 / 1,209 / 4,929 ms | 586 / 1,216 / 4,941 | 585 / 1,363 / 4,931 | 585 / 1,204 / 4,442 |
| `/try` `[data-testid=device-open]` **cache off** | **5,021 ms** | 5,028 | 5,005 | 4,560 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,603 ms** | 3,599 | 3,570 | 3,259 |
| Record toggle visible | yes | yes | yes | yes |

Cold `/try` is **5.0 s**, same TipTap + PDF.js preload as Home. Home first-control **5,676 ms** on `app-BxAHGJD4.js` is **−26 ms** vs watch-412 (same 744,584 B raw; gzip9 **−10 B**). Fast 3G app transfer **225,240 B**. `load` **4,929 ms**. Still the same packing: editor + pdfjs on first paint. #761 is not fixed.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-BxAHGJD4.js` | 225,240 | 224,940 | 4,064 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,688 |
| `vendor-pdfjs-BVtqzwb2.js` | 123,782 | 123,482 | 3,354 |
| `vendor-supabase-eBpIWY2m.js` | 55,448 | 55,148 | 2,249 |
| `app-D7ZOJxMA.css` | 34,100 | 33,800 | 1,840 |
| `manifest.webmanifest` | 536 | 236 | 838 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-422-tti.json`

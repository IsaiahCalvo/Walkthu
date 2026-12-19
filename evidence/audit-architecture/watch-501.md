# Watch window 51 cycle 3 — Storage / media

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`, ignored-build-step). `qa-evidence` Nightly **BLOCKED**. Fast 3G first control last **5,701 ms** on `app-CWmCmblv.js` (watch-492). No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,701 ms** on `app-CWmCmblv.js` (watch-492)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps still `max-age=0`
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live on `origin/master` (`walkthrough-thumbnail.tsx:628`); **1280 px / 300 KiB** remains. Local `audit/architecture` working tree still `loading="eager"` at line 330 — report live from origin/master + Pages.
- [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813): carousel still original / eager (`pin-layer/media-carousel-slides.tsx:34` and `:290`)
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-498 `feced099` **CANCELED** (`dpl_4YkFDfuZ53t2XyNzBmmfQtxgdNML`). Watch-499 `06b4c3cc` / watch-500 `e63e5df9` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open. `vercel.json` still `master: true`.

## Upload vs stored (`origin/master` `e3b9e553`)

| Path | What is stored | Resize | Thumb derivative |
| --- | --- | --- | --- |
| Phone camera | JPEG `quality: 0.82` | **none** | **none** |
| Phone library | JPEG `compress: 0.85`, empty `manipulateAsync` | **none** | **none** |
| Web pin JPEG/PNG | original `File`, cap **100 MB** | **none** | **none** |
| Web pin HEIC | **JPEG 0.82** (`heic-photo.ts`) | none besides decode | **none** |
| PDF floor | original PDF **plus** `first-page.jpg` | max **1280 px / 300 KiB** | page rasters only |

Chrome canvas (this tick):

| Picture | Bytes | Encode ms |
| --- | ---: | ---: |
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 73 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Busy 12 MP ≈ **2.5 MiB** stored into a **56–80 px** carousel slot. Same as watch-491 / watch-481.

## Thumbs / Home bytes

- PDF `first-page.jpg`: still 1280 / 300 KiB (`MAX_PREVIEW_EDGE_PX = 1_280`). Unsigned fake id `/api/floor-assets/…/preview` **404 17 B**, TTFB 1,046 / 433 / 290 ms, median later **433 ms**. `/api/walkthroughs/…/first-page-preview` **404 17 B**, median **191 ms**.
- Node photos: **no** thumb. Carousel original, `loading="eager"` (`media-carousel-slides.tsx`).
- Home cards on `origin/master`: `loading="lazy"` (`walkthrough-thumbnail.tsx:628`). First paint ~10 visible × 300 KiB = **~3,000 KiB**. Ten 176×124 JPEGs would be **~60 KiB**.
- Signed-out live Home (this tick): **0** walk-card images. Favicons only **9,233 B**. Empty list is expected without sign-in.

Do **not** close #813 or #853. No new issue.

Raw: `watch-501-media.json`

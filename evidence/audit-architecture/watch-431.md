# Watch window 44 cycle 3 — Storage / media

`origin/master` still **`70b23b53`** (#1128 KAL-957). Live Pages still `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). Home still modulepreloads editor + pdfjs. Nightly latest listed READY still `b4ce9f30`; current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`, ignored-build-step). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live on `origin/master` (`walkthrough-thumbnail.tsx:628`); **1280 px / 300 KiB** remains. Local `audit/architecture` working tree still `loading="eager"` at line 330 — report live from origin/master + Pages.
- [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813): carousel still original / eager (`media-carousel-slides.tsx`)
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-430 `7b36932c` **CANCELED** (`dpl_JBvxAXH8unqLCFLZmz1nFxBWpzc1`). Current master leftover `70b23b53` **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. #763 stays open. `vercel.json` still `master: true`.

## Upload vs stored (`origin/master` `70b23b53`)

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
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 74 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Busy 12 MP ≈ **2.5 MiB** stored into a **56–80 px** carousel slot. Same as watch-421 / watch-411.

## Thumbs / Home bytes

- PDF `first-page.jpg`: still 1280 / 300 KiB (`MAX_PREVIEW_EDGE_PX = 1_280`). Unsigned fake id `/api/floor-assets/…/preview` **404 17 B**, TTFB 207 / 143 / 121 ms, median **143 ms**. `/api/walkthroughs/…/first-page-preview` **404 17 B**, median **87 ms**.
- Node photos: **no** thumb. Carousel original, `loading="eager"` (`media-carousel-slides.tsx`).
- Home cards on `origin/master`: `loading="lazy"` (`walkthrough-thumbnail.tsx:628`). First paint ~10 visible × 300 KiB = **~3,000 KiB**. Ten 176×124 JPEGs would be **~60 KiB**.
- Signed-out live Home (this tick): **0** walk-card images. Favicons only **9,233 B**. Empty list is expected without sign-in.

Do **not** close #813 or #853. No new issue.

Raw: `watch-431-media.json`

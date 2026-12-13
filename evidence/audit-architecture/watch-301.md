# Watch window 31 cycle 3 — Storage / media

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads editor + pdfjs. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **270 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,222 ms** on `app-BgyHRw60.js` (watch-292)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live on `origin/master` (`walkthrough-thumbnail.tsx:595`); **1280 px / 300 KiB** remains
- [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813): carousel still original / eager (`media-carousel-slides.tsx`)
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed this tick `b2e45437` **CANCELED** (`dpl_9Ct2TGzJMmUNYFf9Hof5GHuS8DTn`). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Upload vs stored (`origin/master`)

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
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 70 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Busy 12 MP ≈ **2.5 MiB** stored into a **56–80 px** carousel slot. Same as watch-291 / watch-281.

## Thumbs / Home bytes

- PDF `first-page.jpg`: still 1280 / 300 KiB. Unsigned fake id `/api/floor-assets/…/preview` **404 17 B**, TTFB 1,127 / 402 / 170 ms, median **402 ms**. `/api/walkthroughs/…/first-page-preview` **404 17 B**, 204 / 128 / 136 ms, median **136 ms**.
- Node photos: **no** thumb. Carousel original, `loading="eager"` (`media-carousel-slides.tsx`).
- Home cards on `origin/master`: `loading="lazy"` (`walkthrough-thumbnail.tsx:595`). First paint ~10 visible × 300 KiB = **~3,000 KiB**. Ten 176×124 JPEGs would be **~60 KiB**.
- Signed-out live Home (this tick): **0** walk-card images. Favicons only **9,233 B** (strict `image/*`; vendor-supabase JS was also captured by the URL filter). Empty list is expected without sign-in.

Do **not** close #813 or #853. No new issue.

Raw: `watch-301-media.json`

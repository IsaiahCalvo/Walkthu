# Watch window 27 cycle 3 — Storage / media

`origin/master` **moved** `7a03a54a` → **`9aef86ac`** (#1042 sign-in with a server-made link token hash). Live Pages still `app-DR9LaSYY.js`. Home still modulepreloads editor + pdfjs. Nightly latest listed READY is still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1042 is auth-link hashing, not a media/thumb fix:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **274 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,175 ms** on `app-B0Zvs1pa.js` (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live on `origin/master`; **1280 px / 300 KiB** remains
- [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813): carousel still original / eager
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-260 `2a8ecd5d` **CANCELED** (`dpl_BVaijE9kUE5DrFZ2FACRcDaj1hmh`). Last READY `956bcf95`. #763 stays open.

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
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 72 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Busy 12 MP ≈ **2.5 MiB** stored into a **56–80 px** carousel slot. Same as watch-251.

## Thumbs / Home bytes

- PDF `first-page.jpg`: still 1280 / 300 KiB. Unsigned fake id `/api/floor-assets/…/preview` **404 17 B**, TTFB 648 / 660 / 965 ms, median **660 ms**. `/api/walkthroughs/…/first-page-preview` **404 17 B**, 187 / 462 / 190 ms, median **190 ms**.
- Node photos: **no** thumb. Carousel original, `loading="eager"` (`media-carousel-slides.tsx`).
- Home cards on `origin/master`: `loading="lazy"` (`walkthrough-thumbnail.tsx`). First paint ~10 visible × 300 KiB = **~3,000 KiB**. Ten 176×124 JPEGs would be **~60 KiB**.
- Signed-out live Home (this tick): **0** walk-card images. Favicons only **9,233 B** (strict `image/*`; one extra JS was also captured by the URL filter). Empty list is expected without sign-in.

Do **not** close #813 or #853. No new issue.

Raw: `watch-261-media.json`

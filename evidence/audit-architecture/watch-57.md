# Watch window 6 cycle 13 — Storage / media

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function TTFB **432 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` still **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): `loading="lazy"` still on `origin/master` Home img; **1280 px / 300 KiB** remains

## Upload vs stored (`origin/master`)

| Path | What is stored | Resize | Thumb derivative |
| --- | --- | --- | --- |
| Phone camera | JPEG `quality: 0.82` | **none** | **none** |
| Phone library | JPEG `compress: 0.85`, empty `manipulateAsync` | **none** | **none** |
| Web pin JPEG/PNG | original `File`, cap **100 MB** | **none** | **none** |
| Web pin HEIC | **JPEG 0.82** (`heic-photo.ts`) | none besides decode | **none** |
| PDF floor | original PDF **plus** `first-page.jpg` | max **1280 px / 300 KiB** | page rasters only |

Chrome canvas (this tick, same as watch-47 for sine):

| Picture | Bytes | Encode ms |
| --- | ---: | ---: |
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 77 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Busy 12 MP ≈ **2.5 MiB** stored into a **56–80 px** carousel slot.

## Thumbs / Home bytes

- PDF `first-page.jpg`: still 1280 / 300 KiB. Unsigned fake id `/api/floor-assets/…/preview` **404 17 B**, TTFB **435 ms** (Function). Same for `/api/walkthroughs/…/first-page-preview` **404 17 B / 337 ms**.
- Node photos: **no** thumb. Carousel original, `loading="eager"` (#813).
- Home cards on `origin/master`: `loading="lazy"` (#853 part). First paint ~10 visible × 300 KiB = **~3,000 KiB**. Ten 176×124 JPEGs would be **~60 KiB**.

Do **not** close #813 or #853. No new issue.

Raw: `watch-57-media.json`. Leftover Vercel `walkthrough` CANCELED on tester `aa901fc0` (`dpl_55Hs5wcBgs1WKegkuymzJSGVA3RM`).

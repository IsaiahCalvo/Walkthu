# Watch window 6 cycle 3 — Storage / media

`origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. No live sign-in.

## Upload vs stored

| Path | What is stored | Resize | Thumb derivative |
| --- | --- | --- | --- |
| Phone camera | JPEG `quality: 0.82` | **none** | **none** |
| Phone library | JPEG `compress: 0.85`, empty `manipulateAsync` | **none** | **none** |
| Web pin JPEG/PNG | original `File`, cap **100 MB** | **none** | **none** |
| Web pin HEIC (#991) | **JPEG 0.82** of decoded pixels (`heic-photo.ts`) | none besides decode | **none** |
| PDF floor | original PDF **plus** `first-page.jpg` | max **1280 px / 300 KiB** | page rasters only |
| PNG/JPG floor | original, cap **100 MB** | **none** | **none** |

Chrome canvas (this tick):

| Picture | Bytes | Encode ms |
| --- | ---: | ---: |
| 12 MP JPEG 0.82, flat fill | 72,202 | 75 |
| 12 MP JPEG 0.82, sine (busy) | **2,573,395** | 69 |
| 160×120 JPEG 0.82, sine | **5,434** | 0 |
| 176×124 (2× list) sine | **5,994** | 0 |
| 1280×720 0.82 sine (PDF preview, under cap) | **203,316** | 6 |

Lab flats understate a real camera. Busy 12 MP ≈ **2.5 MiB** stored. HEIC upload is replaced by that JPEG, so stored can be **larger** than the HEIC.

## Thumbs

- PDF `first-page.jpg`: still 1280→256 / 0.82→0.34, cap 300 KiB. Home `/api/floor-assets/:id/preview` `private, max-age=604800, immutable`. Unsigned fake id: **404 17 B**.
- Node photos: **no** thumb. Carousel original, `loading="eager"`, 56–80 px (#813).
- Live Home card on this device: 720 px max side. First visit still hits the server picture.

## Bytes per Home load

List cell **88×62** (72 px on phone). `loading="lazy"` is live. Default page **50**.

| | Bytes |
| --- | ---: |
| First paint, ~10 visible PDF cards at 300 KiB cap | **~3,000 KiB** |
| All 50 eager (old) | **15,000 KiB** |
| Same 10 cards at 176×124 (~6 KiB) | **~60 KiB** |
| Full 50 at ~12 KiB | **600 KiB** |

Scroll still fetches the remaining 1280 px previews. Raster floors with no preview row still load the **original**. Node photos are **not** on Home.

#813 and #853 stay open. No new issue.

Raw: `watch-47-media.json`.

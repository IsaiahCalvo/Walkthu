# Watch window 2, cycle 3 — Storage / media

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). No #759–#839 close.

No live sign-in. Sizes from source constants and tests. Photos are not loaded on Home.

## Upload vs stored

| Path | What is stored | Resize | Thumb derivative |
| --- | --- | --- | --- |
| Phone camera | JPEG `quality: 0.82` (`CameraCapture.tsx`) | **none** | **none** |
| Phone library | JPEG `compress: 0.85`, `manipulateAsync(uri, [])` | **none** (empty ops) | **none** |
| Web pin photo | original `File`, cap **100 MB** (`pin-media.ts`) | **none** | **none** |
| PDF floor plan | original PDF **plus** `first-page.jpg` (and later `page-n.jpg`) | preview max **1280 px / 300 KiB** | yes, for page rasters only |
| PNG/JPG floor plan | original bytes, cap **100 MB** | **none** | **none** |

Stored photo size ≈ uploaded size. Camera 12 MP at 0.82 is typically **1–4 MiB** on a real phone (lab canvases understate this; #813).

## Thumbnail generation

- PDF page-1: `createPdfFirstPagePreview` / `encodePdfPreviewCanvas`. Qualities 0.82→0.34, edges 1280→256. Cap **300 KiB**. Stored as `floor_assets` raster `first-page.jpg`. Home uses `/api/floor-assets/:id/preview` (`private, max-age=604800, immutable`).
- PDF pages 2…100: same encoder, background (`pdf-page-rasters.ts`). Not used on Home.
- Node photos: **no** thumb row. Carousel `<img src={signedUrl}>` is the original (#813).
- Live Home card: local data URL, longest side **720 px** (`LIVE_THUMBNAIL_MAX_SIDE_PX`). This device only; first visit still hits the server picture.

## Bytes per Home load (the new finding)

List cell is **88×62 CSS px** (`LIST_COLUMNS` + `h-[62px]`). Grid card is `aspect-[4/3]` full width. `ImageThumbnail` is `loading="eager"` and `fetchPriority="high"` for every card. Default page **50**.

| Card type | `src` | Display | Bytes this visit (cap / typical) |
| --- | --- | --- | --- |
| PDF with `first-page.jpg` | `/preview` Function | 88×62 list | **≤ 300 KiB** each (1280 px JPEG) |
| PNG/JPG floor (no preview row) | signed **original** | 88×62 list | **unbounded** (up to 100 MB) |
| PDF with no raster child | signed **PDF file** then client PDF.js on hover | 88×62 | PDF bytes + worker |
| After this device opened the walk | live data URL | 88×62 | **0** network |

First Home, 50 PDF walks at the 300 KiB cap: **15,000 KiB**. A 176×124 (2×) JPEG at ~12 KiB would be **600 KiB**. Saving **~14,400 KiB** on that first list.

Repeat Home inside 7 days reuses the preview cache (PDF path only). Raster originals use 15-minute signed URLs, so they **cannot** keep that 7-day cache.

Home does **not** load Node photos. Photo counts on the card are numbers only.

## Verdict

#813 stays open (Node carousel originals). New: [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) — Home list still pulls 1280 px / 300 KiB (or the original floor file) into an 88 px cell, all eager.

Raw: `watch-13-home-bytes.json`

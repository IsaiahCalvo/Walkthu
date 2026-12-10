# Watch window 6 cycle 8 — #868 / #891 / #762, plus on-device base.en issue text

`origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

60-min heap still running at write (idle **932 s**): heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, network **51**. Same plateau as t8. Harvest ~04:28 UTC.

No existing GitHub issue covers **on-device Whisper base.en as the default**, with cloud opt-in. Closest sisters: [#843](https://github.com/IsaiahCalvo/Walkthu/issues/843) (default Auto to **server** `whisper.cpp` for the $50 pocket) and [#857](https://github.com/IsaiahCalvo/Walkthu/issues/857) (walk hints never reach local whisper). Settings still say **Device-local pack / Not shipped**. Draft text is in `audit-notes/architecture.md` for Isaiah to file. Did **not** open it.

## #868 asset-urls ~15 / hour

Source unchanged on `29e3048e`:

- PDF signed TTL **5 min** (`SIGNED_PDF_URL_TTL_SECONDS`)
- PDF refresh skew **60 s** → first POST ~T+4 min, then **~15 / hour**
- Photos TTL **15 min**, skew **10 min**
- Client timer clamp **30–60 s**; `MAX_ASSET_URL_REFRESH_PATHS` still **100** (#814)

Live unsigned `POST /api/walkthroughs/{uuid}/asset-urls` is **307** `/auth`:

| | HTTP | TTFB |
| --- | ---: | ---: |
| n=11 median | 307 | **66 ms** (50–490) |
| static `/` | 200 | **39 ms** |

Do **not** close.

## #891 three zip libraries

Still all three in `apps/web/package.json`. Live hashed chunks:

| Library | Live file | Bytes |
| --- | --- | ---: |
| JSZip | `jszip.min-Co3Xwuww.js` | **96,024** (1y immutable) |
| fflate (Visio) | `visio-import-B8su044F.js` | **10,754** (was `CJTpkKeH` 19,929; hash moved) |
| fflate unzip helper | `safe-unzip-C41HBa3P.js` | **9,133** |
| exceljs | `vendor-exceljs-B2R8OFJM.js` | **929,905** (lazy) |

JSZip is still the 96 KiB to drop. Do **not** close.

## #762 storage proxy

Unsigned miss `GET /storage/v1/object/sign/walkthrough-assets/does-not-exist`: **404** **22 B**, first **262 ms**, warm median **50 ms** (37–53). Unsigned `/api/…/first-page-preview` **404** **17 B**, first **502 ms**, later 90–569 ms. Static `/` **39 ms**. Every object still through the isolate. Do **not** close.

## Whisper size (from watch-51, for the draft issue)

Same JFK 11 s + 21.82 s field TTS. Quantized WASM. Phone 4×-CPU column is **estimated** from watch-50’s measured tiny.en JFK ratio **17.5 / 4.35 = 4.02×**.

Raw: `watch-52-followons.json`.

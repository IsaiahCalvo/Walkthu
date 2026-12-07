# Watch window 4, cycle 2 — PDF / photo signed-URL refresh (#814)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA (git deploys disabled). Latest READY still `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED** on watch-31 `bf80d794` (`dpl_4xyvc1MJsWjM3fjLeRHZGU9rxYss`). Nothing in #759–#866 to close.

## Cadence (code)

| Kind | TTL | Refresh skew | First POST | Repeat |
| --- | ---: | ---: | ---: | --- |
| Floor PDF | **5 min** (`SIGNED_PDF_URL_TTL_SECONDS`) | **60 s** | T+**4 min** | **~15 / hour** |
| Photos / icons | **15 min** | **10 min** | T+**5 min** | **~12 / hour** |

Timer is clamped to **30–60 s** whenever any signed URL exists (`MIN/MAX_ASSET_URL_REFRESH_TIMER_MS`). Tab wake bumps `assetUrlRefreshTick` and re-runs collect immediately. Cooldown is 30 s per path-set key.

Each POST hits Pages Function `/api/walkthroughs/{id}/asset-urls`: `requireUser()`, then **3** Supabase queries (`floor_assets`, `media_assets`, `node_types`) plus `createSignedUrl` per path. Cap is still **100** paths (`MAX_ASSET_URL_REFRESH_PATHS`) — 101 expiring paths **400** the whole batch (#814).

Live unsigned dummy POST on `walkthru-ey6.pages.dev`:

| Path | HTTP | First | Warm median |
| --- | ---: | ---: | ---: |
| `/` static | 200 | 159 ms | **50 ms** |
| `POST …/asset-urls` | **307** `/auth` | 264 ms | **106 ms** (67–299) |

## Viewer

`PdfRenderer` `key` is `storagePath`, so React does not remount on URL refresh. `sessionFile` is sticky until the current URL errors. Uncached PDFs stream the original link; at T+5 min that link dies, the error path swaps in the refreshed URL, and `usePdfDeviceSource` reloads. Device-cached PDFs keep bytes and do not need the new link — the POST still fires.

Cheapest: raise PDF TTL to 15 min (same as photos) or skip refresh while `document.visibilityState !== "visible"` and while the device cache already holds the bytes. Pair with #814 (chunk >100 paths) and #762 (refreshed URLs still go through storage-sign).

Raw: `watch-32-asset-urls.json`.

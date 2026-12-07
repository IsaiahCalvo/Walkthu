# Watch cycle 8 — production Cloudflare Pages cache headers

`origin/master` still `e2712a0f` (phone layout, web bundle unchanged). Nightly still has **no** deployment for that SHA (~2.2 h). Latest READY is still `qa-evidence`. #811 unchanged (04:41).

No commit in #759–#821. Probe: public GET/HEAD of https://walkthru-ey6.pages.dev (no sign-in). `walkthru.tools` returns Cloudflare **403** `cf-mitigated: challenge` from this VM even with a Chrome UA; not filed (datacenter Bot Fight, not a measured product saving).

## Live HTML (pages.dev)

`index.html` **2,650 B**. Has #731 favicon links. Still modulepreloads `vendor-editor-BYEsJdUD.js` and `vendor-pdfjs-Be45Eedx.js` (#761). Still Google Fonts (#775). App chunk `/assets/app-BQeNwd4v.js` **508,951 B**.

Saved copy: `watch-8-pages.html`

## Cache (pages.dev)

| Path | Status | Content-Type | Cache-Control | Bytes |
| --- | --- | --- | --- | --- |
| `/` HTML | 200 | text/html | `public, max-age=0, must-revalidate` | 2,650 |
| `/assets/app-BQeNwd4v.js` (live hash) | 200 | application/javascript | `public, max-age=31536000, immutable` | 508,951 |
| `/assets/app-BkKO91N0.js` (stale hash from local `40c870b8` dist) | 200 | **text/html** | **`public, max-age=31536000, immutable`** | 2,650 (`<!doctype html>`) |
| `/assets/definitely-missing-xyz.js` | 200 | **text/html** | **same immutable** | 2,650 |
| `/not-a-page` | 200 | text/html | `public, max-age=0, must-revalidate` | 2,650 |
| `/pdf.worker.min.mjs` | 200 | application/javascript | `public, max-age=0, must-revalidate` | 1,046,214 |
| `/embedpdf/pdfium.wasm` | 200 | application/wasm | `public, max-age=0, must-revalidate` | 4,626,775 |
| `/manifest.webmanifest` | 200 | application/manifest+json | **none** | 382 |

Missing paths under `/assets/*` are the SPA index, then stamped with the hashed-asset immutable header. Other missing paths keep `max-age=0`. New issue.

`_headers` only sets immutable on `/assets/*`. `_routes.json` does not include `/assets/*`, so the catch-all Function never sees these 404s. Cloudflare Pages serves `index.html` instead of 404.

Also still on the deploy: Next starter SVGs (`next.svg` 1,375 B, `globe.svg` 1,035 B, …). Already #774. Not re-filed.

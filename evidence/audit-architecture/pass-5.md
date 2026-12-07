# Pass 5 — cache, Functions, storage egress, realtime, fix-PR tracking

Date: 2026-12-07 (UTC). Issues: #812 worker cache, #813 full-size thumbs, #814 100-path refresh. Comments on #759, #762, #764, #769.
Local wrangler: `npx wrangler pages dev dist` on http://127.0.0.1:8788 (wrangler 4.107.0).
`dist/` is the pass-1 Vite production build (`40c870b8`). `origin/master` HEAD is `ea1562ff` (favicon + KAL-904 only after `bf66a7a`).
No live sign-in. API routes 500 locally for missing `NEXT_PUBLIC_SUPABASE_URL`; cache headers below for those routes are from source, not the 500 HTML.

## 1. Cache headers (local wrangler)

`public/_headers` sets `Cache-Control: public, max-age=31536000, immutable` only on `/assets/*`.
The catch-all Pages Function (`functions/[[path]].ts`) still adds security headers. Production `_routes.json` sends only `/api/*`, `/auth/callback`, `/manifest.webmanifest`, and `/storage/v1/object/sign/walkthrough-assets/*` to Functions. Local wrangler logged every GET (including `/assets/*`); production static files skip the Worker.

| Path | Status (local) | Cache-Control | Function in prod? |
| --- | ---: | --- | --- |
| `/`, `/try`, `/auth` (SPA HTML) | 200 | `public, max-age=0, must-revalidate` | no |
| `/assets/*.js`, `/assets/*.css` (hashed) | 200 | `public, max-age=31536000, immutable` | no |
| `/pdf.worker.min.mjs` (1,046,214 B) | 200 | **`public, max-age=0, must-revalidate`** | no |
| `/embedpdf/pdfium.wasm` (4,626,775 B) | 200 | **`public, max-age=0, must-revalidate`** | no |
| `/icon-192.png` | 200 | `public, max-age=0, must-revalidate` | no |
| `/manifest.webmanifest` | 200 | **none** | **yes** |
| `/storage/v1/object/sign/walkthrough-assets/demo.jpg?token=audit` | 503 (no env) | none | **yes** |
| `/api/walkthroughs/:id/details` | 500 (no env) | source: `private, no-store` | **yes** |
| `/api/floor-assets/:id/preview` | 500 | source: `private, max-age=604800, immutable` | **yes** |
| `/api/walkthroughs/:id/first-page-preview` | 500 | source: `private, max-age=30` | **yes** |
| `/api/floor-assets/:id/file` (PDF) | 500 | source: `private, max-age=300` | **yes** |
| `/auth/callback` | 307 | none | **yes** |

Hashed app JS is cached a year. The PDF.js worker (1.0 MiB) and unused `pdfium.wasm` (4.5 MiB) are not hashed under `/assets`, so every walk that starts PDF.js revalidates **1.0 MiB**, and every deploy still serves the dead wasm with no long cache.

## 2. Functions per page view (production `_routes.json`)

### Home (signed-in)

| Call | Count | Notes |
| --- | ---: | --- |
| `/manifest.webmanifest` | 1 | no cache; every visit |
| `/api/walkthroughs/home` | 1 | list |
| `/api/floor-assets/:id/preview` | 0–N | one per card that has a `first-page.jpg` raster; 7-day private cache after first hit |
| Google Fonts | 3 | not Cloudflare |

Typical first Home: **2 + N previews** Functions. Repeat Home in 7 days: **2**.

### Open one walk (30–60 min)

| Call | Count | Notes |
| --- | ---: | --- |
| details `level=initial` | 1 | hover prefetch may already have paid this |
| details `level=full` | 1 | 4 s later |
| PDF via storage proxy | 0 if R2 URL, else ~ceil(pdfBytes / 512 KiB) range GETs | `rangeChunkSize = 512 KiB` |
| Node photo `<img>` | 1 per visible photo | 56×56 or 80×80 CSS, **full original bytes** |
| `POST .../asset-urls` | ~12 / hour | media TTL 15 min, refresh **10 min before expiry** → ~every 5 min; **max 100 paths/request** |
| transcription poll | 900 / hour **while a job is active** | 4 s |
| Excel live check | 60 / hour if OneDrive flag on | 60 s |
| Save-back timer | local 15 s tick; Function only when it actually saves | |

Idle open walk, no transcription, no OneDrive, R2 hits for PDF: **~14 Functions/hour** (2 details + 12 URL refreshes).
Same walk, Storage-proxy PDF 15 MiB: **+30 range Functions** on open.
Same walk, 8 photos on the open Node: **+8** on open, and **+8 again each ~5 min** if the new signed URL changes `src` (browser treats it as a new resource).

## 3. Requests and $ / month (10 vs 100 daily users)

Assumptions: 30 days; each user 2 Home visits and 1 walk open (30 min, 8 photos, 15 MiB PDF); 20% of walk-hours have an active transcription job; OneDrive flag off; Cloudflare Pages **free 100k Functions/day**; paid Workers **$0.30 / million** after the $5 plan’s 10 M included. Storage egress **$0.09 / GB** when the object is served from Supabase; **$0** when `mediaR2Link` wins (R2 has no egress).

| | 10 DAU | 100 DAU |
| --- | ---: | ---: |
| Home Functions / month (2/visit × 2 visits × users × 30) | 1,200 | 12,000 |
| Walk details (2 × users × 30) | 600 | 6,000 |
| Manifest (2 visits × users × 30) | 600 | 6,000 |
| PDF ranges if **no R2** (30 × users × 30) | 9,000 | 90,000 |
| Photo GETs (8 × users × 30) + 5 min churn × 6 in 30 min | 16,800 | 168,000 |
| Asset-url POST (6 × users × 30) | 1,800 | 18,000 |
| Transcription poll (0.2 × 900/h × 0.5 h × users × 30) | 27,000 | 270,000 |
| **Functions / month (R2 PDF + photos still proxied)** | **~48k** | **~480k** |
| **Functions / month (no R2, PDF proxied)** | **~57k** | **~570k** |
| Free-plan 100k/day headroom | fine | fine as daily (~19k/day at 100 DAU) |
| Paid $ at $0.30/M (after 10 M included) | **$0** | **$0** |
| Photo egress if 1.5 MiB originals, 8 photos, 7 loads (churn), no R2 | 10×30×8×7×1.5 MiB ≈ **25 GB** → **~$2.3/mo** | **~$23/mo** |
| Same photos as 20 KiB thumbs, 1 load | **~0.05 GB** → **~$0** | **~$0.50** |

Functions are not the money. **Photo originals + signed-URL churn** are. Free Functions quota is not the 10/100-user constraint; a transcription-heavy day at 100 DAU (270k polls/month is ~9k/day) still fits 100k/day. A 1,000-user day with jobs running would not.

## 4. Storage egress: served vs displayed

| Surface | Displayed | Bytes served | Thumb? |
| --- | --- | --- | --- |
| Home card with `first-page.jpg` | ~card width, 4:3 | JPEG ≤ **300 KiB**, max edge 1,280 | yes (`/preview`, 7-day private cache) |
| Home card without raster | card | **full PDF or image** signed URL, then client pdf.js | no |
| Node carousel | **56×56 or 80×80** `object-cover` | **full original**, `loading="eager"` | **no** |
| Lightbox / click | full viewport | same original again if not cached | no |
| Mobile capture | — | JPEG `compress: 0.85` (no max edge) | no |
| Camera web | — | `quality: 0.82`, 12 MP encode ~70 ms (pass 4) | no |

Pass 4 12 MP synthetic JPEG was 101 KiB (flat canvas). A real phone photo at 0.85 is typically **1–4 MiB**. Displayed area 80×80 @2x = 160×160 ≈ 2% of a 12 MP frame.

Signed-URL churn (#762): media TTL **15 min**, client refreshes **10 min before expiry** (`SIGNED_URL_REFRESH_SKEW_MS`). Open walk ⇒ new token every **~5 min**. Comment in `walkthrough-thumbnail.tsx`: they avoid `next/image` because a cached signed URL goes stale — so the browser also cannot reuse the original across refreshes.

Cap: `MAX_ASSET_URL_REFRESH_PATHS = 100`. The client POSTs the whole expiring list in one shot. A walk with 3,600 photos gets **400** and those URLs go stale.

R2: `createR2ReadResolver` can replace the signed URL with an R2 link (no Supabase egress, and not rewritten to the Pages proxy). If R2 misses, the same-origin proxy is a Function **and** Storage egress.

## 5. Realtime and polling (every open walk)

| Thing | Kind | Interval | Reads / hour | Bill |
| --- | --- | ---: | ---: | --- |
| `annotation_comments` `postgres_changes` | 1 Realtime channel | events + WS heartbeat | ~60–120 heartbeats; REST 0 unless comments | Supabase Realtime, not Pages |
| details initial + full | fetch | once + 4 s | 2 / open | Function |
| transcription job | `setInterval` | **4,000 ms** while `isActive` | **900** | Function |
| asset URL refresh | timeout | ~5 min (media), ~4 min (PDF) | **12** POSTs | Function |
| Excel node sheet (OneDrive flag) | tick 5 s, check 60 s | **60** | Function (tag only unless changed) |
| Save-back to OneDrive | tick 15 s | 0 unless dirty | Function on save |
| Home “updated ago” | 60 s | 0 | local |
| Saved indicator | 30 s | 0 | local |
| Recording meter | 250 ms | 0 | local |

Idle walk: **~14 Function reads/hour** + 1 Realtime socket.
Transcribing walk: **~914 Function reads/hour**.

## 6. Claude fix PRs after `bf66a7a` (master / Nightly)

`bf66a7a` is an ancestor of `origin/master`. Commits on master after it:

- `40c870b8` KAL-904 long text PDF (#728)
- `ea1562ff` favicon assets (#731)

Open PRs: #732 phone layout, #686 plan upload, #681 privacy. None mention `[Audit-Arch]` #759–#804.

**No audit-arch fix has landed.** Nothing to re-measure; nothing to reopen. Nightly is this same `master` line.

## Limits

- Local wrangler had no Supabase env, so API cache headers are from `http-cache.ts`, not live 200s.
- Hosted `max_rows` and live R2 hit-rate were not read.
- Dollar figures use public list prices, not Isaiah’s invoices.

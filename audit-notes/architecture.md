# Architecture audit notes

Auditor pass on Walkthru (`IsaiahCalvo/Walkthu`). Notes only. No product-code PR.

- Branch: `audit/architecture`
- Evidence: `qa-evidence` / `evidence/audit-architecture/`
- Measured commit: `70b23b53` (`origin/master`, #1128 KAL-957 sign-in stall). Live Pages `app-CvGg6GTN.js` (744,866 B / 226,050 B gzip9). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED (ignored-build-step). `qa-evidence` Nightly is BLOCKED.
- Date: 2026-12-11

## Claude: work this list, in this order

One row per job. Savings are measured (passes 1–7), not guesses. **S** = one file or config, **M** = a few files, **L** = design + rollout. Do **1 → 15**. Skip anything already merged; re-measure before closing.

| Do | Issue | Saving (KiB / ms / $ / min) | Effort |
| ---: | --- | --- | --- |
| 1 | [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764) Drop unused `pdfium.wasm` from the deploy | **4,518 KiB raw / 2,079 KiB gzip** off every deploy and every walk that would revalidate it (`max-age=0`) | S |
| 2 | [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) Stop packing TipTap + PDF.js into Home (`manualChunks`) | Live Home still modulepreloads editor **483 KiB raw / 150 KiB gzip** + pdfjs **411 / 120**. `app-CWmCmblv.js` **727 / 221** (744,866 B / 226,042 B gzip9; was `app-CvGg6GTN.js` 744,866 / 226,050). Unused JS still editor+pdfjs on Home. Fast 3G first control **5,698 ms** on `app-CWmCmblv.js` (watch-512; **−7 ms** vs watch-502 **5,705**; **+517 ms** vs watch-382 **5,181** on `app-BgyHRw60.js`; watch-502 5,705; watch-492 5,701; watch-482 5,688; watch-472 5,692; watch-462 5,738; watch-452 5,793; watch-442 5,768; watch-432 5,685; watch-422 5,676; watch-412 5,702; watch-402 5,706; watch-392 5,702; watch-372 5,288; watch-362 5,160; watch-352 5,189; watch-342 5,243; watch-332 5,247; watch-322 5,208; watch-312 5,163; watch-302 5,161; watch-292 5,222; watch-282 5,190; watch-272 5,266 on `app-tod6Q-1O.js`; watch-262 5,176 on `app-DR9LaSYY.js`; watch-252 5,175; watch-242 5,119; watch-232 5,128; watch-222 5,158; watch-212 5,184; watch-202 5,191; watch-192 5,150; watch-182 5,139; watch-172 5,449 jitter). Cold `/try` **5,025 ms**. Record toggle **3,587 ms**. Fast 3G app transfer **225,405 B** (watch-502 225,480). Lighthouse TTI **1.56 s** is the `boot-frame`, not app-ready | M |
| 3 | [#760](https://github.com/IsaiahCalvo/Walkthu/issues/760) Restore a Vite Home gzip budget in `verify` | **0 KiB** now; stops #761 coming back. Gate at **220 KiB gzip** Home preloads | S |
| 4 | [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759) [#866](https://github.com/IsaiahCalvo/Walkthu/issues/866) Ship `manifest.webmanifest` as a static file; inline signed-out bootstrap | **2 Functions / visit** (manifest **473 B**, no Cache-Control, TTFB **413 ms**; bootstrap **201 B** warm **72–74 ms**). Auth-state **53 B** warm **54–59 ms**. Static `/` **50–76 ms**. After 20 min idle, other Function 404s **329–562 ms** | S |
| 5 | [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) Serve ~160 px thumbs in the Node carousel, not originals | Carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573 KiB** → 160×120 **5 KiB**. HEIC (#991) is re-encoded JPEG before upload. Pro **250 GB** include covers 10–100 DAU of originals so **$0** there; over include **$0.09/GB**. R2 reads **$0** | M |
| 6 | [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) Raise/remove silent `max_rows`; page-scope details | **~2,042 KiB / 807 KiB gzip** off details JSON; **2,600 photos + 200 Nodes** no longer dropped. Remeasured watch-509: unbounded nodes **0.66 ms / 1,200**, media **2.29 ms / 3,600**, `limit 1000` **0.97 ms / 1,000**. One page is **0.041 ms / 24** (`nodes_walkthrough_page_idx` exists). Nightly suite-fields is a second unbounded nodes select **0.67 ms** | M |
| 7 | [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804) Tree-shake `lucide-react-native` (30 icons after #732, not 2,359) | Barrel **279 KiB** ESM + **1,460 KiB** icon modules vs **15.5 KiB** for the 30 used. Metro has no lucide alias. **6** Geist TTFs **566 KiB**; `700Bold` (**91 KiB**) is used on Home titles — keep it | S |
| 8 | [#819](https://github.com/IsaiahCalvo/Walkthu/issues/819) Retry deleted-media purge in the 03:00 cron (raise the 50 cap) | Stops bulk photo delete holding **~5.4 GiB for 72 days**. 1-day undo grace stays. Everyday grace is cheap (~120 MiB at 10 DAU) | S |
| 9 | [#814](https://github.com/IsaiahCalvo/Walkthu/issues/814) Chunk asset-URL refresh; drop the 100-path cap | Large walks keep working. 3,600 photos currently **400** after T+5 min. **0 KiB**; correctness | S |
| 10 | [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818) [#772](https://github.com/IsaiahCalvo/Walkthu/issues/772) Path-filter verify; drop advisor on PRs | #1020 landed advisor-off-PRs + verify concurrency. Runners are live: verify on `d16d60b2` **success 524 s**. Path-filter and mobile split **not** landed. Do not close. Remaining: skip `qa-evidence`; web-only skip **53 mobile tests** | S |
| 11 | [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820) Split the Pages Function so Stripe/pdf-lib are not in the manifest isolate | **~5,000 KiB raw / ~700–1,000 KiB gzip** off the isolate. After **20 min idle**: no multi-second cold start; first Function hits **329–562 ms** (storage-sign miss **562 ms**). Warm bootstrap **72 ms** ≈ static **50 ms**. Local **35 ms → ~2 ms** | M |
| 12 | [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) Mount pin tooltips for the current page (or on hover) only | **~180 ms** of 4×-CPU commit (230 ms → ~10 ms); **1,000 → ~24** `useFloating` trees. CSS pan of 1,000 pins is already 60 fps | M |
| 13 | [#816](https://github.com/IsaiahCalvo/Walkthu/issues/816) Lock the web Node outbox across tabs | Stops last-write-wins dropping an offline Node move. Two-tab race **27 / 80** dropped; sequential **0**. Recording already has `navigator.locks`. **0 KiB** | M |
| 14 | [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886) Long-cache `/cmaps` and `/standard_fonts` hits (Function already 404s misses) | CID `/try` now paints (#864 closed). Live cmap still **`max-age=0`**: **225 B / 506 ms**. Hashed worker is 1y / ~70 ms. Misses stay 404 no-store | S |
| 15 | [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) Serve ~160 px thumbs in Home cards (lazy already landed) | `loading="lazy"` is live. First paint ~10 visible × 300 KiB = **~3,000 KiB** (was 15,000 eager). Cards still 1280 px / cap 300 KiB. Ten 176×124 JPEGs would be **~60 KiB** | S |

Do **not** chase until the table is done: Postgres at 1,200 Nodes (**1.3 ms** with RLS), empty `pdf-lib` writes (**< 70 ms**), Cloudflare Functions $ at 10/100 DAU (**$0**). Dual-pass STT (#766) is already optional — leave it off. HEIC (#779) is already lazy.

Follow-ons after 15 (not in the working set): [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) on-device Whisper base.en default (**$2.70/user/mo**; filed, do not re-hand), #783 jsdom (**208.3 s** wall, **304** files median **160 ms** vs node **8.2 ms**), #768 `stroke-layer.tsx` **6,839** lines (`PageStrokeOverlay` **4,824**; viewer **944,759 / 276,312 gzip**), #763 leftover Vercel `walkthrough` still CANCELED (latest listed watch-511 `2c497689` `dpl_H2vpisFtYTWEcfDxgHGfgrjV5DPC`; watch-508 `d7592ac2` `dpl_J38gpC2WNgoyNn5TBrZw1jeDeYhf`; watch-479 `26b760db` / watch-480 `01a59263` / watch-485 `c036be0b` / watch-486 `78376cac` / watch-487 `3e49eb0f` / watch-489 `00532602` / watch-490 `ea9ddaf3` / watch-495 `2418d7f5` / watch-496 `0423a4fe` / watch-497 `2e3dfe48` / watch-499 `06b4c3cc` / watch-500 `e63e5df9` / watch-503 `17887bdb` / watch-509 `888bbe72` / watch-510 `b919c094` leftover never listed; current master `e3b9e553` `dpl_FMTym6tUq3kcfUu5Beibi6qamQma`; last READY `956bcf95`; `vercel.json` still `master: true`; project `live: false`), #840 Home search 100 RPC loop (still 100 on `e3b9e553`; 200-walk miss **2** calls / **5 ms**; unsigned `/api/walkthroughs/home?q=` 307 first **305 ms**, later 47–350 ms, median later **254 ms**), #769 transcription poll **15 / min** Function (`/try` idle 36.2 s: **0** `/ai-jobs`, **28** other; unsigned 307 n=6 first **345 ms**, later 275–346 ms, median later **288 ms**; heap last **3,618 s** / **90** samples, **+9,200 B**, DOM **−6**, net frozen **65**), [#868](https://github.com/IsaiahCalvo/Walkthu/issues/868) idle PDF walk POSTs `asset-urls` **~15 / hour** (unsigned 307 median **66 ms**; PDF TTL still 5 min), [#891](https://github.com/IsaiahCalvo/Walkthu/issues/891) JSZip still **96,024 B** plus fflate (`visio-import-B8su044F.js` **10,754 B**) plus exceljs lazy **930 KiB**, [#762](https://github.com/IsaiahCalvo/Walkthu/issues/762) storage proxy unsigned miss **404 22 B** first **262 ms** / warm **50 ms**, #821 Storage RLS still **7 `EXISTS`** and **no** `media_assets(storage_path)` index, #775 Google Fonts still render-blocking (**64,136 B / 3 GETs** English Home). Closed with live proof: [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812) hashed worker 1y **70 ms**, [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835) missing `/assets` is 404 no-store, [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864) CID `/try` paints (**1,163** non-white px), [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817) Nightly READY of `master` only (`qa-evidence` BLOCKED). #853 is row 15 (lazy done; 1280 px not).

## Searched before filing

- GitHub open + closed: no `[Audit-Arch]` issues before create (re-checked immediately before the first batch).
- Linear Walkthru: old completed audits (KAL-129, KAL-350, KAL-128 family). None open for these findings.
- Survey cloned at `/tmp/Survey`. Plot cloned at `/agent/repos/Plot` (compared live branch `claude/gallant-brahmagupta-12ilw6`; local `main` is stale).

## Pass 1 — covered

| Area | What was measured / read |
| --- | --- |
| Module structure | Vite SPA + Next shims, leftover `app/` pages, `packages/shared`, Expo mobile |
| Bundle / load | Production `vite build`, `dist/` sizes, `index.html` modulepreloads, local preview fetch |
| Rendering | Pin layer (no virtualization), PDF page windowing, last stress harness (4 pins) |
| Data / sync | Read model, outbox split web vs mobile, realtime comments only |
| Hosting | `_routes.json`, Cloudflare Functions, leftover Vercel, Google Fonts, storage proxy |
| OpenAI | Dual-pass STT prices in source, notes model |
| Duplication | Survey `vendor/` + icons; kvjob vs Survey/Plot |
| Tests / CI | 716 web test files, `verify.yml`, hourly alerts, dead Next bundle tests |
| Dead code | `pdfium.wasm` 4.5 MiB, Next starter SVGs, unused `app/dev` routes |

## Issues filed

High:

- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) Home downloads PDF.js + TipTap (~507 KiB gzip vs KAL-350 199 KiB)
- [#760](https://github.com/IsaiahCalvo/Walkthu/issues/760) Bundle-size check no longer fails
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759) PWA manifest is a Cloudflare Function
- [#762](https://github.com/IsaiahCalvo/Walkthu/issues/762) Every media URL is a Functions proxy
- [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) Node carousel serves full originals into 56–80px thumbs (pass 5)
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817) Vercel Nightly builds every branch, including qa-evidence (pass 6) — **closed** watch 44, master-only READY
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818) verify.yml is 12.5 min per push/PR and currently billing-blocked (pass 6)
- [#819](https://github.com/IsaiahCalvo/Walkthu/issues/819) Deleted photo files purge 50 per night; cron does not retry (pass 7)
- [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820) Pages Function bundle is 5.9 MiB / 1.13 MiB gzip (pass 7)
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) On-device Whisper base.en default, cloud opt-in (watch-52 draft, Isaiah filed 2026-12-10)

Medium:

- [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835) Missing `/assets/*` hashes return HTML with a 1-year immutable cache (watch 8) — **closed** watch 39, 404 no-store
- [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840) Home search walks every walk in 100 sequential RPCs (watch 11)
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) Home list loads 1280 px / 300 KiB floor previews into 88×62 cards (watch 13) — lazy landed watch 44; bytes remain
- [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864) CJK / CID floor plans render blank: no `cMapUrl` (watch 28) — **closed** watch 40, CID `/try` paints
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886) CJK cmaps / standard fonts revalidate through the Pages Function (watch 40)
- [#868](https://github.com/IsaiahCalvo/Walkthu/issues/868) Idle PDF walk POSTs asset-urls ~15 / hour (watch 32)
- [#891](https://github.com/IsaiahCalvo/Walkthu/issues/891) Three zip libraries: JSZip 96 KiB, fflate, exceljs (watch 43)
- [#866](https://github.com/IsaiahCalvo/Walkthu/issues/866) Signed-out bootstrap is still a Function (watch 30)
- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764) Unused 4.5 MiB `pdfium.wasm` in every deploy
- [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763) Vercel still builds `master` after Pages cutover
- [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) Optional dual-pass STT ~5.4× OpenAI cost
- [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) Pins not virtualized (~2,050 host nodes at 1,000 pins)
- [#768](https://github.com/IsaiahCalvo/Walkthu/issues/768) `stroke-layer.tsx` 6,858 lines
- [#765](https://github.com/IsaiahCalvo/Walkthu/issues/765) Survey vendor copy (37 files, 164 KiB icons)
- [#770](https://github.com/IsaiahCalvo/Walkthu/issues/770) `.kvjob` implemented in Walkthru, Survey, and Plot
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769) Triple details fetch + 4s transcription poll
- [#774](https://github.com/IsaiahCalvo/Walkthu/issues/774) Leftover Next.js pages and shims
- [#772](https://github.com/IsaiahCalvo/Walkthu/issues/772) Every PR runs full verify including mobile
- [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) Details query loads every Node unbounded
- [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) `max_rows = 1000` silently drops Nodes and photos (pass 4)
- [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804) Mobile Hermes JS 5.7 MiB; Lucide barrel 1.6 MiB source (pass 4)
- [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812) PDF.js worker 1.0 MiB revalidates (`max-age=0`) (pass 5)
- [#814](https://github.com/IsaiahCalvo/Walkthu/issues/814) Asset URL refresh 400s past 100 paths (pass 5)
- [#816](https://github.com/IsaiahCalvo/Walkthu/issues/816) Two tabs can overwrite each other's offline Node queue (pass 6)
- [#821](https://github.com/IsaiahCalvo/Walkthu/issues/821) Storage RLS looks up seven tables per signed path (pass 7)
- [#779](https://github.com/IsaiahCalvo/Walkthu/issues/779) HEIC decoder is 1.4 MiB / 507 KiB gzip in the browser
- [#783](https://github.com/IsaiahCalvo/Walkthu/issues/783) Web tests take 4.6 minutes, mostly jsdom startup
- [#792](https://github.com/IsaiahCalvo/Walkthu/issues/792) Web has five ad-hoc outboxes; mobile uses the shared queue

Low:

- [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775) Google Fonts on every page (confirmed in `apps/web/index.html`)

## Pass 2 — done

- Local `vite preview`: Home HTML modulepreloads `vendor-editor` + `vendor-pdfjs`. `/pdf.worker.min.mjs` is not in the document. `/manifest.webmanifest` returns **HTML** (2,424 bytes).
- `npm run test:web`: **277.3 s**, 714 files, 4,179 tests. Environment 233.9 s.
- HEIC chunk: 1,427 KiB raw / 507 KiB gzip (lazy). Filed #779.
- Viewer is already `dynamic()`-imported; Home cost is `manualChunks`. Commented on #761.
- `detailLevel: initial` exists but nodes stay unbounded. Commented on #773.
- 17 of 19 Next `page.tsx` files unused by `SpaApp.tsx`. Commented on #774.

## Pass 3 — done

- Web does not import `@walkthrough/shared` outbox helpers. Five web queues vs one mobile SQLite queue. Filed #792.

## Pass 4 — done

- Closed audit recheck: `is:closed label:audit` and `is:closed [Audit-Arch]` are empty. Tester issues that mention PostgREST (#406, #424, #432) are timeouts/leaks, not these findings. **Nothing reopened.**
- Expo iOS/Android Hermes JS: **5.74 MiB** bytecode; source map shows **lucide-react-native 1.60 MiB** of unminified source for 27 icons. Five Geist files (**464 KiB**) block first paint in `App.tsx`.
- PGlite seed: 1,200 Nodes, 3,600 photos. Index scans are 1–5 ms. Details JSON is **2.3 MiB / 815 KiB gzip**. `max_rows = 1000` would drop 200 Nodes and 2,600 photos.
- Pin harness: 1,000 DOM pins **6.6 ms / 61 fps**. 1,000 `useFloating` tooltips **53 ms** desktop, **230 ms** at 4× CPU. Pan after mount stays 60 fps. Videos on `qa-evidence`.
- Photo: 12 MP JPEG encode **70 ms**; TUS chunk 6 MiB so one request. PDF empty-page save **< 70 ms**; product bake cap is 15 s / 750 annotations.
- Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/pass-4.md

## Pass 5 — done

Local `wrangler pages dev dist` on http://127.0.0.1:8788. No live sign-in. API routes 500 for missing `NEXT_PUBLIC_SUPABASE_URL`; cache headers for those come from `http-cache.ts`. Production Function set is `_routes.json`, not every local wrangler log line.

Cache (measured):

- `/assets/*` hashed JS/CSS: `public, max-age=31536000, immutable`.
- SPA HTML / icons: `public, max-age=0, must-revalidate`.
- `/pdf.worker.min.mjs` **1,046,214 B**: `public, max-age=0, must-revalidate` (not under `/assets`).
- `/embedpdf/pdfium.wasm` **4,626,775 B**: same. Unused (#764) and still revalidated.
- `/manifest.webmanifest` **382 B**, **no Cache-Control**, Function (#759).
- Storage proxy 503, no Cache-Control (#762).

Functions / month (model, 2 Home + 1 walk/user/day, 30 days):

| | 10 DAU | 100 DAU |
| --- | ---: | ---: |
| Functions (R2 PDF, photos still proxied) | ~48k | ~480k |
| Functions (no R2, 15 MiB PDF ranges) | ~57k | ~570k |
| Cloudflare $ after free 100k/day | **$0** | **$0** |
| Photo egress 8 × 1.5 MiB originals, 7 loads from URL churn | ~25 GB → **~$2.3** | **~$23** |
| Same as 20 KiB thumbs, 1 load | ~$0 | **~$0.50** |

Idle open walk: **~14 Function reads/hour** (2 details + 12 asset-url POSTs). Transcribing: **~914/hour** (4 s poll). Only realtime channel: `annotation_comments`.

Storage: Home raster preview ≤ 300 KiB / 1,280 px, 7-day private cache. Node carousel **56×56 / 80×80** `object-cover` loads the **full original**, `loading="eager"`. Media TTL 15 min, client refreshes 10 min early → new `src` every ~5 min. `MAX_ASSET_URL_REFRESH_PATHS = 100`; client does not chunk. 3,600 photos (#803 seed) get 400 on refresh.

Claude fixes after `bf66a7a` on `origin/master` / Nightly: **none**. Only #731 favicon and #728 KAL-904. Nothing to re-measure. Nothing reopened.

Filed: #812 worker cache, #813 full-size thumbs, #814 100-path refresh cap. Comments on #759, #762, #764, #769.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/pass-5.md

## Pass 6 — done

- GitHub Actions usage API: empty `billable`. Last **working** `verify.yml` (2026-12-02): **615–850 s** (mean **12.5 min**). Lifetime **1,294** verify runs + **1,272** advisor runs on the same events. Since then every run fails in **3–4 s** with no runner (billing blocker). If GitHub ran: ~209 verify jobs/month × 12.5 min ≈ **2,600 min**, over the 2,000 min private quota.
- Vercel `walkthrough`: Ignore Build `exit 0`; master **CANCELED**; last READY `956bcf95`. `walkthu-nightly`: **READY** for master **and** every `qa-evidence` push.
- Cloudflare Pages: master only, 500 builds/month (docs; dashboard not opened).
- Outbox two-tab harness: sequential merge works; race last-write-wins **drops** Tab A's 10%. Reload keeps localStorage, drops in-memory `uploadedThisPage`. Video on `qa-evidence`.
- `origin/master` still `ea1562ff`. No Claude audit-arch fixes. Nothing reopened.

Filed: #818 CI minutes, #817 Nightly all-branch builds, #816 two-tab queue clobber. Comments on #763, #772, #792.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/pass-6.md

## Pass 7 — done

- RLS: KAL-326 still calls `current_user_can_read/write_walkthrough(walkthrough_id)` per row. PGlite 1,200-Node seed: nodes **1.28 ms** with helper vs **0.55 ms** without. Page filter **0.08 ms**. Table RLS is not the bottleneck.
- Storage RLS helper does **seven `EXISTS`** by `storage_path` per signed object. `media_assets` / `floor_assets` have no path index. Client signing is one `createSignedUrls` batch.
- Pages Function `dist-functions/index.js`: **5.9 MiB raw / 1.13 MiB gzip**, pdf-lib + Stripe. Local first `/manifest.webmanifest` **35.3 ms**, warm **~2.2 ms**. Cron Worker ~3 KiB.
- Photo delete: 1-day grace, then **50 paths/night** and the 03:00 cron does **not** retry `deletedMedia`. 3,600 photos → **72 days** / ~5.4 GiB. Walk delete is 28 h then ledger drain (retried).
- `origin/master` still `ea1562ff`. Nightly still READY on `qa-evidence`. No audit-arch fix PRs. Nothing reopened.

Filed: #819 purge 50/night, #820 Function bundle, #821 storage RLS. Comments on #773, #762, #759, #817, #803.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/pass-7.md

## Prioritized savings (historical, passes 1–7)

**Claude: ignore this table. Use the top-15 at the top of this file.** Kept so older comments still match.

| Pri | Fix | Saving | Effort | Issue |
| ---: | --- | --- | --- | --- |
| 1 | Stop packing TipTap + PDF.js into Home (`manualChunks`) | **~270 KiB gzip** off first visit; **~200–800 ms** on 4G | M | #761 |
| 2 | Delete unused `pdfium.wasm` from the deploy | **4,518 KiB raw / 2,079 KiB gzip** per deploy | S | #764 |
| 3 | Tree-shake `lucide-react-native` (27 icons, not 2,358) | **~1,598 KiB** source; likely **300–800 KiB** Hermes | S | #804 |
| 4 | Page-scope details + paginate; raise/remove silent `max_rows` | **~2,042 KiB / 807 KiB gzip** photo JSON; **2,600 photos + 200 Nodes** not dropped; **1–5 ms** DB already fine | M | #773 #803 |
| 5 | Mount pin tooltips only for the current page (or on hover) | **~180 ms** of 4×-CPU commit (230 ms → ~10 ms); **1,000 → ~24** `useFloating` trees | M | #767 |
| 6 | Static `manifest.webmanifest` | **1 Function call / visit** (free plan 100k/day) | S | #759 |
| 7 | Do not sign every photo on details load | **~807 KiB gzip** payload; **1 batched Storage sign + R2 lookup** instead of 3,600 URL strings | M | #762 |
| 8 | Drop two unused Geist weights; don’t block mobile paint on fonts | **~182 KiB** fonts; **~50–150 ms** first paint | S | #775 #804 |
| 9 | Keep dual-pass STT off | **~$0.02 / min** (~5.4× words-only) | already optional | #766 |
| 10 | Storage proxy only for private objects | **N Function calls** per photo/PDF byte range (100k/day cap) | L | #762 |
| 11 | HEIC decoder stays lazy (already) | **507 KiB gzip** only on first HEIC | done | #779 |
| 12 | Split `stroke-layer.tsx` (6,858 lines) | Maintainability; bake/parse still capped at **15,000 ms** | L | #768 |
| 13 | Web tests: fewer jsdom boots | **~234 s** of 277 s is environment | M | #783 |
| 14 | Google Fonts → self-host / drop | **3 extra RTTs** + CSP hosts on every page | S | #775 |
| 15 | Hash `pdf.worker.min.mjs` under `/assets` (immutable 1y) | **1.0 MiB** revalidate off every walk that starts PDF.js | S | #812 |
| 16 | Serve 160 px thumbs for Node carousel, not originals | **~$2.3 → ~$0** (10 DAU) / **~$23 → ~$0.50** (100 DAU) Storage egress; ~1.5 MiB → ~20 KiB per visible photo | M | #813 #762 |
| 17 | Chunk asset-url refresh (drop the 100-path cap) | Large walks keep working; 3,600 photos currently **400** after T+5 min | S | #814 |
| 18 | Cancel in-progress verify; drop advisor on PRs | **~2,600 min/month** of GitHub Actions if billing returns (now 3 s fail) | S | #818 #772 |
| 19 | Nightly Vercel: master only, not `qa-evidence` | One full Vite build per evidence push (15 READY this morning) | S | #817 |
| 20 | Outbox: lock or BroadcastChannel across tabs | Stops last-write-wins dropping an offline Node move | M | #816 #792 |
| 21 | Split the Pages Function so Stripe/pdf-lib are not in the manifest isolate | **~5 MiB raw / ~0.7–1.0 MiB gzip** off most Function cold starts; local first hit 35 ms → ~2 ms once small | M | #820 #759 |
| 22 | Retry deleted-media purge in the 03:00 cron (and raise the 50 cap) | Bulk photo delete stops holding **~5.4 GiB for 72 days**; 1-day grace stays | S | #819 |
| 23 | Index `media_assets.storage_path` / parse walkthrough id in Storage RLS | 7 table probes × 3,466 signed photos → index seeks (or path parse). Table RLS itself is only **~0.7 ms** | M | #821 |

What not to chase: Postgres scan time at 1,200 Nodes (**1.3 ms** with RLS, **0.55 ms** without). Empty `pdf-lib` page writes (**< 70 ms**). CSS pan of 1,000 pins (**60 fps**) once mounted. Cloudflare Functions $ at 10/100 DAU (**$0**; free 100k/day holds). Everyday 1-day photo-undo storage (~120 MiB at 10 DAU).

## Watch mode (from 2026-12-07 ~04:50 UTC)

Window: 3 hours. Each cycle: fetch `origin/master` + Nightly (`walkthu-nightly`) + open PRs. Re-measure only if a commit or PR touches #759–#821. Otherwise one new small probe. Audit only; no product PRs.

### Cycle 1 (04:52 UTC)

- `origin/master` still `ea1562ff` (favicon #731). No commit since `bf66a7a` that touches #759–#821.
- Open PRs: none for audit-arch. Closest is [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) (KAL-907 Home like Survey) — watch if it lands; it can make #761 worse.
- Nightly: latest READY is `qa-evidence` `6f4b8bae` (pass-7 evidence). Confirms #817 still open. No product SHA change.
- Probe: Lighthouse 13.7 on `vite preview` of `apps/web/dist` (`40c870b8`). No sign-in.
  - Desktop perf **99**, LCP **0.9 s**
  - Mobile 4G perf **86**, LCP **4.2 s**, TTI **4.2 s**, unused JS **416 KiB**
  - Google Fonts on the critical chain: CSS **1.3 KiB** + Geist woff2 **29.8 KiB**
- No new issue. Comments on [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7472162548) and [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775#issuecomment-7472162537). Favicon 404 on this `dist` is stale (#731 already on master).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-1.md

### Cycle 2 (05:01 UTC)

- `origin/master` still `ea1562ff`. No commits. Nothing in #759–#821 to re-measure.
- Open PRs: [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) last touch 04:41 (still open, not merged). [#732](https://github.com/IsaiahCalvo/Walkthu/pull/732) updated 04:56 (phone layout; not these issues).
- Nightly latest READY: `qa-evidence` `75961e30` (mobile-audit phone captures). Still not master. #817 open.
- Probe: 30-minute idle Home heap on `vite preview` (`40c870b8`). Headless Chrome, no sign-in, no clicks.
  - **T+0s:** JS heap **4.0 MiB** used / 7.1 MiB total; **307** DOM nodes; **178** JS listeners; **16** network requests (1× `/api/_page-data/bootstrap`).
  - Sampler keeps running until ~05:31. Harvest next cycle. No issue until the slope is known.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-2.md

### Cycle 3 (05:20 UTC)

- `origin/master` moved: `e2712a0f` [KAL-906 phone layout (#732)](https://github.com/IsaiahCalvo/Walkthu/pull/732). **17 files, `apps/mobile` only.**
- Touches [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804): lucide still a barrel; unique icons **27 → 30** (`LogOut`, `Plus`, `Redo2`, `Undo2`; dropped `Ellipsis`). `App.tsx` now also loads **`Geist_700Bold`** (5 → 6 font files on first paint). Not a fix; fonts got worse. Comment: [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804#issuecomment-7472637670). Nothing else in #759–#821.
- [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) still open, last touch 04:41.
- Nightly: no deployment for `e2712a0f` yet. Latest master production Nightly is still `ea1562ff`. Latest READY overall is still `qa-evidence`. #817 open.
- Heap harvest (idle Home, T+0 … T+14 min, sampler still running to ~05:31): after first GC, JS heap **3.36 MiB** and climbs **~1.2 KiB / 2 min** (noise). DOM nodes **126**, listeners **172**, network **16** (bootstrap still 1). No leak, no polling. Not filed.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-3.md

### Cycle 4 (05:40 UTC)

- `origin/master` still `e2712a0f`. No new commit. Nothing else in #759–#821.
- [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) still open (04:41).
- Nightly: still **no** `e2712a0f` deployment (~40 min after merge). Production Nightly newest is `ea1562ff`. Latest READY overall is `qa-evidence`. Comment: [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7472984433).
- Idle Home heap **finished 30 min**. After first GC: **3.36 → 3.38 MiB** (+17 KiB / 28 min ≈ **611 B/min**). Nodes 126, listeners 172, network frozen at 16 req / 1 bootstrap. No leak, no polling. Not filed.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-4.md

### Cycle 5 (06:00 UTC)

- `origin/master` still `e2712a0f`. [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811) unchanged. Nightly still has **no** `e2712a0f` (~1 h). #817 stays open; no extra comment.
- Probe: hosted `max_rows` / R2 from **public docs + repo** (no dashboard).
  - `config.toml` `max_rows = 1000` is **local CLI only**. Hosted is a separate PostgREST setting (unconfirmed). Comment: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7473343121).
  - R2 egress is **free** ([pricing](https://developers.cloudflare.com/r2/pricing/)). Repeat photo reads are $0 if `R2_READS=on` and the copy exists; Class B is per GET so thumbs do not save R2 request dollars. #813 $ column is first-copy Supabase only. KiB line unchanged. Comment: [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7473343076).
- No new issue. Top-15 $ for #813 not rewritten (live `R2_READS` unknown).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-5.md

### Cycle 6 (06:20 UTC)

- `origin/master` still `e2712a0f`. Nightly still no that SHA (~1.3 h). #811 still open.
- Probe: GitHub Actions on the #732 master push + #811 Home files vs #761.
  - `verify` `47754507771` on `e2712a0f`: **4 s**, failure. `supabase-advisor` **3 s**, failure. Same as pass 6. Comment: [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818#issuecomment-7473710923).
  - [#811](https://github.com/IsaiahCalvo/Walkthu/pull/811): 23 Home UI files; no `vite.config` / `SpaApp` / `pages.tsx` change; PDF thumb stays dynamic import. Should not worsen unused JS. Comment: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7473710964).
- No new issue.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-6.md

### Cycle 7 (06:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still no that SHA (~1.5 h). #811 unchanged.
- Probe: leftover Vercel project `walkthrough` (#763). Ignore Build still **CANCELED** on master. Every `qa-evidence` push still enqueues a deployment (**CANCELED** / **BLOCKED**), including this audit’s watch-6 notes (`92b020d3`). `e2712a0f` has no `walkthrough` record. Comment: [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7474091219).
- Dist still has `pdfium.wasm` **4,626,775 B** and `pdf.worker.min.mjs` **1,046,214 B** (`40c870b8` build). #764 / #812 unchanged.
- No new issue.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-7.md

### Cycle 8 (07:00 UTC)

- `origin/master` still `e2712a0f`. Nightly still no that SHA (~2.2 h). Latest READY still `qa-evidence`. #811 unchanged (04:41).
- Probe: live Cloudflare Pages cache headers on `https://walkthru-ey6.pages.dev` (no sign-in). `walkthru.tools` is 403 challenge from this VM; not filed.
  - Production HTML still modulepreloads TipTap + PDF.js (#761). Manifest still has no Cache-Control (#759). `pdf.worker` / `pdfium.wasm` still `max-age=0` (#812, #764).
  - **New:** a missing `/assets/*.js` returns the SPA HTML with `Cache-Control: public, max-age=31536000, immutable`. Other missing paths keep `max-age=0`. [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835). Comment on [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812#issuecomment-7474520312).
- Top-15 unchanged (this is 0 KiB correctness; pair with #812 when that lands).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-8.md

### Cycle 9 (07:20 UTC)

- `origin/master` still `e2712a0f`. #811 unchanged. Nightly still no that SHA (~2.1 h).
- Probe: GitHub checks on `e2712a0f` vs Nightly.
  - **Cloudflare Pages** check **success** at 05:14 UTC. Preview `https://188cc06d.walkthru-ey6.pages.dev/` is the same web HTML (`app-BQeNwd4v.js`, still #761 preloads).
  - **Nightly** still **0** deployments for that SHA. Latest READY still `qa-evidence`. Repo `vercel.json` already limits Git deploys to `master`; Nightly ignores it.
  - Comment: [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7474881004).
- No new issue. Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-9.md

### Cycle 10 (07:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still no that SHA (~2.5 h). #811 unchanged.
- Probe: SPA `index.html` is **identical** on `/`, `/try`, `/auth`, `/login` (local preview and live Pages). TipTap + PDF.js modulepreloads are a first-visit cost, not Home-only. Unused CSS on Home is **0**. Comment: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7475272195).
- No new issue. Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-10.md

### Watch-window close (07:52 UTC)

3-hour watch ended. Recurring cycle timer unsubscribed. No new probe.

- `origin/master` still `e2712a0f`. Only commit since cycle 1 (`ea1562ff`) is #732 phone layout. It did not land a #759–#821 saving. #804 lucide/Geist got worse (27→30 icons, 5→6 font files), not better.
- Nightly still **0** deployments for `e2712a0f` (~2.6 h). Latest READY still `qa-evidence`. #817 stays open. Cloudflare Pages did ship that SHA at 05:14.
- #811 still open (04:41); no `vite.config` / `pages.tsx` change.
- New this window: [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835) (missing `/assets` cached as HTML for a year). Top-15 table above is unchanged — that is the list to work.

Evidence: cycles 1–10 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 2 (24/7, 3-hour slices)

Started 2026-12-07 ~07:53 UTC. Recurring 20 min. Probes this window: (1) Supabase queries (2) realtime (3) storage/media (4) cold start TTI (5) hosting $ (6) 60-min memory vs Plot.

### Cycle 1 / watch-11 (07:53 UTC)

- `origin/master` still `e2712a0f`. Nightly still no that SHA. #811 unchanged. Nothing in #759–#839 closed.
- Probe 1: Home / walk open / Nodes list on PGlite (200 walks, 1,200-Node heavy walk).
  - Default Home: **1 RPC**, counts **3.9–8.3 ms**. Extra queries **0.2–0.3 ms**, signing batched. Not N+1.
  - Home **search**: JS filter, up to **100 sequential RPCs**. [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840).
  - Walk open still unbounded; DB **0.67 / 1.57 / 0.74 ms** for 1,200 / 3,600 / 1,200 rows. Comment: [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7475558568).
  - Nodes list CSV reloads full details + cues cap 20,000 (5,000 cues **6.2 ms**).
- Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-11.md

### Cycle 2 / watch-12 (08:00 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 unchanged. Nothing in #759–#839 closed.
- Probe 2: realtime / websocket.
  - Home: **0** channels. Walk open: **0** until Comments rail shown, then **1** `postgres_changes` on `annotation_comments` (held until the walk tab closes).
  - Idle: supabase-js heartbeat **25 s** → **2.4** frames/min/socket. No product messages. Transcription HTTP poll is still **15/min** while a job runs (#769).
  - Tab sleep: **15 s** hidden then detach. Wake: one new random channel + comments `select` limit 5,000. Backoff 1 s → 60 s / 120 s (jitter can exceed the cap: 75 s / 150 s). Not a reconnect storm.
- No new issue. Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-12.md

### Cycle 3 / watch-13 (08:20 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 unchanged. Nothing in #759–#839 closed.
- Probe 3: storage / media.
  - Photos: stored size ≈ upload (`quality` 0.82 / `compress` 0.85, **no resize**, no thumb). Still #813.
  - PDF page-1: **1280 px / 300 KiB** `first-page.jpg`. Node carousel is originals. Home does not load Node photos.
  - Home list cell is **88×62**; every card is `eager` / `high`. 50 PDF walks at the cap: **15,000 KiB** vs ~**600 KiB** at 176 px. Raster floors sign the **original**. [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853). Comment: [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7476137579).
- Top-15 unchanged (#853 is a follow-on; #813 stays Do 6).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-13.md

### Cycle 4 / watch-14 (08:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830) (SSO, not planned). Nothing in #759–#821 to re-measure.
- Probe 4: cold start TTI, Fast 3G (562.5 ms RTT, ~1.6 Mbps) + 4× CPU. Local `vite preview` `40c870b8` and live `walkthru-ey6.pages.dev` (`e2712a0f`, same web JS besides favicon). No sign-in. `walkthru.tools` is 403 from this VM.
  - Lighthouse 13.7 simulate: Home local TTI **8.5 s**, `/try` **5.1 s**, pages.dev Home **5.7 s**. TBT **0**. Unused JS still **417 KiB** (editor 139, PDF.js 116, app 110, supabase 52).
  - Puppeteer CDP: Home first control **4.9 s** (local and Pages). `/try` device-open **2.1 s** local / **0.9 s** Pages. Tiny PDF → recording-toggle **3.1 s** both. Record is not worse than Home.
- No new issue. Same packing as #761 under a slower RTT than the Slow 4G **4.2 s** baseline. Comment: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7476617648). Do not close.
- Top-15 #761 row updated with Fast 3G TTI.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-14.md

### Cycle 5 / watch-15 (09:00 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- Probe 5: hosting $ per active user / month from code paths (no dashboards, no keys printed). Model: 1 walk/day, **20 min** audio, 8 × 1.5 MiB photos, 2 Home loads, 30 days. Cloud AI on, OpenAI key present, dual-pass **off**, AssemblyAI compare **off**.
  - Variable: OpenAI `gpt-transcribe` **$2.70/user/mo**; notes `gpt-6-luna` **~$0.11**; CF Functions **$0** (Free 100k/day holds to ~200 DAU); Supabase Pro egress **$0** inside 250 GB (10 DAU ~25 GB, 100 DAU ~246 GB). Realtime **$0** (5 M messages).
  - Floor: Pro **$25/mo** → **$2.50** (10 DAU) / **$0.25** (100 DAU).
  - Dual-pass on would add **~$12/user/mo**. Keep it off (#766).
  - Cheapest $: do not turn dual-pass or AssemblyAI compare on. Next is `gpt-4o-mini-transcribe` at **$0.003/min** (bench WER similar). Hosting $ is #813 only after the 250 GB include; bytes/latency still worth it. First CF $ risk is the 4 s transcription poll (#769) around **~200 DAU**.
- No new issue. Comments: [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7477018340), [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7477018318). Top-15 #813 $ line corrected (Pro include, not $2.3 at 10 DAU).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-15.md

### Cycle 6 / watch-16 (09:20 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 still open (draft, 04:41). Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830) (SSO, not planned).
- Probe 6: 60-min walk memory vs [Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789). No sign-in. `/try` ships `nodes: []`. Real viewer + **100 replica pins and 100 JPEG photos**, pan / popup / hover / Record.
  - 8.5 min after PDF canvases: DOM **1,127 → 1,127** (**0 / min**), listeners **997**, documents **12**, heap **8.82 → 9.58 MB** (+0.76 MB sawtooth). Network frozen at 42 requests.
  - Plot #789 was **+16k DOM / min** and +21k listeners over 30 min. This is not that. #767 stays the **mount** cost, not a session leak. Do not close.
  - 60-minute idle harvest still running for the next tick.
- No new issue. Comment: [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7477841580). Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-16.md

### Cycle 7 / watch-17 (09:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- All six window probes are done. Follow-on: Google Fonts bytes on Home (#775).
  - Live Pages and local HTML still load Geist from Google. CSS **11.7 KiB**. English Home uses **two** latin woff2 files (**29.3 + 23.1 KiB**). **64 KiB** / **3** GETs after preconnect. All 11 unicode-range files **146 KiB**.
  - Smaller than unused JS (#761). Still a third-party RTT on Fast 3G. Do not close. Comment: [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775#issuecomment-7477974801).
- 60-min sampler still running: at **14.5 min** idle, DOM **1,127** / listeners **997** / heap **9.58 MB** (flat vs t8). `PdfRenderer` keys on `storagePath` now, so signed-in URL refresh should not remount PDF.js. #432 stays closed. Harvest ~10:26.
- No new issue. Top-15 unchanged. Follow-on #775 line updated with KiB.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-17.md

### Cycle 8 / watch-18 (10:04 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- Harvest of probe 6 (same `/try` tab as watch-16). At **42 min** (2,546 s, 64 samples): DOM **1,127**, listeners **997**, documents **12**, network **42**, heap **9.58 MB**. All flat after t8. **0 nodes / min** vs Plot #789 **+16k / min** over 30 min.
- Do not close #767 (mount cost). 60-minute sample still running. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7478653553
- No new issue. Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-18.md

### Cycle 9 / watch-19 (10:24 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA (Vercel `walkthu-nightly` latest READY is still `qa-evidence` `75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- Probe 6 finished. Same `/try` tab, **3,823 s** (63.7 min, 95 samples, EXIT 0): DOM **1,127**, listeners **997**, documents **12**, network **42**, heap **9.58 MB**. After t8: **−392 B** heap, **0** nodes, **0** listeners for 55 min idle. **0 nodes / min** vs Plot #789 **+16k / min**.
- Do not close #767 (mount cost). #432 stays closed. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7479289799
- No new issue. Top-15 unchanged.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-19.md

### Cycle 10 / watch-20 (10:36 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- Follow-on after probe 6: walk-open PDF extra fetches on `/try`.
  - `/pdf.worker.min.mjs` **1,046,214** raw. Live gzip **286,964** (**280 KiB**). `Cache-Control: public, max-age=0, must-revalidate`.
  - No cmaps, no standard fonts, no `pdfium.wasm`, no source maps. `dist/` is 100 files / 11.9 MB.
  - `/cmaps/*` on Pages is SPA HTML (2,650 B). Tiny PDF never requested it.
- Do not close #812. Top-15 row 4 updated with gzip. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/812#issuecomment-7479317545

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-20.md

### Watch window 2 close (10:53 UTC)

3-hour slice ended. Recurring cycle timer unsubscribed. No new probe on close — master did not move.

- `origin/master` still `e2712a0f` (KAL-906 phone layout, 05:12). Nothing in #759–#839 closed except [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830) (SSO, not planned). No architecture fix to re-measure.
- Nightly still **0** deployments for `e2712a0f` (~5.7 h). Latest READY still `qa-evidence` (`75961e30`). #817 stays open. Cloudflare Pages already shipped that SHA.
- #811 still open (draft, 04:41). No `vite.config` change.
- New this window: [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840) Home search 100 RPCs, [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) Home 88×62 cards fetch 1280 px previews. Probe 6 vs Plot #789: **0 DOM / min** over 63.7 min. #812 gzip is **280 KiB**.
- Top-15: row 2 Fast 3G TTI, row 4 worker gzip, row 6 Pro egress $0 at 10–100 DAU. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 11–20 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 3 (24/7, 3-hour slices)

Started 2026-12-07 ~10:53 UTC. Recurring 20 min. First tick rechecks master/Nightly, then one new architecture probe.

On `origin/master` (`e2712a0f` / #732) mobile now loads **6** Geist files (`700Bold` added) and **30** unique `lucide-react-native` icons (was 27 / 5). #804 got worse, not better. Do not close. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/804#issuecomment-7479685852

### Cycle 1 / watch-21 (10:51 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41, no `vite.config`). Nothing in #759–#839 to close.
- Live Pages Function TTFB vs static (`walkthru-ey6.pages.dev`, IAD). Static `/` warm median **43 ms** (37–55). `/manifest.webmanifest` Function **382 B**, **no Cache-Control**, first **311 ms**, warm median **170 ms**, min–max **37–415 ms**. Bootstrap Function **235 / 154 ms**.
- Leftover Vercel `walkthrough` still **CANCELED** on every `qa-evidence` push. #763 stays open.
- Do not close #759 / #820. Top-15 rows 5 and 13 updated with live ms. Comments: [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7479714248), [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820#issuecomment-7479714268), [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7479714254).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-21.md

### Cycle 2 / watch-22 (11:00 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #783 remeasure: `vitest run` **208.6 s** wall, 714 files, 4,179 tests (was 277.3 s). **304** jsdom files, median isolate **178 ms** vs node **7.5 ms** (~170 ms extra each). 5-file batch **1.68 s** vs **4.13 s**. Slowest file is postgres **28.5 s**, not jsdom.
- Do not close #783. Top-15 unchanged (follow-on). Two unrelated Blob assertion failures in `send-to-plot-menu-item.test.tsx`.
- Comment: https://github.com/IsaiahCalvo/Walkthu/issues/783#issuecomment-7479994250

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-22.md

### Cycle 3 / watch-23 (11:20 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #816 two-tab Node outbox: same `keepPendingNode` RMW as `node-outbox.ts`. Race **53 / 80** kept (**27 dropped**). Sequential **80 / 80**. Recording `navigator.locks` still blocks the second tab; Node outbox does not use it.
- Do not close #816. Top-15 row 15 updated with **27 / 80**. Comment: https://github.com/IsaiahCalvo/Walkthu/issues/816#issuecomment-7480394233

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-23.md

### Cycle 4 / watch-24 (11:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #835 remeasure on live Pages: missing `/assets/*.js` is still **200 HTML 2,650 B** with `Cache-Control: public, max-age=31536000, immutable`. Real `app-BQeNwd4v.js` is JS 508,951 B with the same header (correct). Other SPA fallbacks stay `max-age=0`.
- Do not close. Top-15 unchanged (follow-on). Comment: https://github.com/IsaiahCalvo/Walkthu/issues/835#issuecomment-7480882483

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-24.md

### Cycle 5 / watch-25 (12:00 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #768 remeasure: `stroke-layer.tsx` still **6,858** lines. `PageStrokeOverlay` **4,842** lines. Viewer chunk **977,589** raw / **286,812** gzip. Not a Home preload.
- Do not close. Top-15 unchanged (follow-on). Comment: https://github.com/IsaiahCalvo/Walkthu/issues/768#issuecomment-7481344267

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-25.md

### Cycle 6 / watch-26 (12:20 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #821: all seven Storage RLS path columns already have equality indexes (`media_assets.storage_path` has been **unique** since phase 1). Remaining cost is **7 sequential `exists` per signed path**. Parse `{owner}/walkthroughs/{id}/…` instead.
- Do not close. Top-15 unchanged (follow-on). Comment: https://github.com/IsaiahCalvo/Walkthu/issues/821#issuecomment-7481841553

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-architecture/watch-26.md

### Cycle 7 / watch-27 (12:40 UTC)

- `origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #762 live proxy TTFB (`walkthru-ey6.pages.dev`): static `/` warm **51 ms**. Sign path **no token** 404 JSON 22 B, warm **277 ms**. Sign path **fake token** 400 `InvalidJWT` from Supabase, warm **343 ms**. Code still streams the body through the isolate, not a 302.
- Do not close. Top-15 unchanged (follow-on; pair with #813 / #820). Comment: https://github.com/IsaiahCalvo/Walkthu/issues/762#issuecomment-7482335237

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/02961e7fed59cca8c4c38f783e9f317f927d3e61/evidence/audit-architecture/watch-27.md

### Cycle 8 / watch-28 (13:00 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** deployments of that SHA. Latest READY still `qa-evidence` `75961e30`. #811 still open (draft, 04:41). Nothing in #759–#839 to close.
- #817: `walkthu-nightly` git deploys are **disabled** (`previewDeploymentsDisabled` + `createDeployments: disabled`). **0** READY after `75961e30`. Master also has no Nightly. Do not close (wanted master-only, currently off). Comment: https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7482901670
- Leftover `walkthrough` still CANCELED (`exit 0`) on watch-27. #763 stays open.
- New [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864): CID Japanese PDF on `/try` is a blank page. Console: `cMapUrl` and `cMapPacked` not provided. 168 cmaps (**1,138 KiB**) and 16 standard fonts (**762 KiB**) sit in `pdfjs-dist` and are not in `dist`. Live `/cmaps/*.bcmap` is 200 HTML 2,650 B. Source maps are off (`sourcemap: false`); missing `.map` under `/assets` is still HTML + 1y immutable (#835).
- Top-15 row 11 updated. #864 is a follow-on (correctness, not Home KiB).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/32a9f3331e5c6d881625a83826305da8af1d5cb1/evidence/audit-architecture/watch-28.md

### Cycle 9 / watch-29 (13:20 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA. Latest READY still `qa-evidence` `75961e30`. #811 still draft 04:41. Nothing in #759–#839 to close.
- Live `/` and `/auth` both download **~1.85 MB** in 4.5 s, including modulepreloaded `vendor-pdfjs` **429 KiB** and `vendor-editor` **494 KiB** (**~275 KiB gzip**). `walkthrough-viewer` and `heic-decode` stay at 0 until a walk/file. Signed-in Home still `requestIdleCallback`s the viewer (**978 KiB / 287 KiB gzip**) after 3 s.
- Do not close #761. Top-15 row 2 updated. HEIC still lazy (#779). Comments: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7483361652), [#779](https://github.com/IsaiahCalvo/Walkthu/issues/779#issuecomment-7483361646).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8125f1882d518f8f558fa2afd59fe01eec0e33a8/evidence/audit-architecture/watch-29.md

### Cycle 10 / watch-30 (13:40 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA. Latest READY still `qa-evidence` `75961e30`. #811 still draft 04:41. Nothing in #759–#839 to close.
- Remaining Function routes vs static `/` **49 ms** warm: manifest first **456 ms** / warm **303 ms**; bootstrap **201 B** warm **408 ms**; auth-state first **458 ms**; `/auth` is 3 Functions. New [#866](https://github.com/IsaiahCalvo/Walkthu/issues/866).
- `pdf-export.worker` **557 KiB** stays off signed-out. WebMCP is guest-gated.
- Do not close #759 / #820. Top-15 row 5 now includes #866. Comments: [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7483855189), [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820#issuecomment-7483855211).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8939301fe71e78bff4e66b89ac17e599b002900a/evidence/audit-architecture/watch-30.md

### Watch window 3 close (13:51 UTC)

3-hour slice ended. Recurring cycle timer unsubscribed. No new probe on close — master did not move.

- `origin/master` still `e2712a0f` (KAL-906 phone layout, 05:12). Nothing in #759–#839 closed except the already-closed [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830) (SSO, not planned).
- Nightly **0** deployments of `e2712a0f`. Git deploys on `walkthu-nightly` are now **disabled**; last READY is still `qa-evidence` `75961e30`. #817 stays open (wanted master-only, currently off).
- #811 still open (draft, 04:41). No `vite.config` change.
- New this window: [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864) CJK CID plans blank without `cMapUrl`; [#866](https://github.com/IsaiahCalvo/Walkthu/issues/866) signed-out bootstrap is still a Function. Live storage-sign proxy 404 **277 ms** vs static **51 ms** (#762). Signed-out `/auth` still **1.85 MB** in 4.5 s (#761).
- Top-15: row 2 idle viewer **287 KiB gzip**; row 5 now **2 Functions / visit** (#759 + #866); row 11 Nightly git off. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 21–30 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 4 (24/7, 3-hour slices)

Started 2026-12-07 ~13:51 UTC. Recurring 20 min. First tick rechecks master/Nightly, then one new architecture probe.

### Cycle 1 / watch-31 (14:00 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; git deploys still **disabled**; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Nothing in #759–#866 to close.
- Leftover `walkthrough` still **CANCELED** on watch-30 `8939301f`. #763 stays open.
- #769: Audio-tab poll is `GET /api/walkthroughs/{id}/ai-jobs?…&limit=1` every **4 s** (**15 / min**) while the job is active, through the Pages Function (`requireUser` + 25-column `ai_jobs` select). Live unsigned **307** `/auth`, warm **313 ms** vs static **68 ms**. A 10-minute transcribe is **150** Function hits.
- Do not close. Top-15 unchanged (follow-on). Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7484379612), [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7484379737).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bf80d79404212b50d00d4fbd6c985334e7ab4ed5/evidence/audit-architecture/watch-31.md

### Cycle 2 / watch-32 (14:20 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED** on watch-31 `bf80d794`. Nothing in #759–#866 to close.
- PDF signed URLs TTL **5 min**, skew **60 s** → `POST /api/walkthroughs/{id}/asset-urls` about **15 / hour** on an idle PDF walk (photos ~12 / hour after T+5 min). Each POST: `requireUser` + 3 table reads. Live unsigned **307**, warm **106 ms** vs static **50 ms**. 100-path cap still 400s (#814). Viewer `key` is `storagePath` (no remount); uncached PDFs still error at TTL then reload.
- New [#868](https://github.com/IsaiahCalvo/Walkthu/issues/868). Top-15 unchanged (Function $ still $0 at listed DAU). Comments: [#814](https://github.com/IsaiahCalvo/Walkthu/issues/814#issuecomment-7484955270), [#762](https://github.com/IsaiahCalvo/Walkthu/issues/762#issuecomment-7484955237).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9a24c699c93b4910247d91964800b21ce2cf9274/evidence/audit-architecture/watch-32.md

### Cycle 3 / watch-33 (14:40 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` latest CANCELED is still watch-31 `bf80d794` (watch-32 not listed yet). Nothing in #759–#868 to close.
- #804: still **30** lucide icons, no Metro alias. Barrel **279 KiB** ESM; all 2,359 icons **1,460 KiB**; the 30 used **15.5 KiB**. Geist **6** TTFs **566 KiB**; `700Bold` is used on Home titles — do not drop. Top-15 row 8 updated.
- Comment: [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804#issuecomment-7485529750).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ab60af70a6c982200b09c6c91aa26f39f66c0daa/evidence/audit-architecture/watch-33.md

### Cycle 4 / watch-34 (15:00 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-33 `ab60af70`. Nothing in #759–#868 to close.
- Walk open is **3 Pages Functions**: `details?level=initial` (prefetch or mount), `first-page-preview` (no `requireUser`, 300 KiB R2 through isolate), then `details?level=full` at 4 s. Live unsigned: initial 307 warm **414 ms**, full **568 ms**, preview 404 **312 ms**, vs static **55 ms**.
- Do not close #769. Top-15 unchanged. Comment: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7486096122).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/603fc6706cad6fccdcea5c5d2878c045de166f37/evidence/audit-architecture/watch-34.md

### Cycle 5 / watch-35 (15:20 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-34 `603fc670`. Nothing in #759–#868 to close.
- #840: default Home is **1** summary RPC. Search with `hasNextPage` still loops **100** sequential RPCs (101 rows each, JS `includes`). Client debounce **100 ms**. Unsigned `?q=test` 307 warm **49 ms** (auth redirect before the loop).
- Do not close. Top-15 unchanged. Comment: [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7486698702).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e3ddfcdc7d37f57abb7117022f18e25ab53a02bc/evidence/audit-architecture/watch-35.md

### Cycle 6 / watch-36 (15:40 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-35 `e3ddfcdc`. Nothing in #759–#868 to close.
- Live cache: `/pdf.worker.min.mjs` **1,046,214 B** / gzip-9 **281 KiB**, **max-age=0** (#812). Missing `/assets/…js` is **200 HTML** + **1y immutable** (#835). `/embedpdf/pdfium.wasm` still **4,626,775 B**, max-age=0 (#764). `/cmaps` and `/standard_fonts` are SPA HTML (#864). Home HTML still modulepreloads editor + pdfjs (#761).
- Do not close. Top-15 unchanged. Comments: [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812#issuecomment-7487323367), [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835#issuecomment-7487323390), [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764#issuecomment-7487323382).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8d6c3378fff7b9f2f3355689f6dd9ee4ab3565ef/evidence/audit-architecture/watch-36.md

### Cycle 7 / watch-37 (16:00 UTC)

- `origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-36 `8d6c3378`. Nothing in #759–#868 to close.
- #775: live Home still render-blocks Google Fonts. CSS **11,572 B** + latin **52,528 B** = **64,100 B / 3 GETs**. All ranges **147 KiB** woff2. Do not close.
- Top-15 unchanged. Comment: [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775#issuecomment-7487897396).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/35ddbc9ee9fda01f89819c5a4ae31ed62efa6b84/evidence/audit-architecture/watch-37.md

### Cycle 8 / watch-38 (16:20 UTC)

- `origin/master` moved **`e2712a0f` → `519a930a`** (#879 OneDrive/Excel). Nightly **0** of that SHA. Live Pages still `app-BQeNwd4v.js`. #811 still draft 04:41. Diff is picker/save/xlsx — not `_routes.json`, worker, Home search, poll, fonts, or lucide. **Nothing in #759–#868 to close.**
- #819: `purgeDeletedMediaFiles` still **50**, **once** per cron, not in the 5-batch drain loop. Node-list Function (now with JSZip xlsx) live unsigned **401** warm **254 ms** vs static **55 ms**.
- Top-15 unchanged. Comments: [#819](https://github.com/IsaiahCalvo/Walkthu/issues/819#issuecomment-7488478307), [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7488478409).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d5d0d474904f22b05676d01fd2ce058d30bc1b2e/evidence/audit-architecture/watch-38.md

### Cycle 9 / watch-39 (16:40 UTC)

- `origin/master` moved **`519a930a` → `01bd22ac`** (#881, 16:25 UTC). Nightly **0** of that SHA. Live Pages now `app-qw5rubXU.js`. #811 still draft 04:41.
- Closed with live proof: [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812#issuecomment-7489060916) hashed worker `/assets/pdf.worker.min-qwK7q_zL.mjs` **1,046,214 B**, **1y immutable**, TTFB **70 ms**. Old `/pdf.worker.min.mjs` is a CDN ghost (`s-maxage=604800`); the app does not load it.
- Closed with live proof: [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835#issuecomment-7489060974) missing `/assets/…js` is **404 0 B `no-store`**, TTFB **436 ms** (Function).
- Do **not** close [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864#issuecomment-7489061366): cmaps now 200 but `_routes.json` includes `/cmaps/*` so each GET is a Function (**439–489 ms**, `max-age=0`). `LiberationSans-Regular.otf` still 404. Promoted to top-15 row 15.
- Do not close #761 (Home still modulepreloads editor + pdfjs) or #764 (`pdfium.wasm` still **4,626,775 B**, `max-age=0`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bb810b288181572a08b4c9b99824d37af6ca786d/evidence/audit-architecture/watch-39.md

### Watch window 4 close (16:51 UTC)

3-hour slice ended. Recurring cycle timer unsubscribed. No new probe on close.

- `origin/master` is **`01bd22ac`** (#881, 16:25 UTC) after `519a930a` (#879). Live Pages `app-qw5rubXU.js`.
- Closed with live proof: [#812](https://github.com/IsaiahCalvo/Walkthu/issues/812) hashed worker **1y / 70 ms**; [#835](https://github.com/IsaiahCalvo/Walkthu/issues/835) missing `/assets` is **404 no-store**.
- Nightly **0** of `01bd22ac` or `519a930a`. Git deploys still **disabled**; last READY `qa-evidence` `75961e30`. #817 stays open.
- #811 still draft 04:41. Leftover `walkthrough` still **CANCELED** (`exit 0`) on later qa-evidence and a mobile-polish branch; **0** of `01bd22ac`.
- New this window: [#868](https://github.com/IsaiahCalvo/Walkthu/issues/868) idle PDF walk POSTs asset-urls **~15 / hour**. #864 promoted to top-15 row 15 (cmaps now 200 but Function **439–489 ms**, `LiberationSans` 404).
- Top-15: dropped closed #812; rows 4–14 shifted; #864 is 15. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 31–39 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 5 (24/7, 3-hour slices)

Started 2026-12-07 ~16:51 UTC. Recurring 20 min. First tick rechecks master/Nightly, then one new architecture probe. #812 and #835 are closed. #864 is closed with paint proof. #886 is row 15.

### Cycle 1 / watch-40 (17:00 UTC)

- `origin/master` still **`01bd22ac`**. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED**.
- [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864#issuecomment-7489639908) live `/try` CID fixture now paints: canvas **1,163** non-white px; cmaps `90ms-RKSJ-H` + `Adobe-Japan1-UCS2`. Stay closed.
- New [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): those cmap hits are still Function **`max-age=0`** (**474 ms** / **211 ms**). `LiberationSans-Regular.ttf` is 200 (the `.otf` 404 was a wrong name). Top-15 row 15 is now #886.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c5997e98f99e04f5a26d3ca423b71874fc71e9e5/evidence/audit-architecture/watch-40.md

### Cycle 2 / watch-41 (17:20 UTC)

- `origin/master` still **`01bd22ac`**. Nightly **0** of that SHA. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on `qa-evidence` `7ab46cde`. Nothing in #759–#868 to close.
- After ~20 min idle: no multi-second Worker cold start. First Function hits **329–562 ms** (storage-sign miss **562 ms**). Warm `/api/_page-data/bootstrap` **201 B / 72 ms**, auth-state **53 B / 54–59 ms**, static `/` **50–76 ms**. Manifest still Function **382 B**, no Cache-Control (**48–293 ms**).
- Do not close. Top-15 rows 4 and 12 updated. Comments: [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820#issuecomment-7490189719), [#762](https://github.com/IsaiahCalvo/Walkthu/issues/762#issuecomment-7490189711), [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7490189758).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fffba151589db5d1eb289c7c9b9bc871d3f48084/evidence/audit-architecture/watch-41.md

### Cycle 3 / watch-42 (17:40 UTC)

- `origin/master` moved **`01bd22ac` → `51516af5`** (#887 Office/Teams, #884 stylus). Nightly **0**. Live `app-BAPR-VPm.js`. Nothing in #759–#868 or #886 to close.
- Home still modulepreloads editor **494,148 B** + pdfjs **420,381 B**. App **515,135 B**. Viewer **987,105 B**. pptx-export **275,993 B** and visio-import **19,929 B** are lazy. Cmaps still **`max-age=0` / 309 ms**. `pdfium.wasm` still **4.6 MB**. `stroke-layer.tsx` **6,839** / `PageStrokeOverlay` **4,827**.
- Top-15 rows 2 and 10 updated. Comments: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7490754714), [#768](https://github.com/IsaiahCalvo/Walkthu/issues/768#issuecomment-7490754732), [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886#issuecomment-7490754672).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9106dd98d23db2066c5c71f288ac6c9526801b58/evidence/audit-architecture/watch-42.md

### Cycle 4 / watch-43 (18:00 UTC)

- `origin/master` still **`51516af5`**. Nightly **0**. Live `app-BAPR-VPm.js`. Nothing in #759–#868 to close.
- New [#891](https://github.com/IsaiahCalvo/Walkthu/issues/891): JSZip client chunk **96,024 B**, fflate in visio-import **19,929 B**, exceljs still in the Function for node sheets. Follow-on (not top-15).
- #775: English Home **40,972 B / 2 GETs** (CSS **11,572** + Geist **29,400**). Still render-blocking. Comment: [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775#issuecomment-7491277886).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/618b9373100cca5ac61ecc5a8f1efe55aa223fe5/evidence/audit-architecture/watch-43.md

### Cycle 5 / watch-44 (2026-12-10 02:40 UTC; catch-up after freeze)

Agent was frozen from ~18:00 UTC 7 Dec to 02:40 UTC 10 Dec. Window-5 3h timer fired 19:52 UTC 7 Dec and was not processed.

- `origin/master` moved **`51516af5` → `29e3048e`** (~50 commits, including #811 Home, #853-part lazy, #998). Live `app-B0Zvs1pa.js`.
- Closed with live proof: [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7573079012) Nightly latest READY is **`master` `29e3048e`**; `qa-evidence` Nightly is **BLOCKED**.
- Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7573079005): HTML **7,215 B**, app **590,909 B**, still modulepreloads editor + pdfjs plus extra small chunks.
- Do **not** close [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7573079028): `loading="lazy"` landed; 1280 px / 300 KiB remains. Promoted to top-15 row 15.
- Do not close [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886#issuecomment-7573079001) (cmap **225 B / 506 ms `max-age=0`**), [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764#issuecomment-7573079283) (pdfium **4.6 MB**), [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7573079244) (manifest **473 B / 413 ms**).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fa7bb1c1af40a5d3b8aeafb0190e7d8c6d9c8653/evidence/audit-architecture/watch-44.md

### Watch window 5 close (overdue; written 2026-12-10 02:41 UTC)

3-hour slice ended 2026-12-07 19:52 UTC while the agent was frozen. Catch-up tick above is the close.

- `origin/master` is **`29e3048e`**. Live Pages `app-B0Zvs1pa.js`. Nightly READY of that SHA.
- Closed with live proof this window: [#864](https://github.com/IsaiahCalvo/Walkthu/issues/864) CID paint; [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817) Nightly master-only.
- New this window: [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886) cmap Function `max-age=0`; [#891](https://github.com/IsaiahCalvo/Walkthu/issues/891) JSZip + fflate + exceljs.
- Top-15: dropped closed #817; rows 10–14 shifted; #853 is 15 (lazy done; bytes not). Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 40–44 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 6 (24/7, 3-hour slices)

Started 2026-12-10 ~02:41 UTC. Recurring 20 min. First tick rechecks master/Nightly, then one new architecture probe (Supabase query audit on Home / walk open / Nodes list). #817 is closed. #853 is row 15.

### Cycle 1 / watch-45 (03:00 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. Nothing in #759–#891 to close.
- PGlite 200 walks / 1,200-node heavy walk. Default Home is **one RPC**: node counts **5.0 ms / 51**, photos **3.9 ms / 51**. Extra Home queries **0.39 ms** (rasters, index) and **0.09 ms** (`page_order`).
- [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7573472189) still open: search is **100** sequential RPCs in JS. This seed miss: **2** calls / **5 ms**.
- [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7573472160) / [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7573472162): unbounded nodes **0.65 ms / 1,200**, media **2.25 ms / 3,600**, `max_rows` **1,000**. One-page filter **0.035 ms / 24** — `nodes_walkthrough_page_idx` already exists. Nightly suite-fields second nodes select **0.66 ms**. Nodes-list CSV reloads full details + 20k cues (**7.0 ms / 5,000**).
- No new issue. Top-15 row 6 timings updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/368b3f9e0ecea36c0959d5df5c901157f48255ba/evidence/audit-architecture/watch-45.md

### Cycle 2 / watch-46 (03:04 UTC; pulled forward)

Isaiah: the silent 1,000-row cap is data loss. Already filed as [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7573504692). Did **not** open a second issue. Today's numbers: unbounded **1,200 / 0.65 ms**, `limit 1000` **1,000 / 0.95 ms**, **200 nodes dropped**; media would drop **2,600** of **3,600**. Fix: `.range()` / page-scope, then raise `max_rows`, and show a truncated load.

Realtime remeasure on `29e3048e`:

- Home signed-out, 36 s: **0** websockets / **0** frames.
- Comments rail: **1** channel per walk (`annotation_comments`), **1** socket (two walks = **2** topics / **1** socket). Heartbeat **25 s → 2.4 / min** idle. `Math.random()` still in the topic.
- Hide &lt; 15 s × 10: **0** reconnects. Hide ≥ 15 s × 10: **10** JOIN/LEAVE pairs, not a storm. Visible reconnect cap **60 s** (jitter to **75 s**).
- No new issue. Transcription 4 s poll stays #769.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9acaf9a7343d200e6225d8b1136db58f3ff9597e/evidence/audit-architecture/watch-46.md

### Cycle 3 / watch-47 (03:20 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 69 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**).
- Home: lazy first paint **~3,000 KiB** for 10 visible 300 KiB cards (was 15,000 eager). Comments: [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7573817795), [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7573817820). Top-15 rows 5 and 15 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fa4f27f725268ebe005b87de7b20327c39da0125/evidence/audit-architecture/watch-47.md

### Cycle 4 / watch-48 (03:21 UTC)

Isaiah: if the 56 px Node strip and oversized Home previews are not issues, leave text to file. They already are [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) and [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853). Did **not** open a third. Comments restated upload-time thumbnail variants + watch-47 sizes: [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7573841520), [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7573841501).

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close.
- Fast 3G + 4× CPU on production Pages. Home first control **5,080 ms**. `/try` shell **1,558 ms**. Tiny PDF → record toggle **3,158 ms**.
- Lighthouse 13.7 simulate TTI **1.56 s** / perf 0.99 is the HTML `boot-frame`. Unused JS still **439 KiB** (editor+app+pdfjs+supabase). [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7573866887) stays open. Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3c429498721bbde935f994e22aea6d3ef37c3ce9/evidence/audit-architecture/watch-48.md

### Cycle 5 / watch-49 (03:24 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close.
- Hosting $ remeasured (public prices 2026-12-10). Variable is still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still **+$12** if on. CF Functions **$0** at 10/100 DAU; Free 100k/day now holds to **~259 DAU** (Home lazy cut previews 3,000 → 600).
- Function split: poll **9,000 (78%)**, photo proxy **1,680**, Home preview **600**, asset-urls **150**, manifest/bootstrap **150**. Total **~11,580**.
- 100 DAU of **2.57 MiB** originals would overage Pro egress (**~$15** / **~$0.15/user**). Typical 1.5 MiB stays inside 250 GB. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7573891944), [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7573891948). No new issue.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f44feebcfb65f526faa1fda4d9ca2cd8dbaed339/evidence/audit-architecture/watch-49.md

### Cycle 6 / watch-50 (03:25 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 964** (**0.8 / min**), listeners **811 → 812**, heap **8.31 → 9.41 MB**. Plot was **+16k DOM / min**. Not that leak. #767 stays mount cost. 60-min idle sampler still running (`walkthu-heap-60`, harvest timer ~04:23 UTC).
- $0 STT: device pack **not shipped**. Browser `Xenova/whisper-tiny.en` WASM on JFK 11 s: **4.35 s** unthrottled (**0.40×** realtime, ~8 min for a 20 min walk), **17.5 s** at 4× CPU (**1.59×**, ~32 min for 20 min). WebGPU adapter **null** here. Chrome `SpeechRecognition` is present but is Google cloud, not on-device. Existing server-local `whisper-cli` pack is $0 API on Walkthru CPU. No new issue.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f7dd4c243903a79527a9bd8455bf1d24d9e7666f/evidence/audit-architecture/watch-50.md

### Cycle 7 / watch-51 (03:40 UTC)

Leftover follow-ons on `29e3048e`. Nothing in #759–#891 to close. 60-min heap still running: at **751 s** heap **9.41 MB**, DOM **958**, listeners **811** (flat vs t8). Harvest ~04:28 UTC.

- [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7574190014): leftover `walkthrough` still CANCELED on watch-50 `f7dd4c24` (`dpl_FwvHrhD3PWzZXLgQBAPpawF33ybi`), this evidence push `904d7506` (`dpl_2q9nrvDNSYTkVLxQYYUMW2bmUcPM`), and master `29e3048e` (`dpl_JLambCy6MVKPEX2uEjSJBTMKU1sz`). `vercel.json` still `master: true`. Last READY `956bcf95`.
- [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7574190026): still **100** sequential RPCs. Unsigned `GET /api/walkthroughs/home?q=test` **307** first **325 ms**, warm median **56 ms** vs static **44 ms**.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7574190118): still **4 s** poll. Unsigned `…/ai-jobs` **307** first **416 ms**, warm median **302 ms**.
- $0 STT size step, same JFK 11 s + 21.8 s field TTS. Quantized WASM: tiny **8/10** field words (miss Verkada, Fixed Dome; WER **13%**, 0.23×), **base.en 9/10** (miss Verkada; WER **8.7%**, 0.46×, ~9 min for 20 min walk), small.en **fits** but **1.33×** realtime (~27 min) and still misses Verkada (WER **10.9%**). None got the brand. Base is the useful bump; small is not.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/904d7506dcfc711b51271678592aff5213a0291f/evidence/audit-architecture/watch-51.md

### Cycle 8 / watch-52 (03:43 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close.
- [#868](https://github.com/IsaiahCalvo/Walkthu/issues/868#issuecomment-7574251931): PDF TTL still **5 min**, ~**15 / hour**. Unsigned POST **307**, median **66 ms** vs static **39 ms**.
- [#891](https://github.com/IsaiahCalvo/Walkthu/issues/891#issuecomment-7574251940): JSZip still **96,024 B**. Visio hash moved to `visio-import-B8su044F.js` **10,754 B**. exceljs lazy **929,905 B**.
- [#762](https://github.com/IsaiahCalvo/Walkthu/issues/762#issuecomment-7574251905): unsigned proxy miss **404 22 B**, first **262 ms**, warm **50 ms**.
- Searched GitHub (`on-device`, `whisper.cpp`, `Xenova`, `[Audit-Arch] transcri`) and Linear Walkthru. **No issue** yet at that tick. Isaiah filed it as [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) at 03:46 UTC. Do not re-hand. Comment only if new data.
- Heap at **932 s** still **9.41 MB / 958 DOM**. 60-min not in yet.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9d53356a3cbb8082a17abf92360861d6c16d7ae7/evidence/audit-architecture/watch-52.md

## Filed as [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (watch-52 draft)

Isaiah filed the on-device Whisper base.en default / cloud opt-in ticket at 03:46 UTC. Do **not** re-hand. Comment only if new WER, timing, or cost data lands. Sisters remain #843, #857, #766, #769.

### Cycle 9 / watch-53 (04:00 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **280 ms**.
- [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775#issuecomment-7574551946): live Home still render-blocking Geist CSS. English **64,136 B / 3 GETs** (CSS **11,740** + latin Geist **29,288** + Mono **23,108**). 32 `@font-face`, 11 woff2 **146,464 B**.
- [#821](https://github.com/IsaiahCalvo/Walkthu/issues/821#issuecomment-7574551945): storage helper still **7 `EXISTS`**. No `media_assets(storage_path)` or `floor_assets(storage_path)` index. Transcripts / movement_paths / node_types icons already indexed.
- Heap at **1952 s** still **9.41 MB / 958 DOM**. 60-min not in yet.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a819cbccaac8b5e547949fbb0e8eaa4330777361/evidence/audit-architecture/watch-53.md

### Cycle 10 / watch-54 (04:29 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) is filed; no new Whisper data, no comment.
- 60-min heap harvest **done**: **3,666 s** / 86 samples, EXIT 0. t8 → last: heap **+9 KiB**, DOM **958** (**−6**, **0 / min**), listeners **811**, documents **12**, net **51**. Plot #789 was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7575151445) stays mount cost. Do not close.
- [#783](https://github.com/IsaiahCalvo/Walkthu/issues/783#issuecomment-7575151420): vitest **208.3 s**, **714** files, **4,179** tests. Still **304** jsdom (median isolate **160 ms** vs node **8.2 ms**). 5-file batch **0.97 s** vs **2.48 s**. Slowest files are postgres, not jsdom. Same two Blob failures.
- [#768](https://github.com/IsaiahCalvo/Walkthu/issues/768#issuecomment-7575151422): `stroke-layer.tsx` still **6,839** lines. `PageStrokeOverlay` **4,824**. Folder **90 / 24,871**. Live viewer **944,759 / 276,312 gzip**, not a Home preload.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f3260f056d3869fb804cf627a606d00f37cb3ff2/evidence/audit-architecture/watch-54.md

### Cycle 11 / watch-55 (04:35 UTC)

04:20 timer fired during the heap wait. Watch-54 already covered harvest + #783 + #768. This tick rotated to the query audit.

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **432 ms**.
- [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7575173872): unbounded nodes **0.66 ms / 1,200**, media **1.96 ms / 3,600**, `limit 1000` **200 nodes dropped**. One page **0.034 ms / 24**. Still no `.range()` in `details.ts`.
- [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7575173880): still **100** RPC cap. Seed miss **2 / 4 ms**. Unsigned `?q=` 307 first **281 ms**, warm **294 ms** vs static **40–48 ms**.
- [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7575173874): leftover `walkthrough` CANCELED on watch-54 `f3260f05` (`dpl_8sGQXvzFSY6En6eNMm3vU3YyN1kw`). `vercel.json` still `master: true`.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1216ea39c634a8c8b75397a20664451a3887f6db/evidence/audit-architecture/watch-55.md

### Cycle 12 / watch-56 (04:40 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **71 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7575284269).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7575284246): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-55 `1216ea39` (`dpl_7WsUAaiobqcdQPDpZAPnNRsgYwvn`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/185e4e8b0c15e3c4f9367ff82c592e6e9c2400b4/evidence/audit-architecture/watch-56.md

### Cycle 13 / watch-57 (05:00 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **432 ms**.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 77 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**).
- Home: `loading="lazy"` still on `origin/master`. First paint **~3,000 KiB** for 10 visible 300 KiB cards. Ten 176×124 would be **~60 KiB**. Carousel still eager originals. Comments: [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7575626404), [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7575626408). Leftover `walkthrough` CANCELED on tester `aa901fc0` (`dpl_55Hs5wcBgs1WKegkuymzJSGVA3RM`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bfe241d8d035653787fe99bc918868f6daa11312/evidence/audit-architecture/watch-57.md

### Cycle 14 / watch-58 (05:20 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **254 ms**. Home still modulepreloads editor + pdfjs. cmaps 404 no-store.
- Fast 3G + 4× CPU, cache off: Home first control **5,134 ms**. Cold `/try` **4,524 ms**. Same-browser after Home (cache on) `/try` **1,563 ms** — that was watch-48’s 1.5 s, not a cold `/try`. Tiny PDF → record toggle **3,265 ms**. Comment: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7576000045). Top-15 row 2 updated.
- Leftover `walkthrough` CANCELED on watch-57 `bfe241d8` (`dpl_4skXLz74eCwXh4CxDGENs835odNN`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ce579b604dfcfad670ef5cb799b647823c600764/evidence/audit-architecture/watch-58.md

### Cycle 15 / watch-59 (05:40 UTC)

- `origin/master` still **`29e3048e`**. Nightly READY of that SHA. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **49 ms** warm. Home still modulepreloads editor + pdfjs. cmaps 404 no-store.
- Hosting $: public prices still match code. OpenAI API pricing now lists **GPT-Transcribe $0.0045/min** (watch-49 hid the file model). Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7576373490), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7576373580), [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011#issuecomment-7576373523) (price confirmation only; not a re-hand).
- Leftover `walkthrough` CANCELED on watch-58 `ce579b60` (`dpl_Actrcv8he8WgiNG39BqG7AbPPEa2`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/956dab1b35fbb2b8316ab241892a8ab7f95eea8b/evidence/audit-architecture/watch-59.md

### Watch window 6 close (05:41 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. No new probe on close — last tick was hosting $ (watch-59). Master did not move.

- `origin/master` still **`29e3048e`**. Live Pages `app-B0Zvs1pa.js` **590,909 B**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,134 ms**; cold `/try` **4,524 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function).
- Heap vs Plot #789 (watch-54): **0 DOM/min** over 61.1 min. Do not close #767 (mount cost). Do not file a leak.
- Hosting (watch-59): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Public API pricing now lists that rate. Poll still **78%** of Functions.
- Isaiah filed [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (on-device Whisper base.en default). Do not re-hand. Price confirmation only on watch-59.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-58. Row 6 query numbers from watch-55. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 45–59 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 7 (24/7, 3-hour slices)

Started 2026-12-10 ~05:41 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-60 (06:00 UTC)

- `origin/master` moved **`29e3048e` → `d16d60b2`** (#1020, YAML only). Nightly READY of `d16d60b2`. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 closed. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **267 ms**.
- #1020: advisor off PRs + verify concurrency **landed**. Path-filter and mobile split **not**. Verify on this SHA **success 524 s**. Advisor **failure 33 s**. Comments: [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818#issuecomment-7576778468), [#772](https://github.com/IsaiahCalvo/Walkthu/issues/772#issuecomment-7576778510). Do not close. Top-15 row 10 updated.
- Query: unbounded nodes **0.65 ms / 1,200**, media **1.84 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7576778454), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7576778456). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5976d0c5b2dc118f79b3bd3616bfebd8eafc9e6b/evidence/audit-architecture/watch-60.md

### Cycle 2 / watch-61 (06:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **280 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7577267672).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7577267722): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on tester `7757ba02` (`dpl_BExrfGFkwXiYnugSX3N2tPgmukmM`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9a0ceeb4ea9fe276e3e9ff58f845953f6b78d585/evidence/audit-architecture/watch-61.md

### Cycle 3 / watch-62 (06:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **263 ms**.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 69 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**).
- Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7577668210) (carousel original / eager) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7577668180) (lazy live; 1280 px remains). Leftover `walkthrough` CANCELED on tester `767e22af` (`dpl_7etRhpm5AbdUMAtHHpAkkEGED8dX`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/317aaddd7d5b1a8b9cabba0cc98074e45ad91737/evidence/audit-architecture/watch-62.md

### Cycle 4 / watch-63 (07:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **289 ms**.
- Fast 3G + 4× CPU, cache off: Home first control **5,147 ms**. Cold `/try` **4,521 ms**. Tiny PDF → record toggle **3,212 ms**. Comments: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7578094624), [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7578094683). Top-15 row 2 updated. Leftover `walkthrough` CANCELED on tester `91ef8594` (`dpl_Egr8zCBw2bisomJL4HLvQEYTuQd7`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2df8b06f3a2e201582587cd4baf951e19579f226/evidence/audit-architecture/watch-63.md

### Cycle 5 / watch-64 (07:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **337 ms**.
- Hosting $: public prices unchanged vs watch-59. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7578487630), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7578487652). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-59; no new data). Leftover `walkthrough` CANCELED on tester `91ef8594` (`dpl_Egr8zCBw2bisomJL4HLvQEYTuQd7`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/38d534c2b47d4b1c6f356bfe4441331bd5ee3cc5/evidence/audit-architecture/watch-64.md

### Cycle 6 / watch-65 (07:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **248 ms**.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **962 → 964** (**0.25 / min**), listeners **808 → 812**, heap **8.18 → 8.38 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7579132996) stays mount cost. 60-min idle sampler still running (`walkthu-heap-65`, harvest ~08:40 UTC). Leftover `walkthrough` CANCELED on tester `9a006e60` (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/56011a582f07d52a07dd26a38e3e10bcbc7c884e/evidence/audit-architecture/watch-65.md

### Cycle 7 / watch-66 (08:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **403 ms**.
- Leftover `walkthrough`: `vercel.json` still `master: true`. Master `d16d60b2` **CANCELED** (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Latest tester `9a006e60` **CANCELED** (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`). Last READY `956bcf95`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7579367139).
- Heap at **1,202 s** still **8.39 MB / 958 DOM / 811 listeners** (flat vs t8). Harvest ~08:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ab02b1175b08c97d19ed997947c291e7aec9676a/evidence/audit-architecture/watch-66.md

### Cycle 8 / watch-67 (08:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **270 ms**.
- Home search still **100** sequential `get_walkthrough_home_summary` RPCs, JS filter, no SQL `q`. 200-walk miss **2 / 4 ms**. Unsigned `/api/walkthroughs/home?q=` **307 /auth** median **276 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7579818314).
- Heap at **2,402 s** still **8.39 MB / 958 DOM / 811 listeners**. Harvest ~08:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4910cbbac19a1913f1750cac7daabce6fc393df2/evidence/audit-architecture/watch-67.md

### Cycle 9 / watch-68 (08:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **241 ms**.
- 60-min heap harvest **done**: **3,604 s** / 89 samples, EXIT 0. t8 → last: heap **+13 KiB**, DOM **958** (**−6**, **0 / min**), listeners **811**, documents **12**, net **50**. Plot #789 was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7580314708) stays mount cost.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7580314743): jobs still HTTP **4 s / 15 per min**. Unsigned 307 median **257 ms**. Leftover `walkthrough` CANCELED on tester `9a006e60` (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c92e79c04cce57d9e9d613ce56d927e3fcdaf3c6/evidence/audit-architecture/watch-68.md

### Watch window 7 close (08:42 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. No new probe on close — last tick was heap harvest + poll (watch-68). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,147 ms**; cold `/try` **4,521 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function).
- Heap vs Plot #789 (watch-68): **0 DOM/min** over 60.1 min. Do not close #767 (mount cost). Do not file a leak.
- Hosting (watch-64): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-63. Row 6 query numbers from watch-60. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 60–68 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture

## Watch window 8 (24/7, 3-hour slices)

Started 2026-12-10 ~08:42 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-69 (09:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **377 ms**.
- Query: unbounded nodes **0.66 ms / 1,200**, media **2.50 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7580746536), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7580746534). Do not close. Leftover `walkthrough` CANCELED on tester `9a006e60` (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/be7d42b6c72186464fb73fd63e760124b24bccd2/evidence/audit-architecture/watch-69.md

### Cycle 2 / watch-70 (09:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **38 ms** warm.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7581313809).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7581313829): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-69 `be7d42b6` (`dpl_CVwqeJVD4x7ew9R6CP2KHi6wUD4d`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/69f384bc550f761302e9017accf2799a9f031dbe/evidence/audit-architecture/watch-70.md

### Cycle 3 / watch-71 (09:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **271 ms**.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 75 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**).
- Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7581752264) (carousel original / eager) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7581752279) (lazy live on `origin/master`; 1280 px remains). Leftover `walkthrough` CANCELED on watch-71 `86ff633d` (`dpl_ErxGcB3i9Koj31Foxup47tWQsjuY`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/86ff633d728027ef6509e45097b14ba2802ba795/evidence/audit-architecture/watch-71.md

### Cycle 4 / watch-72 (10:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **522 ms**.
- Fast 3G + 4× CPU, cache off: Home first control **5,163 ms**. Cold `/try` **4,519 ms**. Tiny PDF → record toggle **3,291 ms**. Comments: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7582315729), [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7582315714). Top-15 row 2 updated. Leftover `walkthrough` CANCELED on watch-72 `98bcceb9` (`dpl_8xxqics5WwHjMvciL6X66ARLBZYg`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/98bcceb940d9771874498297b8fa1145be846230/evidence/audit-architecture/watch-72.md

### Cycle 5 / watch-73 (10:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **296 ms**.
- Hosting $: public prices unchanged vs watch-64. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7582801236), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7582801285). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-59; no new data). Leftover `walkthrough` CANCELED on watch-73 `738ed609` (`dpl_138G9itQKnXrAnn5984yxYSCnTUT`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/738ed60924c033f6230acb46228fe63f38e3f717/evidence/audit-architecture/watch-73.md

### Cycle 6 / watch-74 (10:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **292 ms**.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **957 → 964** (**0.88 / min**), listeners **811 → 812**, heap **7.89 → 8.07 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7583500057) stays mount cost. 60-min idle sampler still running (`walkthu-heap-74`, harvest ~11:41 UTC). Leftover `walkthrough` CANCELED on watch-74 `4edef7b8` (`dpl_ATsGGnvnthH7QhWULfyj3viM8qFW`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4edef7b81114649d5c127e24619dbc341e61e645/evidence/audit-architecture/watch-74.md

### Cycle 7 / watch-75 (11:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. Nothing in #759–#891 to close. pdfium **4,626,775 B**. Manifest **473 B** Function, TTFB **284 ms**. cmaps 404 no-store.
- Leftover `walkthrough` still `live: false`. `vercel.json` still `master: true`. Master `d16d60b2` **CANCELED**. Latest leftover at tick: watch-74 `4edef7b8` **CANCELED** (`dpl_ATsGGnvnthH7QhWULfyj3viM8qFW`). Last READY still `956bcf95`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7583765728). Heap-74 at **1,172 s**: 8.08 MB / 958 DOM / 811 listeners (flat vs t8). Harvest ~11:41 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a4d9f2269264a27afee861eadd49038ddb968e38/evidence/audit-architecture/watch-75.md

### Cycle 8 / watch-76 (11:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **252 ms**.
- Home search still **100** sequential `get_walkthrough_home_summary` RPCs, JS filter, no SQL `q`. 200-walk miss **2 / 5 ms**. Unsigned `/api/walkthroughs/home?q=` **307 /auth** median **271 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7584275872). Heap-74 at **2,399 s**: 8.08 MB / 958 DOM / 811 listeners (flat vs t8). Leftover still CANCELED on `4edef7b8`; watch-75 `a4d9f226` not listed yet.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e6460a8fcc7efe6e5b95eec94e1216f08d43680f/evidence/audit-architecture/watch-76.md

### Cycle 9 / watch-77 (11:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **296 ms**.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7584773562): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.2 s**: **0** `/ai-jobs`. Unsigned 307 median **152 ms**. Heap-74 at **3,617 s** (60.3 min): 8.08 MB / 958 DOM / 811 listeners (flat vs t8). Full harvest on window-8 close. Leftover still CANCELED on `4edef7b8`.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/aea36b199322f7c3e93e0c56c4aab843beda5de1/evidence/audit-architecture/watch-77.md

### Watch window 8 close (11:43 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the 60-min heap harvest (watch-78). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,163 ms**; cold `/try` **4,519 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function).
- Heap vs Plot #789 (watch-78): **0 DOM/min** over 60.3 min (EXIT 0, 3,617 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7584829764) (mount cost). Do not file a leak.
- Hosting (watch-73): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-72. Row 6 query numbers from watch-69. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 69–78 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/62dacfd47cdc792dab4a463f965d249b058522ec/evidence/audit-architecture/watch-78.md)

## Watch window 9 (24/7, 3-hour slices)

Started 2026-12-10 ~11:43 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-79 (12:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **313 ms**.
- Query: unbounded nodes **0.66 ms / 1,200**, media **2.66 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7585244011), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7585244013), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7585243987). Do not close. Leftover still CANCELED on `4edef7b8`. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4042cfa4578d6809bb428d89fb8776f0dec6c67c/evidence/audit-architecture/watch-79.md

### Cycle 2 / watch-80 (12:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **305 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7585777219).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7585777231): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-79 `4042cfa4` (`dpl_5U1FKiZ8aoGQKVczL9BsP3jKbVMm`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c016b6fb9cb239e2a1f2970161af0f6a691839d2/evidence/audit-architecture/watch-80.md

### Cycle 3 / watch-81 (12:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **50 ms** warm.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 80 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**).
- Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7586347574) (carousel original / eager) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7586347521) (lazy live on `origin/master`; 1280 px remains). Leftover `walkthrough` CANCELED on watch-80 `c016b6fb` (`dpl_CiPAS7uWzwYg9FD8GX26HCCaYFLK`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c169229e5b771b32cc57d77d1d36eb0dfcb84bfc/evidence/audit-architecture/watch-81.md

### Cycle 4 / watch-82 (13:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function; Fast 3G transfer **536 B / 753 ms**.
- Fast 3G + 4× CPU, cache off: Home first control **5,203 ms**. Cold `/try` **4,548 ms**. Tiny PDF → record toggle **3,275 ms**. Comments: [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7586853383), [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7586853424). Top-15 row 2 updated. Leftover `walkthrough` CANCELED on watch-81 `c169229e` (`dpl_997KPxy6wjn4uEoXwWFR33iNodrK`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3a7b1adf168e320510e06c3aa04774fca2051932/evidence/audit-architecture/watch-82.md

### Cycle 5 / watch-83 (13:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **458 ms**.
- Hosting $: public prices unchanged vs watch-73. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7587402378), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7587402391). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-59; no new data). Leftover `walkthrough` CANCELED on watch-81 `c169229e` (`dpl_997KPxy6wjn4uEoXwWFR33iNodrK`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ca892ace704cbdd2e7ac0d1808b96f1e7d11ebeb/evidence/audit-architecture/watch-83.md

### Cycle 6 / watch-84 (13:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **62 ms**.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **962 → 964** (**0.25 / min**), listeners **808 → 812**, heap **7.85 → 8.03 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7588149722) stays mount cost. 60-min idle sampler still running (`walkthu-heap-84`, harvest ~14:40 UTC). Leftover `walkthrough` CANCELED on watch-83 `ca892ace` (`dpl_FbjKETHXQXp9SBDatTvPYrS6vEWa`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/336f17f6213239277f66e2d351003a74182b45dd/evidence/audit-architecture/watch-84.md

### Cycle 7 / watch-85 (14:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **498 ms**. Heap sampler at **1,202 s**: heap **8.04 MB**, DOM **958**, listeners **811** (flat vs t8 idle).
- Leftover `walkthrough` (`prj_XXgXRi1bYUyyyK5V0JArnwfO4Gah`) still `live: false`. Latest leftover deploy watch-84 `336f17f6` **CANCELED** (`dpl_2a4w2obsWhXX2uLwm8Lxzmqj6om2`, ignored-build-step). Master leftover **CANCELED**. Last READY still `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7588468446). Nightly `qa-evidence` still BLOCKED; #817 stays closed.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/42863f680a21c8e92549b411dbda98d41cac9bc3/evidence/audit-architecture/watch-85.md

### Cycle 8 / watch-86 (14:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **297 ms**. Heap sampler at **2,073 s**: heap **8.04 MB**, DOM **958**, listeners **811** (flat vs t8 idle). Leftover latest still watch-84 `336f17f6` CANCELED (`dpl_2a4w2obsWhXX2uLwm8Lxzmqj6om2`); watch-85 `42863f68` not listed yet.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **264 ms**, median **278 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7589033713). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b8874b96ad937f1e811bffaaae0d6cbde06c4019/evidence/audit-architecture/watch-86.md

### Cycle 9 / watch-87 (14:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **369 ms**. Heap sampler at **3,590 s**: heap **8.04 MB**, DOM **958**, listeners **811** (flat vs t8 idle). Full harvest on window-9 close. Leftover latest still watch-84 `336f17f6` CANCELED; watch-85/86 SHAs not listed yet.
- Transcription poll still **4,000 ms / 15 HTTP / min** while the job is active. Idle `/try` **36.3 s**: **0** `/ai-jobs`. Unsigned **307 /auth**, first **84 ms**, median **325 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7589683029). A 10-minute transcribe is still **150** Function hits.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e4e5090761fc85850203a8cac27eba093c2b16de/evidence/audit-architecture/watch-87.md

### Watch window 9 close (14:43 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the 60-min heap harvest (watch-88). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,203 ms**; cold `/try` **4,548 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function).
- Heap vs Plot #789 (watch-88): **0 DOM/min** over 60.3 min (EXIT 0, 3,620 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7589785015) (mount cost). Do not file a leak.
- Hosting (watch-83): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-82 (**5,203 ms**). Row 6 query numbers from watch-79. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 79–88 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/e5037466b57d55d89fbadaeac7e18fd9e1a781df/evidence/audit-architecture/watch-88.md)

## Watch window 10 (24/7, 3-hour slices)

Started 2026-12-10 ~14:43 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-89 (15:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **381 ms**.
- Query: unbounded nodes **0.65 ms / 1,200**, media **1.94 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7590274192), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7590274386), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7590274118). Do not close. Leftover still CANCELED on `336f17f6`. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e861ecc166aeddb7e70179309ecff16961ddb22b/evidence/audit-architecture/watch-89.md

### Cycle 2 / watch-90 (15:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **80 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7590912593).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7590912647): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-89 `e861ecc1` (`dpl_FLJMu8zxkU6oBtJmNPJVYxtfhXjt`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9d1971787580590aa7153c2b1ca4fa8871fefe1c/evidence/audit-architecture/watch-90.md

### Cycle 3 / watch-91 (15:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **53 ms** warm.
- Carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573 KiB** vs 160×120 **5 KiB**. Home lazy live; cards still 1280 / 300 KiB. Unsigned `/preview` **404 17 B / 770 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7591479611) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7591479606). Leftover `walkthrough` CANCELED on watch-90 `9d197178` (`dpl_EyWmBuEQHSa3qPeLKzbdYfANoPSw`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0e2e5b7b6179175f6aca8bdb574521efc4525afa/evidence/audit-architecture/watch-91.md

### Cycle 4 / watch-92 (16:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest Fast 3G **536 B / 1,312 ms**.
- Fast 3G + 4× CPU: Home first control **5,188 ms**, cold `/try` **4,528 ms**, Record **3,257 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7592032178). Leftover `walkthrough` CANCELED on watch-91 `0e2e5b7b` (`dpl_EzTDyWbMbMqeboWB7V6eEzeBDZN6`). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9adcbdeeff18ba0f986ecdc21f6a7b9bcd193c3e/evidence/audit-architecture/watch-92.md

### Cycle 5 / watch-93 (16:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **456 ms**.
- Hosting $: public prices unchanged vs watch-83. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7592631571), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7592631591). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data). Leftover `walkthrough` CANCELED on watch-92 `9adcbdee` (`dpl_EU3QW2G6SzvQefQvvT8Fqcrgsd8j`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1456c9ae2c0d814d281e7e5d91c2cdb3e767ce2a/evidence/audit-architecture/watch-93.md

### Cycle 6 / watch-94 (16:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **372 ms**.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **957 → 964** (**0.88 / min**), listeners **815 → 812**, heap **7.99 → 7.92 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7593508117) stays mount cost. 60-min idle sampler still running (`walkthu-heap-94`, harvest ~17:40 UTC). Leftover `walkthrough` CANCELED on watch-93 `1456c9ae` (`dpl_HGEfada9s8FQak2inCR8v9Dx85KR`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5a46f80469afb9bb4e583c9db82ffeac2c6c97da/evidence/audit-architecture/watch-94.md

### Cycle 7 / watch-95 (17:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **511 ms**. Heap sampler at **1,202 s**: heap **7.93 MB**, DOM **958**, listeners **811** (flat vs t8 idle).
- Leftover `walkthrough` (`prj_XXgXRi1bYUyyyK5V0JArnwfO4Gah`) still `live: false`. Latest leftover deploy watch-94 `5a46f804` **CANCELED** (`dpl_2Lh5jyDiZs5Nq5QsyT5TpAydRXZR`, ignored-build-step). Master leftover **CANCELED**. Last READY still `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7593835567). Nightly `qa-evidence` still BLOCKED; #817 stays closed.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e8bfbe6d309f94ac62927e54e439d220997083b5/evidence/audit-architecture/watch-95.md

### Cycle 8 / watch-96 (17:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **68 ms**. Heap sampler at **2,396 s**: heap **7.93 MB**, DOM **958**, listeners **811** (flat vs t8 idle). Leftover latest still watch-94 `5a46f804` CANCELED (`dpl_2Lh5jyDiZs5Nq5QsyT5TpAydRXZR`); watch-95 `e8bfbe6d` not listed yet.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **6 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **401 ms**, median **333 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7594285679). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c38c162e4228fcaa09b8d86ef9c78e4d97731e31/evidence/audit-architecture/watch-96.md

### Cycle 9 / watch-97 (17:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **71 ms**. Leftover latest still watch-94 `5a46f804` CANCELED (`dpl_2Lh5jyDiZs5Nq5QsyT5TpAydRXZR`); watch-95 `e8bfbe6d` and watch-96 `c38c162e` not listed yet.
- Poll still **4 s / 15 per min** while the job is active. Unsigned `/ai-jobs` **307 /auth**, first **332 ms**, median **320 ms**. `/try` idle **36.3 s**: **0** `/ai-jobs`. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7594968548).
- Heap harvest (`walkthu-heap-94`) EXIT 0 at **3,621 s** / **90** samples. t8 → last: heap **7.92 → 7.93 MB** (**+8,956 B**), DOM **964 → 958** (**−0.11 / min**), net frozen **51**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7594968531) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/799d23599269fd81df1dc03d5c99fccb29fde782/evidence/audit-architecture/watch-97.md

### Watch window 10 close (17:44 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-97). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,188 ms**; cold `/try` **4,528 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **54 ms** this close).
- Heap vs Plot #789 (watch-97): **0 DOM/min** over 60.4 min (EXIT 0, 3,621 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7594968531) (mount cost). Do not file a leak.
- Hosting (watch-93): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-92 (**5,188 ms**). Row 6 query numbers from watch-89. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 89–97 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/799d23599269fd81df1dc03d5c99fccb29fde782/evidence/audit-architecture/watch-97.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/2d0a2d85beaa59ddf002dee7474b3c2c0de4c34c/evidence/audit-architecture/watch-98.md)

## Watch window 11 (24/7, 3-hour slices)

Started 2026-12-10 ~17:44 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-99 (18:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **51 ms**. Leftover latest still watch-94 `5a46f804` CANCELED (`dpl_2Lh5jyDiZs5Nq5QsyT5TpAydRXZR`); watch-95–98 evidence SHAs not listed yet.
- Query: unbounded nodes **0.65 ms / 1,200**, media **1.97 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 7 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7595474456), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7595474393), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7595474307). Do not close. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1a1315362b41e4d258b4022f51de37c3901845ec/evidence/audit-architecture/watch-99.md

### Cycle 2 / watch-100 (18:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **57 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7596067328).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7596067309): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-99 `1a131536` (`dpl_9Sgu2bBr7dp2UBsPovrBcedQwya2`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5da9e9b7025b8a4f73dbe4d315e5a5a9242017c8/evidence/audit-architecture/watch-100.md

### Cycle 3 / watch-101 (18:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **326 ms**.
- Carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573 KiB** vs 160×120 **5 KiB**. Home lazy live; cards still 1280 / 300 KiB. Unsigned `/preview` **404 17 B / 730 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7596571458) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7596571472). Leftover `walkthrough` CANCELED on watch-100 `5da9e9b7` (`dpl_3mieqwtxpcKU7TtNBM3j4Hfu64TA`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/54e5b29b5337ad753aae446befac5890418b86e8/evidence/audit-architecture/watch-101.md

### Cycle 4 / watch-102 (19:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest Fast 3G **536 B / 774 ms**.
- Fast 3G + 4× CPU: Home first control **5,160 ms**, cold `/try` **4,515 ms**, Record **3,259 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7597110042). Leftover `walkthrough` CANCELED on watch-101 `54e5b29b` (`dpl_5vPhLg16vomQyQWTBGeTDG43TNSF`). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5b323191e104aac1e4cf649df1f78292bd970a19/evidence/audit-architecture/watch-102.md

### Cycle 5 / watch-103 (19:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **365 ms**.
- Hosting $: public prices unchanged vs watch-83/93. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7597647218), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7597647227). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data). Leftover `walkthrough` CANCELED on watch-102 `5b323191` (`dpl_6ikAviqmrR94dbv83aPqgpJuMLmg`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d5dd362c0671b7c93be97531483ed442e24b49da/evidence/audit-architecture/watch-103.md

### Cycle 6 / watch-104 (19:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **56 ms**.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **957 → 964** (**0.88 / min**), listeners **811 → 812**, heap **7.95 → 8.07 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7598411757) stays mount cost. 60-min idle sampler still running (`walkthu-heap-104`, harvest ~20:40 UTC). Leftover `walkthrough` CANCELED on watch-103 `d5dd362c` (`dpl_vkdCRGQNv87AvTjKNxQ2Ww1pQcta`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a0286d2daff493d2443c41c97287d17ab55f7d78/evidence/audit-architecture/watch-104.md

### Cycle 7 / watch-105 (20:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **949 ms**. Heap sampler at **1,172 s**: heap **8.08 MB**, DOM **958**, listeners **811**, net **51** (flat vs t8 idle 8.08 / 958). Harvest ~20:40 UTC.
- Leftover `walkthrough` (`prj_XXgXRi1bYUyyyK5V0JArnwfO4Gah`) still `live: false`. Latest leftover deploy watch-103 `d5dd362c` **CANCELED** (`dpl_vkdCRGQNv87AvTjKNxQ2Ww1pQcta`, ignored-build-step). Master leftover **CANCELED** (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY still `956bcf95`. `vercel.json` still `master: true`. Watch-104 `a0286d2d` not listed yet. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7598733077). Nightly `qa-evidence` still BLOCKED; #817 stays closed.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2dfaf560d88e32f1c3493e58735f198d46b21e16/evidence/audit-architecture/watch-105.md

### Cycle 8 / watch-106 (20:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **116 ms**. Heap sampler at **2,402 s**: heap **8.08 MB**, DOM **958**, listeners **811** (flat vs t8 idle). Harvest ~20:40 UTC. Leftover latest still watch-103 `d5dd362c` CANCELED (`dpl_vkdCRGQNv87AvTjKNxQ2Ww1pQcta`); watch-104 `a0286d2d` and watch-105 `2dfaf560` not listed yet.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **509 ms**, median **327 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7599265840). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/eb7707cd13ab98f1b8a453fbbee3718ad657889a/evidence/audit-architecture/watch-106.md

### Cycle 9 / watch-107 (20:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **58 ms**. Leftover latest still watch-103 `d5dd362c` CANCELED (`dpl_vkdCRGQNv87AvTjKNxQ2Ww1pQcta`); watch-104 `a0286d2d`, watch-105 `2dfaf560`, and watch-106 `eb7707cd` not listed yet.
- Poll still **4 s / 15 per min** while the job is active. Unsigned `/ai-jobs` **307 /auth**, first **114 ms**, median **216 ms**. `/try` idle **36.3 s**: **0** `/ai-jobs`. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7599816438).
- Heap harvest (`walkthu-heap-104`) EXIT 0 at **3,601 s** / **88** samples. t8 → last: heap **8.07 → 8.08 MB** (**+9,024 B**), DOM **964 → 958** (**−0.12 / min**), net frozen **51**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7599816442) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/162fe2752a41133b16e238b326da0650ae57d9ac/evidence/audit-architecture/watch-107.md

### Watch window 11 close (20:45 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-107). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,160 ms**; cold `/try` **4,515 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **101 ms** this close).
- Heap vs Plot #789 (watch-107): **0 DOM/min** over 60.0 min (EXIT 0, 3,601 s, 88 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7599816442) (mount cost). Do not file a leak.
- Hosting (watch-103): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-102 (**5,160 ms**). Row 6 query numbers from watch-99. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 99–107 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/162fe2752a41133b16e238b326da0650ae57d9ac/evidence/audit-architecture/watch-107.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/ab9be16ecbe68b18ecc18a3b0fb7dbdf089c201d/evidence/audit-architecture/watch-108.md)

## Watch window 12 (24/7, 3-hour slices)

Started 2026-12-10 ~20:45 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-109 (21:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **79 ms**. Leftover latest still watch-103 `d5dd362c` CANCELED (`dpl_vkdCRGQNv87AvTjKNxQ2Ww1pQcta`); watch-104–108 evidence SHAs not listed yet.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.19 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7600301465), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7600301527), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7600301498). Do not close. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/056238847b54723fb91042de2c2efddc860c2bb4/evidence/audit-architecture/watch-109.md

### Cycle 2 / watch-110 (21:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **49 ms**.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7600839994).
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7600840062): jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Leftover `walkthrough` CANCELED on watch-109 `05623884` (`dpl_22XWjFoGH2RhgDUDDeKtPvH22788`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6ddf51e1c95ad41a4ed8fccc2ede473a6130a35f/evidence/audit-architecture/watch-110.md

### Cycle 3 / watch-111 (21:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **582 ms**.
- Carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573 KiB** vs 160×120 **5 KiB**. Home lazy live; cards still 1280 / 300 KiB. Unsigned `/preview` **404 17 B / 740 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7601411675) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7601411666). Leftover `walkthrough` CANCELED on watch-110 `6ddf51e1` (`dpl_FSJpRn4RptDq7VRNTaP9HxcZjDBu`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d6a3098430c13dd2a4a0f9f17d8e80a77a5d7079/evidence/audit-architecture/watch-111.md

### Cycle 4 / watch-112 (22:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest Fast 3G **536 B / 777 ms**.
- Fast 3G + 4× CPU: Home first control **5,195 ms**, cold `/try` **4,531 ms**, Record **3,226 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7601911637). Leftover `walkthrough` CANCELED on watch-111 `d6a30984` (`dpl_f5pmwPMQTEF4zctE4UNG2dWGnMqb`). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/48cbe62516a25e7881c93d5a56a03260073464f9/evidence/audit-architecture/watch-112.md

### Cycle 5 / watch-113 (22:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **294 ms**.
- Hosting $: public prices unchanged vs watch-83/93/103. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7602407858), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7602407694). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data). Leftover `walkthrough` CANCELED on watch-112 `48cbe625` (`dpl_89oaGgzW4Mx4fKwcanX4kgLr57ZK`).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1c3135dbab91c276b91cd36fd90c51e4f6223b3d/evidence/audit-architecture/watch-113.md

### Cycle 6 / watch-114 (22:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **78 ms**. Leftover `walkthrough` CANCELED on watch-113 `1c3135db` (`dpl_9Zd3sGbeudmTewqoBt3XAmjUCHgz`). Last READY still `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **957 → 964** (**0.88 / min**), listeners **811 → 812**, heap **8.36 → 9.40 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7603181666) stays mount cost. 60-min idle sampler still running (`walkthu-heap-114`, harvest ~23:40 UTC). Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/950eeeeea7d2c4e783f165fd3332edf9c2e6f240/evidence/audit-architecture/watch-114.md

### Cycle 7 / watch-115 (23:00 UTC)

- Leftover `walkthrough` (`prj_XXgXRi1bYUyyyK5V0JArnwfO4Gah`) still `live: false`. Latest leftover deploy watch-114 `950eeeee` **CANCELED** (`dpl_HShrUgyoSs1kDxtjySdHmt9gLoZq`, ignored-build-step). Master leftover **CANCELED** (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY still `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7603419532). Nightly `qa-evidence` still BLOCKED; #817 stays closed.
- Heap-114 at **1,172 s**: 9.41 MB / 958 DOM / 811 listeners (flat vs t8). Harvest ~23:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/91f31de13b550d00777761b826d293174a67aa86/evidence/audit-architecture/watch-115.md

### Cycle 8 / watch-116 (23:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **540 ms**. Heap sampler at **2,073 s**: heap **9.41 MB**, DOM **958**, listeners **811** (flat vs t8 idle). Harvest ~23:40 UTC. Leftover latest still watch-114 `950eeeee` CANCELED (`dpl_HShrUgyoSs1kDxtjySdHmt9gLoZq`); watch-115 `91f31de1` not listed yet.
- Search still 100 RPC; miss **2 / 5 ms**. Unsigned `/api/walkthroughs/home?q=test` 307 first **381 ms**, later 292–335 ms, median **326 ms**. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7603854282).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fd6382a97de5cb481fa3f1a4c5769354d3faaf53/evidence/audit-architecture/watch-116.md

### Cycle 9 / watch-117 (23:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **285 ms**. Leftover latest still watch-114 `950eeeee` CANCELED (`dpl_HShrUgyoSs1kDxtjySdHmt9gLoZq`); watch-115 `91f31de1` and watch-116 `fd6382a9` not listed yet.
- Jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Unsigned 307 first **423 ms**, later 308–450 ms, median **327 ms**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7604291436).
- Heap harvest (`walkthu-heap-114`) EXIT 0 at **3,623 s** / **89** samples. t8 → last: heap **9.40 → 9.41 MB** (**+8,960 B**), DOM **964 → 958** (**−0.11 / min**), net frozen **50**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7604291456) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/924004ee62ed1c13fb5429b86dc64adc139fb852/evidence/audit-architecture/watch-117.md

### Watch window 12 close (23:45 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-117). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,195 ms**; cold `/try` **4,531 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **50 ms** this close).
- Heap vs Plot #789 (watch-117): **0 DOM/min** over 60.4 min (EXIT 0, 3,623 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7604291456) (mount cost). Do not file a leak.
- Hosting (watch-113): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-112 (**5,195 ms**). Row 6 query numbers from watch-109. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 109–117 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/924004ee62ed1c13fb5429b86dc64adc139fb852/evidence/audit-architecture/watch-117.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/06e035988849ab269a5f542c0e9c0e345c23abd7/evidence/audit-architecture/watch-118.md)

## Watch window 13 (24/7, 3-hour slices)

Started 2026-12-10 ~23:45 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-119 (00:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **535 ms**. Leftover latest still watch-114 `950eeeee` CANCELED (`dpl_HShrUgyoSs1kDxtjySdHmt9gLoZq`); watch-115–118 evidence SHAs not listed yet.
- Query: unbounded nodes **0.71 ms / 1,200**, media **1.85 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7604734969), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7604734985), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7604734967). Do not close. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0fee742098ca2446f1996ddd8083cd077a7f6af0/evidence/audit-architecture/watch-119.md

### Cycle 2 / watch-120 (00:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **442 ms**. Leftover watch-119 `0fee7420` CANCELED (`dpl_HwqmicQEnPba1ZDrMXLtjwGRMsJD`).
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7605200349).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9a299ad5599763072e8b41794e84877b74b66fba/evidence/audit-architecture/watch-120.md

### Cycle 3 / watch-121 (00:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **406 ms**. Leftover watch-120 `9a299ad5` CANCELED (`dpl_8V7zVNi2zT4k7vrzwyA76Ans68iy`).
- Storage: carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Home `loading="lazy"` live; cards still 1280 / 300 KiB (~3,000 KiB first paint). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7605574310) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7605574317).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a981024cba109259a8159e6513f945940cc9f8fe/evidence/audit-architecture/watch-121.md

### Cycle 4 / watch-122 (01:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, unthrottled TTFB **567 ms**. Leftover watch-121 `a981024c` CANCELED (`dpl_C3TkfPYyJSFRyLeBN4TiqGbNCWJN`).
- Fast 3G + 4× CPU: Home first control **5,196 ms**, cold `/try` **4,522 ms**, Record **3,237 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7605967952). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2f71abbb039cd62dd9f4b3f669e22aeb06c846b0/evidence/audit-architecture/watch-122.md

### Cycle 5 / watch-123 (01:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **339 ms**. Leftover watch-122 `2f71abbb` CANCELED (`dpl_HjpPcEDdNeZEWUqPan1BWaKqocJv`).
- Hosting $: public prices unchanged vs watch-83/93/103/113. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7606368339), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7606368351). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/605077aa21de684b0c58208b06ecab2265b7cfb5/evidence/audit-architecture/watch-123.md

### Cycle 6 / watch-124 (01:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **325 ms**. Leftover watch-123 `605077aa` CANCELED (`dpl_BGeARCcbRRg4cSrWp8nCNrLcXMLG`).
- Memory t8 vs Plot #789: canvas → t8 heap **7.97 → 8.42 MB**, DOM **957 → 964** (**0.88 / min**), net frozen **51**. Not a leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7606926637) stays mount cost. Sampler `walkthu-heap-124` still running (harvest ~02:40). Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/32318b1c4cb0947719741c3e8c2a28bdbe6966fb/evidence/audit-architecture/watch-124.md

### Cycle 7 / watch-125 (02:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **566 ms**. Leftover watch-124 `32318b1c` CANCELED (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`, ignored-build-step). Last READY `956bcf95`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7607152016).
- Heap `walkthu-heap-124` at **1,172 s**: heap **8.43 MB**, DOM **958**, net **51**. Flat vs t8 idle. Harvest ~02:40.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ce06ecb9a44a2b042301264ffc972e9dd146e179/evidence/audit-architecture/watch-125.md

### Cycle 8 / watch-126 (02:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **292 ms**. Leftover latest still watch-124 `32318b1c` CANCELED (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`); watch-125 `ce06ecb9` not listed yet.
- Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **254 ms**, later 60–609 ms, median **274 ms**. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7607514690). Heap-124 at **2,387 s**: **8.43 MB** / DOM **958** / net **51**.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/241c0cb7c0419b86913d6779d3a4e6a2931b6321/evidence/audit-architecture/watch-126.md

### Cycle 9 / watch-127 (02:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **299 ms**. Leftover latest still watch-124 `32318b1c` CANCELED (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`); watch-125/126 not listed yet.
- Jobs still HTTP **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Unsigned 307 first **63 ms**, later 55–443 ms, median **177 ms**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7607949188).
- Heap harvest (`walkthu-heap-124`) EXIT 0 at **3,607 s** / **89** samples. t8 → last: heap **8.42 → 8.43 MB** (**+8,948 B**), DOM **964 → 958** (**−0.12 / min**), net frozen **51**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7607949176) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7c2d5efc06284360a55d6d3d4d7dd97fa7d2d93d/evidence/audit-architecture/watch-127.md

### Watch window 13 close (02:46 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-127). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,196 ms**; cold `/try` **4,522 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **307 ms** this close).
- Heap vs Plot #789 (watch-127): **0 DOM/min** over 60.1 min (EXIT 0, 3,607 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7607949176) (mount cost). Do not file a leak.
- Hosting (watch-123): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-122 (**5,196 ms**). Row 6 query numbers from watch-119. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 119–127 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/7c2d5efc06284360a55d6d3d4d7dd97fa7d2d93d/evidence/audit-architecture/watch-127.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/86921638b4e767df06719fd217e74220c67d1130/evidence/audit-architecture/watch-128.md)

## Watch window 14 (24/7, 3-hour slices)

Started 2026-12-11 ~02:46 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-129 (03:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **330 ms**. Leftover latest still watch-124 `32318b1c` CANCELED (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`); watch-125–128 evidence SHAs not listed yet.
- Query: unbounded nodes **0.65 ms / 1,200**, media **1.91 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **69 ms**, later 301–428 ms, median **360 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7608246555), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7608246531), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7608246567). Do not close. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0e7f2597fb84ad6d3d8d0b30a2f5438577f5bad7/evidence/audit-architecture/watch-129.md

### Cycle 2 / watch-130 (03:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **345 ms**. Leftover latest still watch-124 `32318b1c` CANCELED (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`); watch-125–129 evidence SHAs not listed yet.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7608639932).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fbe186bd3548f72465da39a522d58f80b6d7fbf3/evidence/audit-architecture/watch-130.md

### Cycle 3 / watch-131 (03:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **291 ms**. Leftover watch-130 `fbe186bd` CANCELED (`dpl_7zpHC3C2vkZ4UCvRVRQdLCHm7KnU`).
- Storage: carousel still original / eager. Busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Home `loading="lazy"` live; cards still 1280 / 300 KiB (~3,000 KiB first paint). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7608970260) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7608970264).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c2f1d5e0c98588cd6af75976d7902e81f8f74dfc/evidence/audit-architecture/watch-131.md

### Cycle 4 / watch-132 (04:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, unthrottled TTFB **462 ms**. Leftover watch-131 `c2f1d5e0` CANCELED (`dpl_5KAJN1ewkqN1auoddHFBpnDZBRf7`).
- Fast 3G + 4× CPU: Home first control **5,153 ms**, cold `/try` **4,513 ms**, Record **3,258 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7609356609). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/acdb6fceb07cc932f9d05af8744a1dd8aba4e9e8/evidence/audit-architecture/watch-132.md

### Cycle 5 / watch-133 (04:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **398 ms**. Leftover watch-132 `acdb6fce` CANCELED (`dpl_Cho3ppj9whTk1p4chnKAo3xfSyx2`).
- Hosting $: public prices unchanged vs watch-83/93/103/113/123. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7609718219), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7609718241). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/921c07c4a7c4c88a9a2bed60b1f1582f288f23fc/evidence/audit-architecture/watch-133.md

### Cycle 6 / watch-134 (04:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **287 ms**. Leftover watch-133 `921c07c4` CANCELED (`dpl_43c9BgFt1TQA71s2By4p9VK8hCko`).
- Memory t8 (`walkthu-heap-134`): canvas-ready → 8 min: heap **8.09 → 8.36 MB**, DOM **958 → 964** (**0.75 / min**), listeners **811 → 812**, net frozen **51**. Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7610212628) (mount cost). 60-min harvest ~05:40 UTC. Sampler stays running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fad0ff56a510714f2fad2c1223301dabc8c8b2cf/evidence/audit-architecture/watch-134.md

### Cycle 7 / watch-135 (05:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **268 ms**. Leftover latest watch-133 `921c07c4` CANCELED (`dpl_43c9BgFt1TQA71s2By4p9VK8hCko`); watch-134 `fad0ff56` not listed yet. Last READY `956bcf95`.
- Leftover `walkthrough` still CANCELED on every `qa-evidence` push; `live: false`; `errorLink` Ignore Build. `vercel.json` still `master: true`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7610453428).
- Heap sampler (`walkthu-heap-134`) at **1,202 s**: heap **8.39 MB**, DOM **958**, listeners **811**, net **51**. Flat vs t8 idle.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/694c775c18f301f6ba972720978cea8f5df26c34/evidence/audit-architecture/watch-135.md

### Cycle 8 / watch-136 (05:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **300 ms**. Leftover latest watch-135 `694c775c` CANCELED (`dpl_4XBFDSrqFFfhjeGBV3XsmU6cmSvo`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **250 ms**, later 60–396 ms, median **271 ms**. Client debounce **100 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7610863683). Cheapest: `ilike` or `q` on the RPC.
- Heap sampler (`walkthu-heap-134`) at **2,386 s**: heap **8.39 MB**, DOM **958**, listeners **811**, net **51**. Flat vs t8 idle. Harvest ~05:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d2ad3c4e0509a58be6697da2f3e31c0ab8e40d3f/evidence/audit-architecture/watch-136.md

### Cycle 9 / watch-137 (05:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **47 ms**. Leftover latest watch-135 `694c775c` CANCELED (`dpl_4XBFDSrqFFfhjeGBV3XsmU6cmSvo`); watch-136 `d2ad3c4e` not listed yet. Last READY `956bcf95`.
- Transcription poll still **4,000 ms / 15 HTTP / min** while a job is active. Idle `/try` **36.2 s**: **0** `/ai-jobs`. Unsigned ai-jobs **307 /auth**, first **78 ms**, later 48–271 ms, median **161 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7611267241).
- Heap harvest (`walkthu-heap-134`): **3,630 s / 90 samples**. t8 → last: heap **+20,252 B**, DOM **−6**, listeners **−1**, net frozen **51**. Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7611267257) (mount cost). Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5867d788d0c48d9a5bf5c49eae0937947c930211/evidence/audit-architecture/watch-137.md

### Watch window 14 close (05:46 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-137). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,153 ms**; cold `/try` **4,513 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **259 ms** this close).
- Heap vs Plot #789 (watch-137): **0 DOM/min** over 60.5 min (3,630 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7611267257) (mount cost). Do not file a leak.
- Hosting (watch-133): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-132 (**5,153 ms**). Row 6 query numbers from watch-129. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 129–137 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/5867d788d0c48d9a5bf5c49eae0937947c930211/evidence/audit-architecture/watch-137.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/673ab39675019580759005ae0a77fb3e00f9baad/evidence/audit-architecture/watch-138.md)

## Watch window 15 (24/7, 3-hour slices)

Started 2026-12-11 ~05:46 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-139 (06:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **381 ms**. Leftover latest still watch-135 `694c775c` CANCELED (`dpl_4XBFDSrqFFfhjeGBV3XsmU6cmSvo`); watch-136–138 evidence SHAs not listed yet.
- Query: unbounded nodes **1.32 ms / 1,200**, media **1.87 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **58 ms**, later 59–279 ms, median **70 ms**. Comments: [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7611644773), [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7611644875), [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7611644789). Do not close. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/05d451f4f068cfb9150e2865a8d098e9602043bf/evidence/audit-architecture/watch-139.md

### Cycle 2 / watch-140 (06:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **279 ms**. Leftover latest watch-139 `05d451f4` CANCELED (`dpl_4ECAHtPNoerGZkmUjwXm7xARTY3r`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7612047644).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5777044da7678e9b646dd6d667ef8c3c625b3d1a/evidence/audit-architecture/watch-140.md

### Cycle 3 / watch-141 (06:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **284 ms**. Leftover latest watch-140 `5777044d` CANCELED (`dpl_82bMhqBXDgn4JpKfAWXM7iQ2JLHw`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home cards `loading="lazy"` on master; PDF previews still 1280 px / 300 KiB. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7612406974) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7612406977).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ffc005e8849936df635b619cedea54f87ab9fe20/evidence/audit-architecture/watch-141.md

### Cycle 4 / watch-142 (07:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **297 ms**. Leftover watch-141 `ffc005e8` CANCELED (`dpl_CskooKuhYS78m4F2WUNh1eoEMtaJ`).
- Fast 3G + 4× CPU: Home first control **5,141 ms**, cold `/try` **4,529 ms**, Record **3,254 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7612800224). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c5d18b338b7734a42319d0faeb33aa2fb458c1bb/evidence/audit-architecture/watch-142.md

### Cycle 5 / watch-143 (07:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **275 ms**. Leftover watch-142 `c5d18b33` CANCELED (`dpl_Cu7hYbEGUWpNJZ9QF8Kxz1gqbjfo`).
- Hosting $: public prices unchanged vs watch-83/93/103/113/123/133. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7613190147), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7613190162). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ea6e6a45664580746313663fd5e40f20816f573d/evidence/audit-architecture/watch-143.md

### Cycle 6 / watch-144 (07:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **397 ms**. Leftover watch-143 `ea6e6a45` CANCELED (`dpl_Hch8hNJj5Bkad8SMxXpKA4tvNR3t`).
- Memory t8 (`walkthu-heap-144`): canvas-ready → 8 min: heap **8.07 → 8.42 MB**, DOM **957 → 964** (**0.88 / min**), listeners **811 → 812**, net frozen **51**. Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). 60-min harvest ~08:40 UTC. Sampler stays running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9dd546975b4dbd776ca967fb2e7cb2e4282a5c44/evidence/audit-architecture/watch-144.md

### Cycle 7 / watch-145 (08:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **253 ms**. Leftover `walkthrough` still `live: false`. Latest leftover watch-144 `9dd54697` CANCELED (`dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763). Heap-144 at **1,202 s**: 8.43 MB / 958 DOM / 811 listeners (flat vs t8 idle). Harvest ~08:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/522e02d92234f766adf52df7a5a9d626e7d08084/evidence/audit-architecture/watch-145.md

### Cycle 8 / watch-146 (08:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **270 ms**. Leftover latest listed watch-144 `9dd54697` CANCELED (`dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR`); watch-145 `522e02d9` not listed yet. Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **201** rows / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth** first **238 ms**, later 53–389, median **249 ms**. Client debounce **100 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Heap-144 at **2,382 s**: 8.43 MB / 958 DOM / 811 listeners (flat). Harvest ~08:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e7abecc101b4f6ff0dc6cff705502dba871644ee/evidence/audit-architecture/watch-146.md

### Cycle 9 / watch-147 (08:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **294 ms**. Leftover latest listed watch-144 `9dd54697` CANCELED (`dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR`); watch-145/146 not listed yet. Last READY `956bcf95`.
- Transcription poll still **4,000 ms** / **15 HTTP / min** while a job is active. Idle `/try` **36.2 s**: **0** `/ai-jobs` (22 other requests). Unsigned `/ai-jobs` **307 /auth** first **373 ms**, later 41–505, median **278 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-144` **3,619 s** / **90** samples: t8 → last heap **8.42 → 8.43 MB** (**+8,960 B**), DOM **964 → 958**, listeners **812 → 811**, net frozen **51**. Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767). Sampler exited 0.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5c930fd484235d74ce6745b773eb92f67fa8436d/evidence/audit-architecture/watch-147.md

### Watch window 15 close (08:47 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-147). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,141 ms**; cold `/try` **4,529 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **303 ms** this close).
- Heap vs Plot #789 (watch-147): **0 DOM/min** over 60.3 min (3,619 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7614987647) (mount cost). Do not file a leak.
- Hosting (watch-143): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-142 (**5,141 ms**). Row 6 query numbers from watch-139. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 139–147 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/5c930fd484235d74ce6745b773eb92f67fa8436d/evidence/audit-architecture/watch-147.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/c4b43b6e8f183d184c28215c9ad226992ea3060c/evidence/audit-architecture/watch-148.md)

## Watch window 16 (24/7, 3-hour slices)

Started 2026-12-11 ~08:47 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-149 (09:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **281 ms**. Leftover latest listed watch-144 `9dd54697` CANCELED (`dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR`); watch-145–148 evidence SHAs not listed yet.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.70 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **320 ms**, later 52–278 ms, median **183 ms**. Do not close #803 / #773 / #840. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3a2d33568f809404d4f85c2a259ec4aac35d967b/evidence/audit-architecture/watch-149.md

### Cycle 2 / watch-150 (09:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **246 ms**. Leftover latest watch-149 `3a2d3356` CANCELED (`dpl_cPWcwnjirreaeVoFhnmhAahuVWtW`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4216e9f1bc926149f9e6d6b33af37c1a3004a4f6/evidence/audit-architecture/watch-150.md

### Cycle 3 / watch-151 (09:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **277 ms**. Leftover latest watch-150 `4216e9f1` CANCELED (`dpl_4iKrMkkDFGGTsEHywxMZedgGxUEL`). Last READY `956bcf95`.
- Media: carousel still original / eager. Home cards lazy on master; cards still 1280 / 300 KiB. Busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Unsigned preview 404 **17 B**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c69aee807e413e7e1082dab8d5c39ea8f464f161/evidence/audit-architecture/watch-151.md

### Cycle 4 / watch-152 (10:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest Fast 3G **536 B / 757 ms**. Leftover latest watch-151 `c69aee80` CANCELED (`dpl_H56FGjJzDUUEemCC7fpQQKVJZtVv`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,145 ms**, cold `/try` **4,521 ms**, Record **3,252 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7616785302). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2189054202695b83adfce1ddd70bc4beccfb3b04/evidence/audit-architecture/watch-152.md

### Cycle 5 / watch-153 (10:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **255 ms**. Leftover latest watch-152 `21890542` CANCELED (`dpl_CrDeMcGQ2NjpTcR9eCx6vL9bM9Eb`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-143. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Comments: [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7617255674), [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7617255670). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-59/83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/56a7865cbd91a2e249b83fa609b92c8bf08a33fe/evidence/audit-architecture/watch-153.md

### Cycle 6 / watch-154 (10:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **241 ms**. Leftover latest watch-153 `56a7865c` CANCELED (`dpl_4uVGPwfrXhqacxuqS4eqtXKfoCGB`). Last READY `956bcf95`.
- Memory t8 (`walkthu-heap-154`): canvas-ready → 8 min: heap **8.37 → 9.41 MB**, DOM **958 → 964** (**0.75 / min**), listeners **811 → 812**, net frozen **50**. Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7618019925) (mount cost). 60-min harvest ~11:40 UTC. Sampler stays running. Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8cedbf00f1c7f756ce3b0bd56fe45a7a6ebfb775/evidence/audit-architecture/watch-154.md

### Cycle 7 / watch-155 (11:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **288 ms**. Leftover latest watch-154 `8cedbf00` CANCELED (`dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw`). Last READY `956bcf95`.
- Leftover `walkthrough` still `live: false`; `vercel.json` still `master: true`; Ignore Build still CANCELED. Heap `walkthu-heap-154` at **1,202 s**: heap **9.42 MB**, DOM **958**, net **50**. Flat vs t8 idle. Harvest ~11:40. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7618309533).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/cfd59bef2d0e05b020c44e98c2855948b7221b9b/evidence/audit-architecture/watch-155.md

### Cycle 8 / watch-156 (11:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **268 ms**. Leftover latest listed watch-154 `8cedbf00` CANCELED (`dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw`); watch-155 `cfd59bef` not listed yet. Last READY `956bcf95`.
- Home search: still 100 sequential RPCs, no SQL `q`. 200-walk miss **2** calls / **201** rows / **4 ms**. Unsigned `/api/walkthroughs/home?q=` **307 /auth**, first **256 ms**, later 57–315 ms, median **268 ms**. Heap `walkthu-heap-154` at **2,414 s**: heap **9.42 MB**, DOM **958**, net **50**. Flat vs t8 idle. Harvest ~11:40. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7618770285).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ccedf422867bc34b68ca8daee8f23a577dc01006/evidence/audit-architecture/watch-156.md

### Cycle 9 / watch-157 (11:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **436 ms**. Leftover latest listed watch-154 `8cedbf00` CANCELED (`dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw`). Last READY `956bcf95`.
- Poll still **4 s / 15 per min** while the job is active. Unsigned `/ai-jobs` **307 /auth**, first **268 ms**, later 57–496 ms, median **269 ms**. `/try` idle **36.2 s**: **0** `/ai-jobs`. Heap harvest `walkthu-heap-154` **3,625 s** / **90** samples: t8 → last heap **9.41 → 9.42 MB** (**+8,960 B**), DOM **964 → 958**, listeners **812 → 811**, net frozen **50**. Not Plot #789. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7619226029) or [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7619226072). Sampler exited 0.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/85270cb8db175708cb7a1ff55975e69552b136dc/evidence/audit-architecture/watch-157.md

### Watch window 16 close (11:47 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-157). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,145 ms**; cold `/try` **4,521 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **285 ms** this close).
- Heap vs Plot #789 (watch-157): **0 DOM/min** over 60.4 min (3,625 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7619226072) (mount cost). Do not file a leak.
- Hosting (watch-153): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-152 (**5,145 ms**). Row 6 query numbers from watch-149. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 149–157 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/85270cb8db175708cb7a1ff55975e69552b136dc/evidence/audit-architecture/watch-157.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/d840c3540208b7c600fefff7166bd5d6668d92be/evidence/audit-architecture/watch-158.md)

## Watch window 17 (24/7, 3-hour slices)

Started 2026-12-11 ~11:47 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-159 (12:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **591 ms**. Leftover latest listed watch-154 `8cedbf00` CANCELED (`dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw`); watch-155–158 evidence SHAs not listed yet.
- Query: unbounded nodes **1.98 ms / 1,200**, media **1.87 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **288 ms**, later 44–272 ms, median **164 ms**. Do not close #803 / #773 / #840. Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/67fd9574be343334b5e66cbf7c7c0e3931281760/evidence/audit-architecture/watch-159.md

### Cycle 2 / watch-160 (12:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **293 ms**. Leftover latest watch-159 `67fd9574` CANCELED (`dpl_J7ViPUhPeX5quQ7sK4StyVCyZU8Q`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel — [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7620267457).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6e8ed7ecc8829a514cc16ff677d45f84f980587c/evidence/audit-architecture/watch-160.md

### Cycle 3 / watch-161 (12:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **273 ms**. Leftover latest watch-160 `6e8ed7ec` CANCELED (`dpl_3JJ91a2hCzy8bkpCYH8JfQ9CZivw`). Last READY `956bcf95`.
- Media: carousel still original / eager. Home cards lazy on master; cards still 1280 / 300 KiB. Busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Unsigned preview 404 **17 B**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7620743033) or [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7620743040).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7fccc253e22e56576a21b19843e4a54b6c996209/evidence/audit-architecture/watch-161.md

### Cycle 4 / watch-162 (13:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **424 ms**; Fast 3G transfer **536 B / 765 ms**. Leftover latest watch-161 `7fccc253` CANCELED (`dpl_7kdszsynaUzmMFcRYdvEP6fXkN8S`). Last READY `956bcf95`.
- Fast 3G 4× CPU: Home first control **5,153 ms**, `/try` **4,511 ms**, Record **3,267 ms**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7621290064) or [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7621289960). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/44b4710cc4d600efc7b4054223ded1d559267096/evidence/audit-architecture/watch-162.md

### Cycle 5 / watch-163 (13:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **406 ms**. Leftover latest watch-162 `44b4710c` CANCELED (`dpl_C8jjaemKEJkW7NiMis5jFzo8HqWn`). Last READY `956bcf95`.
- Hosting: variable still **~$2.81/user/mo** (almost all `gpt-transcribe` **$2.70**). Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. Public prices unchanged vs watch-153. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7621793013) or [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7621793040). No #1011 comment.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c2e44a2b9355b709d2ad247b9dcdabcdb9435017/evidence/audit-architecture/watch-163.md

### Cycle 6 / watch-164 (13:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **64 ms**. Leftover latest watch-163 `c2e44a2b` CANCELED (`dpl_F74DF3RpWEBjyHdcx7oX56Qb6K2i`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-164`. Canvas-ready → t8: heap **8.39 → 9.41 MB**, DOM **957 → 964**. Idle 511 s flat **9.42 MB / 958**. Not Plot #789. Do **not** close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7622530193). Harvest ~14:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3fde5422264a7a962430329d4a5a8a0b553a32b4/evidence/audit-architecture/watch-164.md

### Cycle 7 / watch-165 (14:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **353 ms**. Leftover `walkthrough` still `live: false`. Latest leftover watch-164 `3fde5422` CANCELED (`dpl_GWpTGAkG5cd7cNsASpAEEqYyzDoJ`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7622837709). Heap-164 at **1,202 s**: 9.42 MB / 958 DOM / 811 listeners (flat vs t8 idle). Harvest ~14:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2474292686ecfa6513584afd3bbc7f79356b677c/evidence/audit-architecture/watch-165.md

### Cycle 8 / watch-166 (14:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **334 ms**. Leftover latest listed watch-164 `3fde5422` CANCELED (`dpl_GWpTGAkG5cd7cNsASpAEEqYyzDoJ`); watch-165 `24742926` not listed yet. Last READY `956bcf95`. Heap-164 at **2,389 s**: 9.42 MB / 958 DOM (flat vs t8 idle). Harvest ~14:40 UTC.
- Home search still 100 RPC cap; 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=` **307 /auth**, first **58 ms**, later 58–517 ms, median **306 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7623405166).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/088533d4b2b795f05595f7755fceba93da6ec078/evidence/audit-architecture/watch-166.md

### Cycle 9 / watch-167 (14:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **304 ms**. Leftover latest watch-166 `088533d4` CANCELED (`dpl_At3x6zZiqosh7bwiayiKQHt36KTo`). Last READY `956bcf95`.
- Poll still **4 s**; idle `/try` 36.3 s: **0** `/ai-jobs` (22 other). Unsigned 307 first **60 ms**, later 62–472 ms, median **305 ms**. Heap harvest **3,602 s** / **89** samples, t8→last heap **+8,960 B**, DOM **−6**. Not Plot #789. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7623977762) or [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7623977785).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/15833f5a3488b70618f31a47d1c24a499a5b5155/evidence/audit-architecture/watch-167.md

### Watch window 17 close (14:48 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-167). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,153 ms**; cold `/try` **4,511 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **51 ms** this close).
- Heap vs Plot #789 (watch-167): **0 DOM/min** over 60.0 min (3,602 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7623977785) (mount cost). Do not file a leak.
- Hosting (watch-163): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-162 (**5,153 ms**). Row 6 query numbers from watch-159. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 159–167 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/15833f5a3488b70618f31a47d1c24a499a5b5155/evidence/audit-architecture/watch-167.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/1d9e6f128bc84470ef4355321e9eb7cbecffe40a/evidence/audit-architecture/watch-168.md)

## Watch window 18 (24/7, 3-hour slices)

Started 2026-12-11 ~14:48 UTC. Recurring 20 min. First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-169 (15:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **82 ms**. Leftover latest listed watch-167 `15833f5a` CANCELED (`dpl_4RFLTZ1RTK2WGDoE2cWt3AxN8cFf`); watch-168 `1d9e6f12` not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.05 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **473 ms**, later 78–358 ms, median **226 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7624529026) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7624529116) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7624528906). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/df88136103de6006ed2cbcdd82f59ee05773cf5c/evidence/audit-architecture/watch-169.md

### Cycle 2 / watch-170 (15:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **50 ms**. Leftover latest listed watch-169 `df881361` CANCELED (`dpl_9JBvKTbM9Ehwp6kwZJrQ3UYcbbB8`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / **0** `/ai-jobs`. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7625172744) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7625172526).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/43090b4779b777c1bc2a3f27158c4b8f5b3d6d71/evidence/audit-architecture/watch-170.md

### Cycle 3 / watch-171 (15:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **442 ms**. Leftover latest listed watch-170 `43090b47` CANCELED (`dpl_9MELF2ttbub2EU1PQtHhCz1AxRZJ`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home cards still `loading="lazy"` on master; PDF preview still 1280 px / 300 KiB. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7625825943) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7625825940).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7e627abbf665f0fd549594713bd8c710558c717e/evidence/audit-architecture/watch-171.md

### Cycle 4 / watch-172 (16:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest Fast 3G **536 B / 764 ms**. Leftover latest listed watch-171 `7e627abb` CANCELED (`dpl_J7j9GhBSpyeMSHjpFouHtFsUBsnV`). Last READY `956bcf95`.
- Fast 3G 4× CPU: Home first control **5,449 ms** (watch-162 5,153; same live JS, Fast 3G jitter). Cold `/try` **4,527 ms**. Record toggle **3,290 ms**. Home still modulepreloads editor + pdfjs. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7626457014) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7626456987). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6d2a314e800a2ff8d69a6380d2ecadab2cc0d700/evidence/audit-architecture/watch-172.md

### Cycle 5 / watch-173 (16:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **343 ms**. Leftover latest listed watch-172 `6d2a314e` CANCELED (`dpl_ADCm6mYvoujE2M3MpmbDt5xod339`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-163. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Dual-pass still off (**+$12** if on). Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7627008563) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7627008613). No #1011 comment (price confirmation already on watch-83+).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/764369c4912bc9eecafcb953815a52464e76389a/evidence/audit-architecture/watch-173.md

### Cycle 6 / watch-174 (16:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **412 ms**. Leftover latest listed watch-173 `764369c4` CANCELED (`dpl_D1PAYrTYdcoSxn8GHF5FtCWb1fTx`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-174`. Canvas-ready → t8: heap **8.18 → 8.42 MB** (**+0.24 MB**), DOM **957 → 964** (**+7**), listeners **811 → 812**. Not Plot #789. #767 is mount cost of `useFloating` trees. Sampler stays running for 60-min harvest (~17:40 UTC). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7627759705).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/57d9d4e1e99db5f337a91f8389e992060cd7439c/evidence/audit-architecture/watch-174.md

### Cycle 7 / watch-175 (17:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **308 ms**. Leftover latest listed watch-174 `57d9d4e1` CANCELED (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`, ignored-build-step). Last READY `956bcf95`. `vercel.json` still `master: true`. Project `live: false`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7628051426).
- Heap-174 at **1,172 s**: 8.43 MB / 958 DOM / 811 listeners (flat vs t8 idle). Harvest ~17:40 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/aabb46f36bfbff0bb415a36d906508be750827b8/evidence/audit-architecture/watch-175.md

### Cycle 8 / watch-176 (17:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **341 ms**. Leftover latest listed watch-174 `57d9d4e1` CANCELED (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`); watch-175 `aabb46f3` not listed yet. Last READY `956bcf95`.
- Home search still 100 RPC; PGlite 200-walk miss **2 / 4 ms**. Unsigned 307 first **368 ms**, later 62–350 ms, median **338 ms**. Heap-174 at **2,073 s** flat 8.43 MB / 958 DOM. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7628679706).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/85dfbb7bd56609924a8717e2529dcb5f6e3bc1d4/evidence/audit-architecture/watch-176.md

### Cycle 9 / watch-177 (17:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **77 ms**. Leftover latest listed watch-174 `57d9d4e1` CANCELED (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`). Last READY `956bcf95`.
- Poll still **4 s / 15 per min**. `/try` idle **36.3 s**: **0** `/ai-jobs`. Unsigned 307 first **858 ms**, later 42–551 ms, median **317 ms**. Heap harvest **3,613 s / 90 samples**, t8→last heap **+8,960 B**, DOM **−6**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7629403128) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7629403027).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/93616be5d5dc224b144a36c883e9e4b347656331/evidence/audit-architecture/watch-177.md

### Watch window 18 close (17:49 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-177). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,449 ms**; cold `/try` **4,527 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **56 ms** this close).
- Heap vs Plot #789 (watch-177): **0 DOM/min** over 60.2 min (3,613 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7629403027) (mount cost). Do not file a leak.
- Hosting (watch-173): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-172 (**5,449 ms**). Row 6 query numbers from watch-169. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 169–177 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/93616be5d5dc224b144a36c883e9e4b347656331/evidence/audit-architecture/watch-177.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/6e1c30f6ece7d9c26de7be8463d58924659e4b09/evidence/audit-architecture/watch-178.md)

## Watch window 19 (24/7, 3-hour slices)

Started 2026-12-11 ~17:49 UTC. Recurring 20 min (`sub_1836e845-8310-4479-9d6e-0eed9af1a5af`). 3-hour close once (`sub_41bc600c-d716-4924-8bed-449dffd40457`, ~20:49 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-179 (18:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **59 ms**. Leftover latest listed watch-174 `57d9d4e1` CANCELED (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`); watch-175–178 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.32 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **670 ms**, later 61–68 ms, median **65 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7629822106) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7629822167) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7629822100). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/137514a8357f83493f2ede619417879ec460d7f4/evidence/audit-architecture/watch-179.md

### Cycle 2 / watch-180 (18:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-179 `137514a8` CANCELED (`dpl_ES1Ph1SPBee31CWyJPXAADXgL1Lh`).
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7630451120) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7630451140).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/be775e50a608c29b546862cf2f18374da7721cce/evidence/audit-architecture/watch-180.md

### Cycle 3 / watch-181 (18:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-180 `be775e50` CANCELED (`dpl_4vxqMLFBAjNzr57fw5sk7M6msXZH`).
- Media: busy 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / `eager`. Home `loading="lazy"`; PDF preview still 1280 / 300 KiB. Unsigned preview **404 17 B**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7630944663) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7630944662).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ad271e82c643efcf0b83c8e2500ee8440442e535/evidence/audit-architecture/watch-181.md

### Cycle 4 / watch-182 (19:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-181 `ad271e82` CANCELED (`dpl_FsuRWguGnvsfRgrp6QmxGPNUZ3sy`).
- Fast 3G: Home first control **5,139 ms**, `/try` **4,511 ms**, Record **3,260 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 745 ms**. Watch-172 **5,449 ms** was jitter. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7631471834) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7631471828). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d02a87183840ed4e67725a5230fca7644be30501/evidence/audit-architecture/watch-182.md

### Cycle 5 / watch-183 (19:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-182 `d02a8718` CANCELED (`dpl_NjarPA1wbq2DmcyAmU53TDYLBXkJ`).
- Hosting $: public prices unchanged vs watch-173. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Dual-pass off. Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7631965089) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7631965079). No #1011 comment (price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/58aedf2f5d0e0038f312790165e848d1d76dc6e8/evidence/audit-architecture/watch-183.md

### Cycle 6 / watch-184 (19:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-183 `58aedf2f` CANCELED (`dpl_6YMMkRovCJMXUDu49M4DzPmtSuGk`).
- Memory: launched `walkthu-heap-184`. Canvas-ready → t8: heap **7.96 → 8.42 MB** (**+0.46 MB**), DOM **957 → 964** (**+7**). Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7632630224) stays mount cost. 60-min harvest still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e33a4905d24fc6c08f98dffe33fa22cdd22ed978/evidence/audit-architecture/watch-184.md

### Cycle 7 / watch-185 (20:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest watch-184 `e33a4905` CANCELED (`dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE`, ignored-build-step). Last READY `956bcf95`. Heap peek 1,202 s: **8.43 MB / 958 DOM**, t8→peek **+8,960 B / −6 DOM**. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7632912593).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/cd3e93c2ce03cbf500ae4caed9a49ce7e5b47dae/evidence/audit-architecture/watch-185.md

### Cycle 8 / watch-186 (20:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-184 `e33a4905` CANCELED (`dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE`); watch-185 `cd3e93c2` not listed yet.
- Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **308 ms**, later 55–454 ms, median **292 ms**. Heap peek 2,399 s: **8.43 MB / 958 DOM**. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7633521321).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/863f3bb786cb196b91e3e396930a88d441222367/evidence/audit-architecture/watch-186.md

### Cycle 9 / watch-187 (20:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-184 `e33a4905` CANCELED (`dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE`); watch-185/186 not listed yet.
- Poll still **4 s / 15 per min**. `/try` idle 36 s: **0** `/ai-jobs`. Unsigned 307 first **285 ms**, later 54–462 ms, median **296 ms**. Heap harvest 3,618 s / 89 samples: t8→last heap **+8,960 B**, DOM **−6**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7634195043) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7634195083).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a044c421ba4ae006fc584f64c88f128fc7cc987f/evidence/audit-architecture/watch-187.md

### Watch window 19 close (20:49 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-187). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,139 ms**; cold `/try` **4,511 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **327 ms** this close).
- Heap vs Plot #789 (watch-187): **0 DOM/min** over 60.3 min (3,618 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7634195083) (mount cost). Do not file a leak.
- Hosting (watch-183): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI updated watch-182 (**5,139 ms**). Row 6 query numbers from watch-179. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 179–187 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/a044c421ba4ae006fc584f64c88f128fc7cc987f/evidence/audit-architecture/watch-187.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/a986c492f9c5d7ca335ca23cbe198f4dab0bb08c/evidence/audit-architecture/watch-188.md)

## Watch window 20 (24/7, 3-hour slices)

Started 2026-12-11 ~20:49 UTC. Recurring 20 min (`sub_fdfaa21c-0755-4783-8b83-26b3392136ee`). 3-hour close once (`sub_4133ade1-a17b-4dc3-abeb-73e470b69478`, ~23:49 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-189 (21:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **466 ms**. Leftover latest listed watch-184 `e33a4905` CANCELED (`dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE`); watch-185–188 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.99 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **67 ms**, later 97–825 ms, median **214 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7634795833) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7634795773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7634795762). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4adbd13168f2a17119487c4327dfbf46340df7ea/evidence/audit-architecture/watch-189.md

### Cycle 2 / watch-190 (21:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-184 `e33a4905` CANCELED (`dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE`); watch-185–189 not listed yet.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7635344446) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7635344461).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/074f8058440b3567c1b38757242565aecd09bbff/evidence/audit-architecture/watch-190.md

### Cycle 3 / watch-191 (21:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-190 `074f8058` CANCELED (`dpl_4cZ7k8TRi4zyBTrNxdQFj12nhXtt`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets first **2,250 ms**, median **643 ms**; first-page-preview first **473 ms**, median **193 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7635811913) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7635811912).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4357eaf310e73ef0f29b36734e5fc1c16e4de327/evidence/audit-architecture/watch-191.md

### Cycle 4 / watch-192 (22:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-191 `4357eaf3` CANCELED (`dpl_44YuuyiRFyeFeYJuHdjpApv7WjM2`). Last READY `956bcf95`.
- Fast 3G 4× CPU: Home first control **5,150 ms** (watch-182 5,139; same 5,139–5,153 cluster). Cold `/try` **4,515 ms**. Record toggle **3,251 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 766 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7636252536) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7636252558).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bae8334e6c3844ae16e769bac19f7a69eabdf18c/evidence/audit-architecture/watch-192.md

### Cycle 5 / watch-193 (22:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-192 `bae8334e` CANCELED (`dpl_4uERA2Tcmdtbqsh5hv7X4LrdCgZS`). Last READY `956bcf95`.
- Hosting: variable still **~$2.81/user/mo**, almost all STT **$2.70**. Public prices unchanged vs watch-183. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7636807274) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7636807158). No #1011 comment (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6b5f2a9618b2ff0340b1af1d92a42114fe046223/evidence/audit-architecture/watch-193.md

### Cycle 6 / watch-194 (22:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-193 `6b5f2a96` CANCELED (`dpl_CKTqwQM4oc1F66WVoZFX9ZuM7q19`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-194`. Canvas-ready → t8: heap **8.37 → 9.40 MB (+1.03 MB)**, DOM **958 → 964 (+6)**. Idle 511 s: **9.41 MB / 958**. Not Plot #789. Harvest ~23:40 UTC. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7637628184).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3dde77020d982311dc335efe6a8d83a217542360/evidence/audit-architecture/watch-194.md

### Cycle 7 / watch-195 (23:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-194 `3dde7702` CANCELED (`dpl_EWWq6VZWL8dr4DGijy42aijjuZxH`, ignored-build-step). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`.
- Heap peek at **1,202 s**: **9.41 MB / 958 DOM**, t8→peek heap **+8,960 B**, DOM **−6**. Harvest ~23:40 UTC. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7637960252).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6398223753e5e747a275be63e69ede74a078ecdf/evidence/audit-architecture/watch-195.md

### Cycle 8 / watch-196 (23:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-194 `3dde7702` CANCELED (`dpl_EWWq6VZWL8dr4DGijy42aijjuZxH`); watch-195 not listed yet.
- Home search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **305 ms**, later 51–473 ms, median **346 ms**. Heap peek at **2,387 s** flat (9.41 MB / 958). Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7638504890).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d4d9b68bbf8830c495f1c5414ca399ff68c647a9/evidence/audit-architecture/watch-196.md

### Cycle 9 / watch-197 (23:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-194 `3dde7702` CANCELED (`dpl_EWWq6VZWL8dr4DGijy42aijjuZxH`). Watch-195/196 not listed yet.
- Poll still **4 s**; idle `/try` **0** `/ai-jobs`; unsigned 307 first **310 ms**, later 51–326 ms, median **287 ms**. Heap harvest **3,630 s / 90** samples: t8→last heap **+8,960 B**, DOM **−6**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7639118822) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7639118842).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4643997a794559baef56989d056af328e048b912/evidence/audit-architecture/watch-197.md

### Watch window 20 close (23:50 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-197). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,139 ms**; cold `/try` **4,511 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **275 ms** this close).
- Heap vs Plot #789 (watch-197): **0 DOM/min** over 60.5 min (3,630 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7639118842) (mount cost). Do not file a leak.
- Hosting (watch-193): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI still **5,139 ms** (watch-192 **5,150 ms**, same cluster). Row 6 query numbers from watch-189. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 189–197 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/4643997a794559baef56989d056af328e048b912/evidence/audit-architecture/watch-197.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/9845e889fc7175aff44a3f0f540e0db1804d2458/evidence/audit-architecture/watch-198.md)

## Watch window 21 (24/7, 3-hour slices)

Started 2026-12-11 ~23:50 UTC. Recurring 20 min (`sub_bcf43e03-2783-4076-bc70-1ab73e83c0ae`). 3-hour close once (`sub_9c47b267-f706-4924-b597-2263c077ed2d`, ~02:50 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-199 (00:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **325 ms**. Leftover latest listed watch-194 `3dde7702` CANCELED (`dpl_EWWq6VZWL8dr4DGijy42aijjuZxH`); watch-195–198 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.03 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **353 ms**, later 63–323 ms, median **201 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7639430496) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7639430547) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7639430501). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bbc79eff7cd62fbbf57cf17d4557beeccdcece43/evidence/audit-architecture/watch-199.md

### Cycle 2 / watch-200 (00:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-199 `bbc79eff` CANCELED (`dpl_DbqpQj8vuoteMoZiqatmSrBapfCA`); watch-195–198 not listed.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7639891867) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7639891849).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2c8aef3cfc2cd5b6e710d14c88194181304f17a1/evidence/audit-architecture/watch-200.md

### Cycle 3 / watch-201 (00:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-200 `2c8aef3c` CANCELED (`dpl_Ez6Zoo2ceeQy7jyVHMEB4qVzHX6i`).
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home still lazy + 1280 / 300 KiB. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Preview 404 medians **605 ms** / **434 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7640301887) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7640301870).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/decf779a30965b935ab99bbb90043e6fe3d4ec03/evidence/audit-architecture/watch-201.md

### Cycle 4 / watch-202 (01:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-201 `decf779a` CANCELED (`dpl_G1cMY2mQ7y9ti68shbuj8G8dLQn1`).
- Fast 3G 4× CPU: Home first control **5,191 ms**, `/try` **4,529 ms**, Record **3,287 ms**. Manifest transfer **536 B / 769 ms**. Same live JS; do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7640711650) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7640711635). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8d5ff3c56dba0171c529c953d7d7ba2aa33bfee6/evidence/audit-architecture/watch-202.md

### Cycle 5 / watch-203 (01:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-202 `8d5ff3c5` CANCELED (`dpl_C9gb4Tj3AkgPF1FqnE1BQGUNK92t`).
- Hosting: variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Public STT / CF / Supabase flags unchanged vs watch-193. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Functions. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7641113663) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7641113680). No #1011 comment (prices unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fda2c016507dd5761eabaea53f8abc3f8e69f595/evidence/audit-architecture/watch-203.md

### Cycle 6 / watch-204 (01:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-203 `fda2c016` CANCELED (`dpl_HyqB688y6spurxwVcxN8mFoApUZq`).
- Memory: launched `walkthu-heap-204`. Canvas-ready → t8: heap **7.98 → 8.43 MB (+0.45 MB)**, DOM **957 → 964 (+7)**, listeners **+1**. Idle 511 s flat (8.44 MB / 958). Not Plot #789. Sampler stays running (harvest ~02:40 UTC). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7641655453).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/54c6d5e67a78c821640079c8a70ae6f94723d470/evidence/audit-architecture/watch-204.md

### Cycle 7 / watch-205 (02:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-204 `54c6d5e6` CANCELED (`dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA`, ignored-build-step). Watch-195–198 not listed. Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`.
- Heap peek at **1,202 s**: **8.44 MB / 958 DOM**. t8→peek heap **+8,960 B**, DOM **−6**. Sampler alive. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7641867693).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b9e108c1944797dc5cba2976d25095d8b58ff00b/evidence/audit-architecture/watch-205.md

### Cycle 8 / watch-206 (02:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-204 `54c6d5e6` CANCELED (`dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA`); watch-205 not listed yet.
- Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **428 ms**, later 57–442 ms, median **278 ms**. Heap peek **2,103 s**: 8.44 MB / 958 DOM. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7642238741).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3755814d4ba1df1d1af399fe580a62a367d4d1b3/evidence/audit-architecture/watch-206.md

### Cycle 9 / watch-207 (02:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-204 `54c6d5e6` CANCELED (`dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA`); watch-205/206 not listed yet.
- Poll still **4 s**. Idle `/try` 36.3 s: **0** `/ai-jobs`. Unsigned 307 median **299 ms**. Heap harvest **3,600 s / 89** samples: t8→last heap **+8,960 B**, DOM **−6**. Not Plot #789. Sampler exited 0; session left alive. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7642683467) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7642683491).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bc22b748bc39b473892af2de48a4c57da79f3813/evidence/audit-architecture/watch-207.md

### Watch window 21 close (02:50 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed. Last work on close was the recheck (harvest already on watch-207). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,191 ms**; cold `/try` **4,529 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **319 ms** this close).
- Heap vs Plot #789 (watch-207): **0 DOM/min** over 60.0 min (3,600 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7642683491) (mount cost). Do not file a leak.
- Hosting (watch-203): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI **5,191 ms** (watch-202). Row 6 query numbers from watch-199. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 199–207 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/bc22b748bc39b473892af2de48a4c57da79f3813/evidence/audit-architecture/watch-207.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/248a7636d743e230daaa0c85124fafba0f47067d/evidence/audit-architecture/watch-208.md)

## Watch window 22 (24/7, 3-hour slices)

Started 2026-12-12 ~02:50 UTC. Recurring 20 min (`sub_99870ce1-a710-4b5d-b60c-68d4b6500f39`). 3-hour close once (`sub_5afaaec9-e081-4c8c-8042-8a493d4ae1f9`, ~05:50 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-209 (03:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **286 ms**. Leftover latest listed watch-204 `54c6d5e6` CANCELED (`dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA`); watch-205–208 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.98 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **316 ms**, later 57–391 ms, median **343 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7642936957) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7642937013) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7642936948). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a684a1f62a6c132374956c1987d0f6eb07c6f6a7/evidence/audit-architecture/watch-209.md

### Cycle 2 / watch-210 (03:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-204 `54c6d5e6` CANCELED (`dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA`); watch-205–209 not listed.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7643305613) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7643305616).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/57d11d1e17beb4bde74b5149a4f0ba6a3e4fc730/evidence/audit-architecture/watch-210.md

### Cycle 3 / watch-211 (03:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-210 `57d11d1e` CANCELED (`dpl_DBaafzqnVJ1mDtqFawysyzNhXFRe`). Last READY `956bcf95`.
- Storage: camera/library/web pin still store ≈ upload (no Node thumbs). HEIC is JPEG 0.82 before upload. Busy 12 MP encode **2,573,395 B** / 72 ms; 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB (sine 1280×720 = **203 KiB**). Unsigned preview 404 17 B, floor-assets median **490 ms**, first-page-preview median **255 ms**. Carousel still original / eager. Home lazy; signed-out Home **0** walk-card images, favicons **9,233 B**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7643628674) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7643628687).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3ba9ab8e079d5e94e46739a03eef19193762b0a1/evidence/audit-architecture/watch-211.md

### Cycle 4 / watch-212 (04:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-211 `3ba9ab8e` CANCELED (`dpl_2wkoau7Bebw1ZPBcjiXcqyh2Vpf4`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,184 ms**. Cold `/try` **4,532 ms**. Tiny PDF → record toggle **3,235 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G transfer **536 B / 783 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7643958212) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7643958242). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d153ddb17484697a34f85b0196078211fe9317a9/evidence/audit-architecture/watch-212.md

### Cycle 5 / watch-213 (04:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-212 `d153ddb1` CANCELED (`dpl_BrEHdKXniNkWwwrZsftCXxY7Y8qr`). Last READY `956bcf95`.
- Hosting: variable still **~$2.81/user/mo**, almost all STT **$2.70**. Public prices unchanged vs watch-203 (OpenAI **26,951 B**, gpt-transcribe **$0.0045/min**, mini **$0.003**, gpt-6-luna **$0.10 / $0.50**). Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7644281115) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7644281116). No #1011 comment (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1c64d63e9dfae2460a5ab9ba5cbf4c4a1f9442fa/evidence/audit-architecture/watch-213.md

### Cycle 6 / watch-214 (04:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-213 `1c64d63e` CANCELED (`dpl_2UdUAgwFeTLMygkL1u9GyDK6bs1s`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-214`. Canvas-ready → t8: heap **7.81 → 8.03 MB** (**+0.21 MB**), DOM **962 → 964** (**+2**), listeners **808 → 812**. Not Plot #789. #767 is mount cost of `useFloating` trees. Sampler stays running for 60-min harvest (~05:40 UTC). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7644732114).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c262f79e368086c641255f063e615dc8498d2b44/evidence/audit-architecture/watch-214.md

### Cycle 7 / watch-215 (05:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-214 `c262f79e` CANCELED (`dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7`, ignored-build-step). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7644944862).
- Heap peek at **1,232 s**: 8.04 MB / 958 DOM / 811 listeners / net 50. t8→peek heap **+13,016 B**, DOM **−6**. Sampler still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/32307a87745e0b879a459391656489671d3658a9/evidence/audit-architecture/watch-215.md

### Cycle 8 / watch-216 (05:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-214 `c262f79e` CANCELED (`dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7`); watch-215 not listed yet.
- Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **500 ms**, later 50–561 ms, median **269 ms**. Heap peek at **2,411 s** flat (8.04 MB / 958 DOM). Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7645281750).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5ba297d535f66dd69fe6b48f2a82bd428af51ee8/evidence/audit-architecture/watch-216.md

### Cycle 9 / watch-217 (05:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-214 `c262f79e` CANCELED (`dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7`); watch-215–216 not listed yet.
- Poll still **4 s / 15 per min**. `/try` idle 36.4 s: **0** `/ai-jobs`. Unsigned 307 n=6 first **246 ms**, later 50–483 ms, median **150 ms**. Heap harvest **3,626 s / 90** samples: t8→last heap **+13,016 B**, DOM **−6**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7645606914) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7645606915).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/09a315b0b74f3fa70daf0bd0e183c1a599c679b3/evidence/audit-architecture/watch-217.md

### Watch window 22 close (05:51 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-217). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,184 ms**; cold `/try` **4,532 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **248 ms** this close).
- Heap vs Plot #789 (watch-217): **0 DOM/min** over 60.4 min (3,626 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7645606915) (mount cost). Do not file a leak.
- Hosting (watch-213): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI **5,184 ms** (watch-212). Row 6 query numbers from watch-209. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 209–217 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/09a315b0b74f3fa70daf0bd0e183c1a599c679b3/evidence/audit-architecture/watch-217.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/1b5510600407acd376e1703f9ce3b541c40d1162/evidence/audit-architecture/watch-218.md)

## Watch window 23 (24/7, 3-hour slices)

Started 2026-12-12 ~05:51 UTC. Recurring 20 min (`sub_afb43ec9-a5f4-4f97-bfae-7aecea26efb8`). 3-hour close once (`sub_97730167-ac01-455f-81f1-328a50f5f516`, ~08:51 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-219 (06:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **255 ms**. Leftover latest listed still watch-214 `c262f79e` CANCELED (`dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7`); watch-215–218 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.96 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **287 ms**, later 46–272 ms, median **165 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7645900778) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7645900819) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7645900800). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/196823d8667ba8459087a25dacca1638c8155186/evidence/audit-architecture/watch-219.md

### Cycle 2 / watch-220 (06:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-219 `196823d8` CANCELED (`dpl_2EeF8Lk5GHkwAEERVcQ852boZAZV`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7646248898) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7646248878).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/14129929089fe3e1d4726849eab0f65d5c108ac1/evidence/audit-architecture/watch-220.md

### Cycle 3 / watch-221 (06:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-220 `14129929` CANCELED (`dpl_JBJVacj5vPJpBfLWue8DfREX9v9t`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **411 ms**, first-page-preview median **223 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7646552277) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7646552273).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ec875cd9f563722e0c04cb8922590e2b804c01bb/evidence/audit-architecture/watch-221.md

### Cycle 4 / watch-222 (07:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-221 `ec875cd9` CANCELED (`dpl_4oYLgtB77Xoaaonq2gzobeNWuFYm`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,158 ms**. Cold `/try` **4,514 ms**. Tiny PDF → record toggle **3,263 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G transfer **536 B / 765 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7646847074) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7646847136). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9731bba16ef7eccf6f807a22070334843a329615/evidence/audit-architecture/watch-222.md

### Cycle 5 / watch-223 (07:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-222 `9731bba1` CANCELED (`dpl_67EqgCtmeQ5TMmVRqENo2dBEHQri`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-213. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7647157076) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7647157070). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/434bae57c3c87ab4e8574e51b610135599ea03dd/evidence/audit-architecture/watch-223.md

### Cycle 6 / watch-224 (07:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-223 `434bae57` CANCELED (`dpl_52wxDnVHUS2LVjwXHzjg8PghXbTN`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-224`. Canvas-ready → t8: heap **8.02 → 8.38 MB (+0.36 MB)**, DOM **962 → 964 (+2)**, listeners **808 → 812**. Not Plot #789. #767 is mount cost of `useFloating` trees. Sampler stays running for 60-min harvest. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7647600789).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/11de6da7a251a133fd0aa2aa59dbd1c728254b9b/evidence/audit-architecture/watch-224.md

### Cycle 7 / watch-225 (08:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-224 `11de6da7` CANCELED (`dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY`, ignored-build-step). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`.
- Heap peek at **1,232 s**: 8.39 MB / DOM 958; t8→peek heap **+13,056 B**, DOM **−6**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7647787448).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f9bccb09d5075a424437edd2a754f4dd2f9e4573/evidence/audit-architecture/watch-225.md

### Cycle 8 / watch-226 (08:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-224 `11de6da7` CANCELED (`dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY`); watch-225 `f9bccb09` not listed yet. Last READY `956bcf95`.
- Home search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **320 ms**, later 44–250 ms, median **148 ms**. Heap peek at **2,406 s** flat (8.39 MB / 958 DOM). Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7648108916).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a4d2b736db7b03f998046e2725c5d60aec9f077c/evidence/audit-architecture/watch-226.md

### Cycle 9 / watch-227 (08:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-224 `11de6da7` CANCELED (`dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY`); watch-225/226 not listed yet. Last READY `956bcf95`.
- Poll still **4 s**. Idle `/try` **36.2 s**: **0** `/ai-jobs`. Unsigned 307 n=6 first **47 ms**, later 44–276 ms, median **52 ms**. Heap harvest **3,615 s / 90** samples: t8→last heap **+13,056 B**, DOM **−6**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7648590241) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7648590223).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a309bea0bc26ef5c5665eb0fbd6e14ddf6897302/evidence/audit-architecture/watch-227.md

### Watch window 23 close (08:52 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-227). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,158 ms**; cold `/try` **4,514 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **218 ms** this close).
- Heap vs Plot #789 (watch-227): **0 DOM/min** over 60.3 min (3,615 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7648590223) (mount cost). Do not file a leak.
- Hosting (watch-223): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI **5,158 ms** (watch-222). Row 6 query numbers from watch-219. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 219–227 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/a309bea0bc26ef5c5665eb0fbd6e14ddf6897302/evidence/audit-architecture/watch-227.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/c7db4f66fc9ae2f5651d22d4b13ddc8dd2a65dab/evidence/audit-architecture/watch-228.md)

## Watch window 24 (24/7, 3-hour slices)

Started 2026-12-12 ~08:52 UTC. Recurring 20 min (`sub_6c22f07a-843c-47f3-9d04-908eace8a515`). 3-hour close once (`sub_b19b6564-23d8-4d54-9824-776087b97dd5`, ~11:52 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-229 (09:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **235 ms**. Leftover latest listed still watch-224 `11de6da7` CANCELED (`dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY`); watch-225–228 not listed yet. Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.99 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **53 ms**, later 45–252 ms, median **49 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7648779064) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7648779069) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7648779059). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5e7b4f2ca31a9ab26d4d7dd0feeacc4ec10d24bf/evidence/audit-architecture/watch-229.md

### Cycle 2 / watch-230 (09:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-229 `5e7b4f2c` CANCELED (`dpl_3QNxksMzy8z1tim2CFHTCfuEgP2m`). Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7649065497) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7649065500).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/da9c38e7d508e61c101dc09aa5bee8555ac1752d/evidence/audit-architecture/watch-230.md

### Cycle 3 / watch-231 (09:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-230 `da9c38e7` CANCELED (`dpl_Dodcj7W3o4WijTbtgdst2jbUZJZo`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **578 ms**, first-page-preview median **397 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7649313726) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7649313739).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9d2d173ff086d5f7d1c263d89f1b692994a82dfd/evidence/audit-architecture/watch-231.md

### Cycle 4 / watch-232 (10:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-231 `9d2d173f` CANCELED (`dpl_GYZKgZ5fFPSb4HXEU4YshskHrTyY`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,128 ms**, TTFB / DI / load 584 / 1,203 / 4,438. Cold `/try` **4,509 ms**. Record toggle **3,231 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 748 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7649578198) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7649578167).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/99d33afe179ad7c670afdab7aed13c8e78b0a726/evidence/audit-architecture/watch-232.md

### Cycle 5 / watch-233 (10:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-232 `99d33afe` CANCELED (`dpl_7zvperajvj2QbTsZmdKHUDLCcEZ5`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-223. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7649846273) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7649846265). No #1011 comment (price confirmation already on watch-59/83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/85fef8f6ab2aad2cd6af271550b0e992ee2b8147/evidence/audit-architecture/watch-233.md

### Cycle 6 / watch-234 (10:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-233 `85fef8f6` CANCELED (`dpl_8grA4UPVQ6kLXEdGL1gNoJ9XhnNU`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-234`. Canvas-ready → t8: heap 8.08 → 8.42 MB (**+0.34 MB**), DOM 957 → 964 (**+7**), listeners +1, documents 0, net frozen 51. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7650227932) is mount cost. 60-min harvest still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2db0c3e8cb9fc08cfa5defbfba9146419938df0a/evidence/audit-architecture/watch-234.md

### Cycle 7 / watch-235 (11:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-234 `2db0c3e8` CANCELED (`dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt`, Ignore Build). Last READY `956bcf95`. Project `live: false`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7650371670).
- Heap peek at **1,202 s**: 8.42 MB / 958 DOM. t8→peek heap **+9,008 B**, DOM **−6**. Sampler still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/326c1fa75b22f9cf34d1e5da2b0d7d4032b5b5ef/evidence/audit-architecture/watch-235.md

### Cycle 8 / watch-236 (11:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-234 `2db0c3e8` CANCELED (`dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt`); watch-235 `326c1fa7` not listed yet. Last READY `956bcf95`.
- Home search: still **100** sequential RPCs, no SQL `q`. Miss 2 calls / 201 rows / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth** median **243 ms**. Heap peek at **2,405 s**: 8.42 MB / 958 DOM. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7650640930).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/61023955ebe116dc9acfa28a24d137d91dba39d3/evidence/audit-architecture/watch-236.md

### Cycle 9 / watch-237 (11:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-234 `2db0c3e8` CANCELED (`dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt`). Watch-235/236 not listed yet. Last READY `956bcf95`.
- Poll still **4 s / 15 per min**. Idle `/try` 36 s: **0** `/ai-jobs`. Unsigned 307 median **155 ms**. Heap harvest **3,601 s / 89** samples: t8→last heap **+9,008 B**, DOM **−6**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7650929306) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7650929320).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0b36fd7ae24b97ecd45f7f05a3d6b1b75a1e51dc/evidence/audit-architecture/watch-237.md

### Watch window 24 close (11:52 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-237). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,128 ms**; cold `/try` **4,509 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **237 ms** this close).
- Heap vs Plot #789 (watch-237): **0 DOM/min** over 60.0 min (3,601 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7650929320) (mount cost). Do not file a leak.
- Hosting (watch-233): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI **5,128 ms** (watch-232). Row 6 query numbers from watch-229. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 229–237 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/0b36fd7ae24b97ecd45f7f05a3d6b1b75a1e51dc/evidence/audit-architecture/watch-237.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/9b013582bbdfdb4f46432d86436d2c62bcbda070/evidence/audit-architecture/watch-238.md)

## Watch window 25 (24/7, 3-hour slices)

Started 2026-12-12 ~11:52 UTC. Recurring 20 min (`sub_24a68eea-d01f-4529-bbbf-f72617b2be21`). 3-hour close once (`sub_920d0215-bce8-48e5-9f95-6bad795dfd87`, ~14:52 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-239 (12:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **459 ms**. Leftover latest listed watch-238 `9b013582` CANCELED (`dpl_4LS1oSGUpgqDCCj6nBCq4i7HYra5`). Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.45 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **257 ms**, later 51–278 ms, median **259 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7651192925) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7651192820) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7651192813). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6fb00a1327d4892ad44c6b6c6eb911a6f85d6b22/evidence/audit-architecture/watch-239.md

### Cycle 2 / watch-240 (12:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-238 `9b013582` CANCELED (`dpl_4LS1oSGUpgqDCCj6nBCq4i7HYra5`); watch-239 `6fb00a13` not listed yet. Last READY `956bcf95`.
- Realtime: still **one** `.channel(` (`annotation_comments`). Signed-out Home and `/try` 36 s: **0** websockets / **0** frames. Heartbeat **2.4 / min** only after Comments start. Sleep/wake is not a storm (15 s grace). No nodes/presence channel. Poll still **4 s / 15 per min**. `/try` idle **0** `/ai-jobs`. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7651484752) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7651484757).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/dc52a2778267ad7381132c8fb985f3e918849aed/evidence/audit-architecture/watch-240.md

### Cycle 3 / watch-241 (12:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-240 `dc52a277` CANCELED (`dpl_6ybmAuc2ZvP2NZLgmDzPcjnun5zE`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **441 ms**, first-page-preview median **414 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7651749378) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7651749391).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ef555cbc07fb9e777f426bac51e2bb9449e02f73/evidence/audit-architecture/watch-241.md

### Cycle 4 / watch-242 (13:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-241 `ef555cbc` CANCELED (`dpl_EfU5NZmVJeQk8SkPBqn6Hh9Vvf7S`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,119 ms**, TTFB / DI / load 583 / 1,196 / 4,431. Cold `/try` **4,541 ms**. Record toggle **3,275 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 756 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7652026842) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7652026844).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/637794472fb644a0c86ef604ce3603d5df393014/evidence/audit-architecture/watch-242.md

### Cycle 5 / watch-243 (13:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-242 `63779447` CANCELED (`dpl_FC7Dmp5bjnna7GtHuuDgtv5brzzM`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-233. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7652307967) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7652307963). No #1011 comment (price confirmation already on watch-59/83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/919934562f9ec2c41706ac6f9ae3e958952e5d37/evidence/audit-architecture/watch-243.md

### Cycle 6 / watch-244 (13:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-243 `91993456` CANCELED (`dpl_2Nzbzd73U8yCDy4PCn7oBwAUQBep`). Last READY `956bcf95`.
- Memory: launched `walkthu-heap-244`. Canvas-ready → t8: heap 8.33 → 9.40 MB (**+1.07 MB**), DOM 958 → 964 (**+6**), listeners +1, documents 0, net frozen 51. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7652721953) is mount cost. 60-min harvest still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/468bfef5870adcbb6b0b13b8265f451bb90e47e7/evidence/audit-architecture/watch-244.md

### Cycle 7 / watch-245 (14:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-244 `468bfef5` CANCELED (`dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt`, Ignore Build). Last READY `956bcf95`. Project `live: false`. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7652896521).
- Heap peek at **1,233 s**: 9.41 MB / 958 DOM. t8→peek heap **+8,972 B**, DOM **−6**. Sampler still running.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7527db2c821b77208e56f48cf6b6ef0b4d98b156/evidence/audit-architecture/watch-245.md

### Cycle 8 / watch-246 (14:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-244 `468bfef5` CANCELED (`dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt`); watch-245 `7527db2c` not listed yet. Last READY `956bcf95`.
- Home search: still **100** sequential RPCs, no SQL `q`. Miss 2 calls / 201 rows / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth** median **275 ms**. Heap peek at **2,074 s**: 9.41 MB / 958 DOM. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7653172827).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7258faf1f0948cbe9899de71f64fee0c60631132/evidence/audit-architecture/watch-246.md

### Cycle 9 / watch-247 (14:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-244 `468bfef5` CANCELED (`dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt`); watch-245/246 not listed yet. Last READY `956bcf95`.
- Poll still **4 s**; idle `/try` 36.2 s: **0** `/ai-jobs`. Unsigned 307 median **300 ms**. Heap harvest **3,629 s / 89** samples: t8→last heap **+8,972 B**, DOM **−6**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7653475953) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7653475816).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c021be5725b3e0dbd0129dcbd69b340c53eb481d/evidence/audit-architecture/watch-247.md

### Watch window 25 close (14:53 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-247). Master did not move after `d16d60b2`.

- `origin/master` still **`d16d60b2`**. Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control **5,119 ms**; cold `/try` **4,541 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **271 ms** this close).
- Heap vs Plot #789 (watch-247): **0 DOM/min** over 60.5 min (3,629 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7653475816) (mount cost). Do not file a leak.
- Hosting (watch-243): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1020: advisor off PRs + verify concurrency landed. Path-filter and mobile split **not**. Do not close #818 / #772.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 TTI **5,119 ms** (watch-242). Row 6 query numbers from watch-239. Row 10 from #1020. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 239–247 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/c021be5725b3e0dbd0129dcbd69b340c53eb481d/evidence/audit-architecture/watch-247.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/197508482a49defbd1a8e0b5ae0234828bfee2b8/evidence/audit-architecture/watch-248.md)

## Watch window 26 (24/7, 3-hour slices)

Started 2026-12-12 ~14:53 UTC. Recurring 20 min (`sub_9d681f21-86f0-4859-a364-cf9b3d380554`). 3-hour close once (`sub_65f4ecc5-c4a8-46ec-9d1a-836e836b678b`, ~17:53 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-249 (15:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. pdfium still **4,626,775 B**. Manifest **473 B** Function, TTFB **295 ms**. Leftover latest listed watch-248 `19750848` CANCELED (`dpl_F5pTuNvMFwCkP7cQceQZnY212bgV`). Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.18 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **433 ms**, later 63–364 ms, median **324 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7653777270) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7653777265) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7653777309). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/075ca4cd116b7039f380d309945e801e1c573296/evidence/audit-architecture/watch-249.md

### Cycle 2 / watch-250 (15:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-248 `19750848` CANCELED (`dpl_F5pTuNvMFwCkP7cQceQZnY212bgV`); watch-249 `075ca4cd` not listed yet. Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7654174607) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7654174620).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/61c133f2040f753c38455c67b18157e37c6a74b1/evidence/audit-architecture/watch-250.md

### Cycle 3 / watch-251 (15:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-250 `61c133f2` CANCELED (`dpl_47zvmCDQyQrbqW1uCqAG9Eih1sRG`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **450 ms**, first-page-preview median **545 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7654651270) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7654651259).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b5a03763b2a085b8b32b815a3c2ef176ba9ea6c8/evidence/audit-architecture/watch-251.md

### Cycle 4 / watch-252 (16:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-251 `b5a03763` CANCELED (`dpl_4ZcCx8fkeMJu32KFKJQWjs5Ca6i6`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,175 ms**, TTFB / DI / load 583 / 1,315 / 4,447. Cold `/try` **4,520 ms**. Record toggle **3,270 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 771 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7655135151) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7655135150).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5efab48d7f2f2ffff0d9c08f50522342767f6150/evidence/audit-architecture/watch-252.md

### Cycle 5 / watch-253 (16:20 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-252 `5efab48d` CANCELED (`dpl_DZpLkuanhNJegKMKGUv34NwHSDT6`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-243. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7655449175) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7655449189). No #1011 comment (price confirmation already on watch-59/83; no new data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2c19434f915488796e7df6e108f75e5ef64cf914/evidence/audit-architecture/watch-253.md

### Cycle 6 / watch-254 (16:40 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-253 `2c19434f` CANCELED (`dpl_9VxpVkZ1EDB48MPRAap9DviQbUe2`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **957 → 964** (**0.87 / min**), listeners **811 → 812**, heap **8.32 → 9.41 MB** (**+1.09 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7655900852) stays mount cost. 60-min idle sampler still running (`walkthu-heap-254`, harvest ~17:40 UTC). Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1b204e2484d33f82a13b8023b8b2364de99755a6/evidence/audit-architecture/watch-254.md

### Cycle 7 / watch-255 (17:00 UTC)

- `origin/master` still **`d16d60b2`**. Nightly READY of that SHA. Live Pages still `app-B0Zvs1pa.js`. Nothing in #759–#891 to close. Leftover latest listed watch-254 `1b204e24` CANCELED (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Last READY `956bcf95`. Heap peek at **1,202 s**: 9.41 MB / 958 DOM (flat vs t8). Harvest ~17:40 UTC. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7656069663).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2955713374e83b64b57b2ceea5c66f62b1709660/evidence/audit-architecture/watch-255.md

### Cycle 8 / watch-256 (17:20 UTC)

- `origin/master` **moved** to **`611fe5b0`** (#1039 Home tabs). Nightly READY of that SHA (`dpl_DPWEFonYKcFeTkZRBrN9LLziGmuM`). Live Pages now `app-BvuSBtDw.js` (**576 / 171 KiB**). Home still modulepreloads editor + pdfjs. Nothing in #759–#891 to close. Leftover latest listed watch-254 `1b204e24` CANCELED (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`); leftover SHA `611fe5b0` not listed. Last READY `956bcf95`. Heap peek at **2,397 s**: 9.41 MB / 958 DOM (flat vs t8). Harvest ~17:40 UTC.
- Home search still **100** sequential `get_walkthrough_home_summary` RPCs, JS filter, no SQL `q`. 200-walk miss **2 / 5 ms**. Unsigned `/api/walkthroughs/home?q=` **307 /auth** first **58 ms**, later 34–281 ms, median **56 ms**. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7656374661) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7656374659).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3c350adc2f9d3dd59d7af1e2f7a297331fbe1211/evidence/audit-architecture/watch-256.md

### Cycle 9 / watch-257 (17:40 UTC)

- `origin/master` still **`611fe5b0`**. Nightly READY of that SHA. Live Pages still `app-BvuSBtDw.js`. Nothing in #759–#891 to close. Leftover latest listed watch-254 `1b204e24` CANCELED (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Last READY `956bcf95`.
- Poll still **4 s / 15 per min**. `/try` idle **36.2 s**: **0** `/ai-jobs`. Unsigned 307 first **338 ms**, later 58–526 ms, median **215 ms**. Heap harvest (`walkthu-heap-254`) EXIT 0 at **3,617 s** / **89** samples. t8 → last: heap **+8,960 B**, DOM **958** (**−6**), net frozen **51**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7656706104) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7656706114). Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/11c652f31efdc34c5f0b9d31e13057c21f34cce8/evidence/audit-architecture/watch-257.md

### Watch window 26 close (17:53 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-257). Master **moved** `d16d60b2` → `611fe5b0` (#1039) → **`ddd6300d`** (#1040 README). Live JS still `app-BvuSBtDw.js`.

- `origin/master` **`ddd6300d`**. Live Pages still `app-BvuSBtDw.js`. Nightly READY of that SHA (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,175 ms** on previous JS; cold `/try` **4,520 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **276 ms** this close).
- Heap vs Plot #789 (watch-257): **0 DOM/min** over 60.3 min (3,617 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7656706114) (mount cost). Do not file a leak.
- Hosting (watch-253): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1039 removed Home tabs; search loop still 100 RPC. #1040 is README only. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BvuSBtDw.js` **576 / 171**. TTI **5,175 ms** (watch-252, previous JS). Row 6 query numbers from watch-249. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 249–257 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/11c652f31efdc34c5f0b9d31e13057c21f34cce8/evidence/audit-architecture/watch-257.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/b399c3943cf35f4580c75d692dab5964e0c68fa2/evidence/audit-architecture/watch-258.md)

## Watch window 27 (24/7, 3-hour slices)

Started 2026-12-12 ~17:53 UTC. Recurring 20 min (`sub_39c9c745-ffde-41d8-8072-d5ffc90282ea`). 3-hour close once (`sub_f1ca3c54-e40a-48ea-837d-096a3bbf4506`, ~20:53 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-259 (18:00 UTC)

- `origin/master` **moved** to **`7ac3826c`** (#1041 privacy page). Live Pages now `app-BPsm6d87.js`. Nightly latest listed READY still `ddd6300d`. Nothing in #759–#891 to close. Leftover latest listed watch-254 `1b204e24` CANCELED (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.09 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **299 ms**, later 287–445 ms, median **294 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7657004665) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7657004718) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7657004671). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fe42177cf3a2c053c18f92955d759d55001645b0/evidence/audit-architecture/watch-259.md

### Cycle 2 / watch-260 (18:20 UTC)

- `origin/master` **moved** to **`7a03a54a`** (#1043 privacy date). Live Pages now `app-DR9LaSYY.js`. Nightly latest listed READY still `ddd6300d`. Nothing in #759–#891 to close. Leftover latest listed watch-259 `fe42177c` CANCELED (`dpl_ApW6KgoBBVuad6nzYERC6uZzirmN`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7657335349) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7657335341).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2a8ecd5d6e008fab29016d0d6821a0e39b570bf0/evidence/audit-architecture/watch-260.md

### Cycle 3 / watch-261 (18:40 UTC)

- `origin/master` **moved** to **`9aef86ac`** (#1042 auth-link hash). Live Pages still `app-DR9LaSYY.js`. Nightly latest listed READY still `ddd6300d`. Nothing in #759–#891 to close. Leftover latest listed watch-260 `2a8ecd5d` CANCELED (`dpl_BVaijE9kUE5DrFZ2FACRcDaj1hmh`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **660 ms**, first-page-preview median **190 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7657621037) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7657621034).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0af1a2465782283525f010d52fb0d88b6ed20f51/evidence/audit-architecture/watch-261.md

### Cycle 4 / watch-262 (19:00 UTC)

- `origin/master` still **`9aef86ac`**. Nightly latest listed READY still `ddd6300d`. Live Pages still `app-DR9LaSYY.js`. Nothing in #759–#891 to close. Leftover latest listed watch-261 `0af1a246` CANCELED (`dpl_DdqcYkJAQ99v9r3bECce2h7ikfMf`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,176 ms**, TTFB / DI / load 584 / 1,205 / 4,440. Cold `/try` **4,520 ms**. Record toggle **3,245 ms**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 755 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7657925685) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7657925691).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9118fdad9091d9867162e56d75fa3e472a1d3ab2/evidence/audit-architecture/watch-262.md

### Cycle 5 / watch-263 (19:20 UTC)

- `origin/master` still **`9aef86ac`**. Nightly latest listed READY still `ddd6300d`. Live Pages still `app-DR9LaSYY.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-261 `0af1a246` CANCELED (`dpl_DdqcYkJAQ99v9r3bECce2h7ikfMf`); watch-262 `9118fdad` not listed yet. Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-253. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7658222303) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7658222293). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1543b502371929cea10a122928e8fd899c5b4dee/evidence/audit-architecture/watch-263.md

### Cycle 6 / watch-264 (19:40 UTC)

- `origin/master` still **`9aef86ac`**. Nightly latest listed READY still `ddd6300d`. Live Pages still `app-DR9LaSYY.js`. Nothing in #759–#891 to close. Leftover latest listed watch-263 `1543b502` CANCELED (`dpl_8DPi25wVeVbDfZSEKZKEkUgf9vQ9`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **962 → 964** (**0.25 / min**), listeners **808 → 812**, heap **7.79 → 8.07 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7658668870) stays mount cost. 60-min idle sampler still running (`walkthu-heap-264`, harvest ~20:40 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4426bffce1d117ed2cbf712029c3cce6a39cb424/evidence/audit-architecture/watch-264.md

### Cycle 7 / watch-265 (20:00 UTC)

- `origin/master` still **`9aef86ac`**. Nightly latest listed READY still `ddd6300d`. Live Pages still `app-DR9LaSYY.js`. Nothing in #759–#891 to close. Leftover latest listed watch-264 `4426bffc` CANCELED (`dpl_F485m49gxVm8nLBD4LD7dYyybxqC`, ignored-build-step). Last READY `956bcf95`. Current master `9aef86ac` has 0 leftover deploys.
- Heap peek 1,202 s: heap **8.08 MB**, DOM **958**, t8→peek **+8,960 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7658852685).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9df718d3487d1506e85f229d3522044742152c82/evidence/audit-architecture/watch-265.md

### Cycle 8 / watch-266 (20:20 UTC)

- `origin/master` **moved** to **`648fb23a`** (#1046 Home copies Survey Documents list; also `7c2952b2` #1044). Live Pages now `app-BVp-G5_M.js` (**597,094 B / 177,958 B gzip9**). Nightly latest listed READY `7c2952b2`. Nothing in #759–#891 to close. Leftover latest listed still watch-264 `4426bffc` CANCELED. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite miss **2** calls / **201** rows / **5 ms**. Unsigned home `?q=` 307 first **271 ms**, median **154 ms**. #1046 added `loadHomeExtras`; it does not fix the loop. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7659150126) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7659150140).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/09221e2357e3a2c37f00ba72d04b4607d3041605/evidence/audit-architecture/watch-266.md

### Cycle 9 / watch-267 (20:40 UTC)

- `origin/master` **moved** to **`22c24103`** (#1037). Live Pages now `app-DZtEe8-M.js` (**597,094 B / 177,956 B gzip9**). Nightly latest listed READY still `7c2952b2`. Nothing in #759–#891 to close. Leftover latest listed watch-266 `09221e23` CANCELED (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Last READY `956bcf95`.
- Poll still **4 s**. `/try` idle 36.3 s: **0** `/ai-jobs`. Unsigned 307 first **266 ms**, median **156 ms**. Heap harvest **3,613 s / 90 samples**, EXIT 0. t8→last heap **+8,960 B**, DOM **−6** (**0 / min**). Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7659475707) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7659475697).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f816734daf517b2b8670cb0e8071d4b94f86adc8/evidence/audit-architecture/watch-267.md

### Watch window 27 close (20:54 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-267). Master **moved** through #1041–#1046 / #1037 to **`f930af27`** (#1038). Live JS now `app-tod6Q-1O.js`.

- `origin/master` **`f930af27`**. Live Pages `app-tod6Q-1O.js` (**597,154 B / 177,961 B gzip9**). Nightly READY of that SHA (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,176 ms** on `app-DR9LaSYY.js`; cold `/try` **4,520 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **275 ms** this close).
- Heap vs Plot #789 (watch-267): **0 DOM/min** over 60.2 min (3,613 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7659475697) (mount cost). Do not file a leak.
- Hosting (watch-263): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1046 copied Survey Documents list; search loop still 100 RPC. #1038 is controls chrome. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-tod6Q-1O.js` **583 / 174**. TTI **5,176 ms** (watch-262, previous JS). Row 6 query numbers from watch-259. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 259–267 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/f816734daf517b2b8670cb0e8071d4b94f86adc8/evidence/audit-architecture/watch-267.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/930fbb2f2c067280d5d49911c05355ca9bad4935/evidence/audit-architecture/watch-268.md)

## Watch window 28 (24/7, 3-hour slices)

Started 2026-12-12 ~20:54 UTC. Recurring 20 min (`sub_a9ca44a2-2e1d-4b06-9778-e14907df738c`). 3-hour close once (`sub_c4ff5a4c-6812-485a-8a51-1cef3c95d04b`, ~23:54 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-269 (21:00 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-266 `09221e23` CANCELED (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Last READY `956bcf95`.
- Query: unbounded nodes **0.71 ms / 1,200**, media **1.95 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 7 ms**. Unsigned 307 first **295 ms**, later 337–491 ms, median **382 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7659762781) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7659762784) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7659762790). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0446c5459e5668d1691c4c0e34b0dc23ea47afd8/evidence/audit-architecture/watch-269.md

### Cycle 2 / watch-270 (21:20 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-266 `09221e23` CANCELED (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7660165993) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7660166005).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bbf808d2c5435bcbc58296993f2f0a9273470afc/evidence/audit-architecture/watch-270.md

### Cycle 3 / watch-271 (21:40 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-266 `09221e23` CANCELED (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **540 ms**, first-page-preview median **448 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7660467755) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7660467787).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/67eecd3fde6f569f15f7c4d351a315e5a3a3a778/evidence/audit-architecture/watch-271.md

### Cycle 4 / watch-272 (22:00 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-271 `67eecd3f` CANCELED (`dpl_7ZmK5rFCADCsLXBr9gskjiACT993`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,266 ms** (TTFB / DI / load 583 / 1,205 / 4,470). Cold `/try` **4,556 ms**. Record toggle **3,252 ms**. Home still modulepreloads editor (155,522 B / 3,494 ms) + pdfjs (123,879 B / 3,136 ms). ~90 ms above watch-262 on the larger `app-tod6Q-1O.js` transfer (177,510 vs 175,460). Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7660752564) / #759.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/17be1fa62f26a2fe07e811ccad7b8f378761b0f6/evidence/audit-architecture/watch-272.md

### Cycle 5 / watch-273 (22:20 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-272 `17be1fa6` CANCELED (`dpl_8TVbzNzv2WvDSmZF2XqukjKsu4pF`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-263. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7661042220) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7661042216). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/71378d3446bc5d25401618c5b1d09003eb7eeadd/evidence/audit-architecture/watch-273.md

### Cycle 6 / watch-274 (22:40 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-273 `71378d34` CANCELED (`dpl_4cCRLu9RuPayxmjZSSKLCXz4ssk2`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.88 / min**), listeners **811 → 812**, heap **8.28 → 9.42 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7661437889) stays mount cost. 60-min idle sampler still running (`walkthu-heap-274`, harvest ~23:40 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/704c8f796213c859ebc01f7a789d1e42a3d5ba98/evidence/audit-architecture/watch-274.md

### Cycle 7 / watch-275 (23:00 UTC)

- `origin/master` still **`f930af27`**. Nightly READY of that SHA. Live Pages still `app-tod6Q-1O.js`. Nothing in #759–#891 to close. Leftover latest listed watch-274 `704c8f79` CANCELED (`dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX`, ignored-build-step). Last READY `956bcf95`. Current master `f930af27` has 0 leftover deploys.
- Heap peek 1,202 s: heap **9.43 MB**, DOM **959**, t8→peek **+8,940 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7661610969).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4d1d8287a1676ad6a11347f6db8567087473170a/evidence/audit-architecture/watch-275.md

### Cycle 8 / watch-276 (23:20 UTC)

- `origin/master` **moved** to **`e3d5943d`** (#1047; also `b4180af8` #1051). Live Pages now `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY `b4180af8`. Nothing in #759–#891 to close. Leftover latest listed still watch-274 `704c8f79` CANCELED. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite miss **2** calls / **201** rows / **5 ms**. Unsigned home `?q=` 200 first **66 ms**, median **66 ms**. `/api/walkthroughs/home?q=` 307 first **292 ms**, median **300 ms**. #1047 / #1051 do not fix the loop. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7661889480) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7661889488).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7edce48f9c70bb064bc9e40fddd94e7b3a8efef5/evidence/audit-architecture/watch-276.md

### Cycle 9 / watch-277 (23:40 UTC)

- `origin/master` still **`e3d5943d`**. Live Pages still `app-BgyHRw60.js`. Nightly latest listed READY still `b4180af8`. Nothing in #759–#891 to close. Leftover latest listed watch-274 `704c8f79` CANCELED (`dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX`). Last READY `956bcf95`.
- Poll still **4 s**. `/try` idle 36.2 s: **0** `/ai-jobs`. Unsigned 307 first **286 ms**, median **173 ms**. Heap harvest **3,609 s / 89 samples**, EXIT 0. t8→last heap **+8,940 B**, DOM **−6** (**0 / min**). Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7662240539) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7662240547).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/65c89899f7d266d8db327775d6bca36292984cad/evidence/audit-architecture/watch-277.md

### Watch window 28 close (23:55 UTC)

3-hour slice ended. Recurring cycle + 3h timers unsubscribed (3h already fired). Last work on close was the recheck (harvest already on watch-277). Master **moved** through #1038 / #1051 to **`e3d5943d`** (#1047). Live JS now `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,266 ms** on `app-tod6Q-1O.js`; cold `/try` **4,556 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **245 ms** this close).
- Heap vs Plot #789 (watch-277): **0 DOM/min** over 60.1 min (3,609 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7662240547) (mount cost). Do not file a leak.
- Hosting (watch-273): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- #1051 is Projects/Templates sizes; search loop still 100 RPC. #1047 holds `/auth` button space. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,266 ms** (watch-272, previous JS). Row 6 query numbers from watch-269. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 269–277 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/65c89899f7d266d8db327775d6bca36292984cad/evidence/audit-architecture/watch-277.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/4ab2845b25b50670b39bdd742346904a934723ee/evidence/audit-architecture/watch-278.md)

## Watch window 29 (24/7, 3-hour slices)

Started 2026-12-12 ~23:55 UTC. Recurring 20 min (`sub_6a51b3af-7303-45ff-b12b-0b7732001f11`). 3-hour close once (`sub_939afdbe-6395-4803-bcae-23ed7b76d889`, ~02:55 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-279 (00:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-278 `4ab2845b` CANCELED (`dpl_BLVP8cVrLHut46iCdhNdNuaEY27Y`). Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.24 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **302 ms**, later 237–292 ms, median **283 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7662441077) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7662441090) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7662441085). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/52bdf215ee25ae280e37cc97c747699968434e6c/evidence/audit-architecture/watch-279.md

### Cycle 2 / watch-280 (00:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-278 `4ab2845b` CANCELED (`dpl_BLVP8cVrLHut46iCdhNdNuaEY27Y`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7662737855) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7662737823).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5bf7a2b6273d481cfd2162d6d5f551322d62b015/evidence/audit-architecture/watch-280.md

### Cycle 3 / watch-281 (00:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-280 `5bf7a2b6` CANCELED (`dpl_2Z5JsBkVMSwQrUr6wJG2LsPE62wp`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **460 ms**, first-page-preview median **495 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7662996017) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7662996018).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/90a26041e1edd719c959ab29b3773b51b6206435/evidence/audit-architecture/watch-281.md

### Cycle 4 / watch-282 (01:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-281 `90a26041` CANCELED (`dpl_DXZpMmuX9pUX1WKtVJ6hnWUiwgeJ`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,190 ms** (TTFB / DI / load 583 / 1,204 / 4,451). Cold `/try` **4,542 ms**. Record toggle **3,243 ms**. Home still modulepreloads editor (155,593 B / 3,489 ms) + pdfjs (123,820 B / 3,132 ms). ~76 ms below watch-272 on the previous JS. Manifest Fast 3G **536 B / 751 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7663267400) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7663267384).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/034c98a375323d2f3a4c35b190a009e86890ed2f/evidence/audit-architecture/watch-282.md

### Cycle 5 / watch-283 (01:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-282 `034c98a3` CANCELED (`dpl_FkeJinqMTgGrqC6HrcYQ4hh1AyVH`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-273. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7663532968) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7663532982). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/67c1f31b7a65e1900172fa43eabb194a39796a33/evidence/audit-architecture/watch-283.md

### Cycle 6 / watch-284 (01:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-283 `67c1f31b` CANCELED (`dpl_psminu9LUX7CbGAJTbWmM64DBvRc`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.88 / min**), listeners **811 → 812**, heap **7.98 → 8.40 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7663910362) stays mount cost. 60-min idle sampler still running (`walkthu-heap-284`, harvest ~02:40 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/565a928b3e224ba98083bf47a1dac6d0453a6707/evidence/audit-architecture/watch-284.md

### Cycle 7 / watch-285 (02:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-284 `565a928b` CANCELED (`dpl_BRAZxgNXQKUChc87qDm2s2G9ytAN`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Heap peek 1,232 s: heap **8.42 MB**, DOM **959**, t8→peek **+13,820 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7664058083).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3adbd614e5cf3dc6b83353dac937050ed247d8a7/evidence/audit-architecture/watch-285.md

### Cycle 8 / watch-286 (02:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-284 `565a928b` CANCELED. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite miss **2** calls / **201** rows / **5 ms**. Unsigned home `?q=` 200 first **226 ms**, median **57 ms**. `/api/walkthroughs/home?q=` 307 first **263 ms**, median **261 ms**. #1047 / #1051 do not fix the loop. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7664304641) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7664304634).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0c165e27fd8c7632fd866ea58dcae00613ff9aaf/evidence/audit-architecture/watch-286.md

### Cycle 9 / watch-287 (02:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-284 `565a928b` CANCELED (`dpl_BRAZxgNXQKUChc87qDm2s2G9ytAN`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000**. `/try` idle 36.2 s: **0** `/ai-jobs` (22 other). Unsigned 307 n=6 first **296 ms**, later 44–446 ms, median **178 ms**. Heap `/try` net frozen **51** over 60.3 min. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7664612566).
- Heap vs Plot #789 (watch-287 harvest): **0 DOM/min** over 60.3 min (3,620 s, 90 samples). t8→last heap **+13,820 B**, DOM **−6**. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7664612576) (mount cost). Do not file a leak.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/40af52f2ff33ea1d108799e6625138f40ab246f1/evidence/audit-architecture/watch-287.md

### Watch window 29 close (02:55 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-287). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,190 ms** on `app-BgyHRw60.js`; cold `/try` **4,542 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **265 ms** this close).
- Heap vs Plot #789 (watch-287): **0 DOM/min** over 60.3 min (3,620 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7664612576) (mount cost). Do not file a leak.
- Hosting (watch-283): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,190 ms** (watch-282). Row 6 query numbers from watch-279. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 279–287 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/40af52f2ff33ea1d108799e6625138f40ab246f1/evidence/audit-architecture/watch-287.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/7cfa8f551008a3abc941bbdb581d42e74b4511ac/evidence/audit-architecture/watch-288.md)

## Watch window 30 (24/7, 3-hour slices)

Started 2026-12-13 ~02:55 UTC. Recurring 20 min (`sub_8f0f96f6-5786-437c-a08b-08274d9c10a3`). 3-hour close once (`sub_79ec271a-b4ab-4c6f-b61e-1d58b27ff002`, ~05:55 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-289 (03:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-288 `7cfa8f55` CANCELED (`dpl_3VZnriL3dx4WsfqPMwAswvEdAh13`). Last READY `956bcf95`.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.06 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **296 ms**, later 40–397 ms, median **181 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7664802974) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7664802993) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7664802943). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2c4693f8aee124e8c82b22ac50b7624c71b64b9f/evidence/audit-architecture/watch-289.md

### Cycle 2 / watch-290 (03:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-288 `7cfa8f55` CANCELED (`dpl_3VZnriL3dx4WsfqPMwAswvEdAh13`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7665073495) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7665073478).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8df35195d45888acd96d1c7f71343e49ece80084/evidence/audit-architecture/watch-290.md

### Cycle 3 / watch-291 (03:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-290 `8df35195` CANCELED (`dpl_5E9dSMKVw8ai8rLZvP8p8mYW6STr`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **467 ms**, first-page-preview median **404 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7665308093) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7665308079).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9e306c8385325726af99ec8cb7cb3cf15ca662eb/evidence/audit-architecture/watch-291.md

### Cycle 4 / watch-292 (04:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-291 `9e306c83` CANCELED (`dpl_538ucMBEq3egjCjc1eHRKBuEcETd`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,222 ms** (TTFB / DI / load 610 / 1,236 / 4,488). Cold `/try` **4,553 ms**. Record toggle **3,257 ms**. Home still modulepreloads editor (155,593 B / 3,492 ms) + pdfjs (123,820 B / 3,157 ms). ~32 ms above watch-282 on the same JS. Manifest Fast 3G **536 B / 762 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7665551893) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7665551870).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a88c7d66e73aaf5986d9a50b02e8b12b3976be04/evidence/audit-architecture/watch-292.md

### Cycle 5 / watch-293 (04:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-291 `9e306c83` CANCELED (`dpl_538ucMBEq3egjCjc1eHRKBuEcETd`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-283. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7665814761) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7665814777). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3e1240ef2fca4cb698035ed8fbf8ad920585f1a3/evidence/audit-architecture/watch-293.md

### Cycle 6 / watch-294 (04:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-293 `3e1240ef` CANCELED (`dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **963 → 965** (**0.25 / min**), listeners **808 → 812**, heap **7.97 → 8.39 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7666199796) stays mount cost. 60-min idle sampler still running (`walkthu-heap-294`, harvest ~05:40 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ffbeb9789e1aa9c049807f038fda8a263c97af57/evidence/audit-architecture/watch-294.md

### Cycle 7 / watch-295 (05:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-293 `3e1240ef` CANCELED (`dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-294 `ffbeb978` not listed yet.
- Heap peek 1,232 s: heap **8.41 MB**, DOM **959**, t8→peek **+13,032 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7666357875).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9a610323cd928498dc8bea83d421982e47c71c97/evidence/audit-architecture/watch-295.md

### Cycle 8 / watch-296 (05:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-293 `3e1240ef` CANCELED. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite miss **2** calls / **201** rows / **5 ms**. Unsigned home `?q=` 200 first **43 ms**, median **36 ms**. `/api/walkthroughs/home?q=` 307 first **259 ms**, median **250 ms**. #1047 / #1051 do not fix the loop. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7666632365) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7666632379).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e7e0fa277d759d670391d71904c8b8ebcda1078c/evidence/audit-architecture/watch-296.md

### Cycle 9 / watch-297 (05:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-293 `3e1240ef` CANCELED (`dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000**. `/try` idle 36.2 s: **0** `/ai-jobs` (22 other). Unsigned 307 n=6 first **337 ms**, later 48–332 ms, median **246 ms**. Heap `/try` net frozen **51** over 60.2 min. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7666895316).
- Heap vs Plot #789 (watch-297 harvest): **0 DOM/min** over 60.2 min (3,612 s, 90 samples). t8→last heap **+13,032 B**, DOM **−6**. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7666895318) (mount cost). Do not file a leak.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2897a5ccbebe00945f143e62c39280983afd4417/evidence/audit-architecture/watch-297.md

### Watch window 30 close (05:55 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-297). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,222 ms** on `app-BgyHRw60.js`; cold `/try` **4,553 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **217 ms** this close).
- Heap vs Plot #789 (watch-297): **0 DOM/min** over 60.2 min (3,612 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7666895318) (mount cost). Do not file a leak.
- Hosting (watch-293): variable **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,222 ms** (watch-292). Row 6 query numbers from watch-289. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 289–297 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/2897a5ccbebe00945f143e62c39280983afd4417/evidence/audit-architecture/watch-297.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/72b2acf700f78665007659b2db1cd49f7bd8426f/evidence/audit-architecture/watch-298.md)

## Watch window 31 (24/7, 3-hour slices)

Started 2026-12-13 ~05:55 UTC. Recurring 20 min (`sub_2225e6e3-49c0-454e-b3c9-fba1271d9e05`). 3-hour close once (`sub_38be7f51-13ea-47aa-848e-a7509daad4b8`, ~08:55 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-299 (06:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-293 `3e1240ef` CANCELED (`dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD`). Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.96 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **283 ms**, later 44–304 ms, median **259 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7667106918) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7667106911) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7667106917). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/882afb865a40bcd93e4a2d333d45ebef33a4403e/evidence/audit-architecture/watch-299.md

### Cycle 2 / watch-300 (06:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-293 `3e1240ef` CANCELED (`dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s. Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7667370686) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7667370683).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b2e454376d7a32dd35145b7e632c331281b65c3d/evidence/audit-architecture/watch-300.md

### Cycle 3 / watch-301 (06:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed this tick `b2e45437` CANCELED (`dpl_9Ct2TGzJMmUNYFf9Hof5GHuS8DTn`). Last READY `956bcf95`.
- Media: busy 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel still original / eager. Home lazy live; PDF preview still **1280 px / 300 KiB**. Unsigned preview 404 17 B: floor-assets median **402 ms**, first-page-preview median **136 ms**. Signed-out Home walk-card bytes **0** (favicons **9,233 B**). Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7667612140) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7667612146).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/55e1f4ab6dad48f47ccdc3d99e45fef1d44d32ef/evidence/audit-architecture/watch-301.md

### Cycle 4 / watch-302 (07:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed this tick `55e1f4ab` CANCELED (`dpl_35WoLyPbs7MPcZmtLiN9YthufqGT`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,161 ms** (TTFB / DI / load 582 / 1,204 / 4,428). Cold `/try` **4,537 ms**. Record toggle **3,241 ms**. Home still modulepreloads editor (155,522 B / 3,481 ms) + pdfjs (123,803 B / 3,123 ms). ~61 ms below watch-292 on the same JS. Manifest Fast 3G **536 B / 743 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7667856451) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7667856439). Top-15 row 2 TTI updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fa1d27e3b5583050ebe2692c9848d25766fb1ddb/evidence/audit-architecture/watch-302.md

### Cycle 5 / watch-303 (07:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-301 `55e1f4ab` CANCELED (`dpl_35WoLyPbs7MPcZmtLiN9YthufqGT`). Watch-302 `fa1d27e3` not listed. Last READY `956bcf95`.
- Hosting $: public STT unchanged (`gpt-transcribe` **$0.0045/min**). Variable still **~$2.81/user/mo** on the code path (notes hold **$0.10 / $0.50**), almost all STT **$2.70**. Public `gpt-6-luna` Standard is now **$0.05 / $0.25** → notes **~$0.055**, variable **~$2.76**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7668106473) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7668106477). No #1011 comment (STT price unchanged).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6fc825292171c26b5c385516e38b49f43a624303/evidence/audit-architecture/watch-303.md

### Cycle 6 / watch-304 (07:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed this tick `6fc82529` CANCELED (`dpl_DWKnpvYc4ibPojiVBYauHxp2Vq9D`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.875 / min**), listeners **811 → 812**, heap **7.99 → 8.43 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7668463856) stays mount cost. 60-min idle sampler still running (`walkthu-heap-304`, harvest ~08:40 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f0a4734676dc2a713f7bccef020f4a06484e5d15/evidence/audit-architecture/watch-304.md

### Cycle 7 / watch-305 (08:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-303 `6fc82529` CANCELED (`dpl_DWKnpvYc4ibPojiVBYauHxp2Vq9D`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-304 `f0a47346` not listed yet.
- Heap peek 1,172 s: heap **8.44 MB**, DOM **959**, t8→peek **+8,972 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7668603638).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4daa8d0181659bafd7f8189bda3cca996dd0991c/evidence/audit-architecture/watch-305.md

### Cycle 8 / watch-306 (08:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-303 `6fc82529` CANCELED. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite miss **2** calls / **201** rows / **5 ms**. Unsigned home `?q=` 200 first **42 ms**, median **39 ms**. `/api/walkthroughs/home?q=` 307 first **311 ms**, median **251 ms**. #1047 / #1051 do not fix the loop. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7668862616) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7668862622).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b05f56b8ef537231b95b97956706944986b3234c/evidence/audit-architecture/watch-306.md

### Cycle 9 / watch-307 (08:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-303 `6fc82529` CANCELED (`dpl_DWKnpvYc4ibPojiVBYauHxp2Vq9D`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000**. `/try` idle 36.2 s: **0** `/ai-jobs` (22 other). Unsigned 307 n=6 first **46 ms**, later 51–286 ms, median **219 ms**. Heap `/try` net frozen **51** over 60.3 min. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7669134710).
- Heap vs Plot #789 (watch-307 harvest): **0 DOM/min** over 60.3 min (3,618 s, 90 samples). t8→last heap **+8,972 B**, DOM **−6**. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7669134711) (mount cost). Do not file a leak.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9862971921700417da68ce8a6aa1e766eccc28b8/evidence/audit-architecture/watch-307.md

### Watch window 31 close (08:57 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-307). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,161 ms** on `app-BgyHRw60.js`; cold `/try` **4,537 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **257 ms** this close).
- Heap vs Plot #789 (watch-307): **0 DOM/min** over 60.3 min (3,618 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7669134711) (mount cost). Do not file a leak.
- Hosting (watch-303): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,161 ms** (watch-302). Row 6 query numbers from watch-299. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 299–307 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/9862971921700417da68ce8a6aa1e766eccc28b8/evidence/audit-architecture/watch-307.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/e637412ddbdf33c1b4f8993c9563268e65eadd28/evidence/audit-architecture/watch-308.md)

## Watch window 32 (24/7, 3-hour slices)

Started 2026-12-13 ~08:57 UTC. Recurring 20 min (`sub_6b1130fd-a78c-43da-aa5d-1943971b8998`). 3-hour close once (`sub_a0c6b609-a9ad-4e75-a4cb-b7447808e143`, ~11:57 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-309 (09:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.70 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **247 ms**, later 44–251 ms, median later **58 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7669390193) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7669390189) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7669390192). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/febf6282b41945da01c72a0365b65a5a5e7feb39/evidence/audit-architecture/watch-309.md

### Cycle 2 / watch-310 (09:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`. Watch-309 `febf6282` not listed yet.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s (22 HTTP; `/try` **0** `/ai-jobs`). Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7669672454) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7669672451).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b2994ef9a41cf50e59a34d17fd038eb86bc11327/evidence/audit-architecture/watch-310.md

### Cycle 3 / watch-311 (09:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`. Watch-309/310 not listed yet.
- Media: carousel originals / eager. Home lazy on `origin/master` (`walkthrough-thumbnail.tsx:595`); cards still 1280 / 300 KiB. 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB**. Unsigned preview 404 17 B: floor-assets median **158 ms**, first-page-preview median **126 ms**. Signed-out Home walk-card bytes **0**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7669922321) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7669922318).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/96f62b0b39c1b60453c1f224669162161711d878/evidence/audit-architecture/watch-311.md

### Cycle 4 / watch-312 (10:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,163 ms** (TTFB/DI/load 583 / 1,316 / 4,426). Cold `/try` **4,529 ms**. Record **3,262 ms**. App Fast 3G **178,484 B**. Manifest Fast 3G **536 B / 759 ms**. +2 ms vs watch-302 on the same JS. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7670186230) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7670186205). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0f79a086dfdcbea047b3425d87563f80cb37e4b9/evidence/audit-architecture/watch-312.md

### Cycle 5 / watch-313 (10:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`.
- Hosting $: public STT unchanged (`gpt-transcribe` **$0.0045/min**). Variable still **~$2.81/user/mo** on the code path (notes hold **$0.10 / $0.50**), almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25** → notes **~$0.055**, variable **~$2.76**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7670454949) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7670454962). No #1011 comment (STT price unchanged). OpenAI **26,951 B**, CF **282,187 B**, Supabase **411,126 B** (all same as watch-303).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5fc6530a88b0ba6bff0a14bf5aae29fc2af2e00e/evidence/audit-architecture/watch-313.md

### Cycle 6 / watch-314 (10:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-308 close `e637412d` CANCELED (`dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm`). Last READY `956bcf95`.
- Memory t8: canvas **7.70 MB / 959 DOM / 811 listeners** → t8 **8.04 MB / 965 / 812** (DOM **+6** = **0.75/min**, heap **+0.34 MB**). Idle 511 s: DOM **959**. Not Plot #789. Sampler `walkthu-heap-314` still running (harvest ~11:40). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7670837554) (mount cost). Do not file a leak.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2b8ee3c6a016c7dbf34da79050930f4992930d92/evidence/audit-architecture/watch-314.md

### Cycle 7 / watch-315 (11:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-314 `2b8ee3c6` CANCELED (`dpl_9g5WX131KT5vorHXvEei5rttxkmE`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-309–313 not listed (Vercel coalesced).
- Heap peek 1,172 s: heap **8.05 MB**, DOM **959**, t8→peek **+9,000 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7670988622).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5e0edba7031681722a001ae7e4a9c93dc8e2ea84/evidence/audit-architecture/watch-315.md

### Cycle 8 / watch-316 (11:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads editor + pdfjs. Nothing in #759–#891 to close.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **201** rows / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **350 ms**, later 45–370 ms, median **204 ms**. SPA `/?q=foo` 200 first **56 ms**, later median **52 ms**. Heap peek **2,112 s**: 8.05 MB / 959 DOM / 811 listeners (flat vs t8). Leftover latest still watch-314 `2b8ee3c6` CANCELED. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7671257630) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7671257647).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/af230cef39d72a6d608bcd8225044cd1c76fea42/evidence/audit-architecture/watch-316.md

### Cycle 9 / watch-317 (11:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close.
- Poll still **4 s**; idle `/try` **36.2 s**: **0** `/ai-jobs` (22 other requests); unsigned 307 first **401 ms**, later 36–297 ms, median **56 ms**. Heap harvest **3,614 s / 90** samples: t8→last heap **+9,000 B**, DOM **−6**, net frozen **51**. Not Plot #789. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7671546279) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7671546282).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/735bab0b2ee49c9536901edbb283984dd5788894/evidence/audit-architecture/watch-317.md

### Watch window 32 close (11:58 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-317). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,163 ms** on `app-BgyHRw60.js`; cold `/try` **4,529 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **207 ms** this close).
- Heap vs Plot #789 (watch-317): **0 DOM/min** over 60.2 min (3,614 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7671546282) (mount cost). Do not file a leak.
- Hosting (watch-313): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,163 ms** (watch-312). Row 6 query numbers from watch-309. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 309–317 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/735bab0b2ee49c9536901edbb283984dd5788894/evidence/audit-architecture/watch-317.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/6b376543dbc64a6d7967e2f67e06765a8c63b66a/evidence/audit-architecture/watch-318.md)

## Watch window 33 (24/7, 3-hour slices)

Started 2026-12-13 ~11:58 UTC. Recurring 20 min (`sub_9b018cd2-4a2f-4bed-843f-f4022c73599f`). 3-hour close once (`sub_af605a15-67a5-4807-94fa-fed3d83e094b`, ~14:58 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-319 (12:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-318 close `6b376543` CANCELED (`dpl_DUDVVXaZMttSfnLe8B58NsYQvFEQ`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.88 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **260 ms**, later 240–325 ms, median later **249 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7671799813) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7671799844) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7671799822). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/60c7e47ffa21cac0b37c8c6b3c070f10dc045bab/evidence/audit-architecture/watch-319.md

### Cycle 2 / watch-320 (12:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-318 close `6b376543` CANCELED (`dpl_DUDVVXaZMttSfnLe8B58NsYQvFEQ`). Last READY `956bcf95`. Watch-319 `60c7e47f` not listed yet.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s (22 HTTP; `/try` **0** `/ai-jobs`). Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7672098117) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7672098122).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/12b0e56b27df908594a2d0340f3322e4c3efe210/evidence/audit-architecture/watch-320.md

### Cycle 3 / watch-321 (12:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-320 `12b0e56b` CANCELED (`dpl_2L8HHihQXxcSMwCzQkMdSpcfALSM`). Last READY `956bcf95`.
- Media: carousel originals / eager. Home lazy on `origin/master` (`walkthrough-thumbnail.tsx:595`); cards still 1280 / 300 KiB. 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB**. Unsigned preview 404 17 B: floor-assets median **214 ms**, first-page-preview median **159 ms**. Signed-out Home walk-card bytes **0**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7672361301) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7672361287).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/07df4ac94db8905b7c086e5be463d8faa6fa8a52/evidence/audit-architecture/watch-321.md

### Cycle 4 / watch-322 (13:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-321 `07df4ac9` CANCELED (`dpl_2yZoPLmUZzkFfcC4aCFFVt29ekvs`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,208 ms** (TTFB/DI/load 584 / 1,317 / 4,475). Cold `/try` **4,583 ms**. Record **3,240 ms**. App Fast 3G **178,484 B**. Manifest Fast 3G **536 B / 760 ms**. +45 ms vs watch-312 on the same JS. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7672676337) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7672676322). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4f3c54dee3eb50d45f76f890f2611b9637236933/evidence/audit-architecture/watch-322.md

### Cycle 5 / watch-323 (13:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-322 `4f3c54de` CANCELED (`dpl_5uLgHV6MHCGizV5joCEnwidBCERy`). Last READY `956bcf95`.
- Hosting $: public STT unchanged (`gpt-transcribe` **$0.0045/min**). Variable still **~$2.81/user/mo** on the code path (notes hold **$0.10 / $0.50**), almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25** → notes **~$0.055**, variable **~$2.76**. Dual-pass still off (**+$12** if on). Poll still **4 s / 78%** of Function hits. CF Free to **~259 DAU**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7673041764) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7673041751). No #1011 comment (STT price unchanged). OpenAI **26,951 B**, CF **282,187 B**, Supabase **411,126 B** (all same as watch-313).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/46ae7020645a2442ef2377f41d96b1cb65877c08/evidence/audit-architecture/watch-323.md

### Cycle 6 / watch-324 (13:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-322 `4f3c54de` CANCELED (`dpl_5uLgHV6MHCGizV5joCEnwidBCERy`). Last READY `956bcf95`.
- Memory t8: canvas **7.72 MB / 958 DOM / 811 listeners** → t8 **8.04 MB / 965 / 812** (DOM **+7** = **0.875/min**, heap **+0.32 MB**). Idle 511 s: DOM **959**. Not Plot #789. Sampler `walkthu-heap-324` still running (harvest ~14:40). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7673471067) (mount cost). Do not file a leak.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a88cd6214d46637409824495b4f9ad4cc4eafe2e/evidence/audit-architecture/watch-324.md

### Cycle 7 / watch-325 (14:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-322 `4f3c54de` CANCELED (`dpl_5uLgHV6MHCGizV5joCEnwidBCERy`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-323–324 not listed (Vercel coalesced).
- Heap peek 1,202 s: heap **8.05 MB**, DOM **959**, t8→peek **+8,916 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7673655580).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/176bce5964615ca1b7e7b226b6d0108595066684/evidence/audit-architecture/watch-325.md

### Cycle 8 / watch-326 (14:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **201** rows / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **352 ms**, later 44–280 ms, median **273 ms**. SPA `/?q=foo` 200 first **68 ms**, later median **63 ms**. Client debounce **100 ms**. Heap peek **2,402 s**: 8.05 MB / 959 DOM / 811 listeners (flat vs t8). Leftover latest still watch-322 `4f3c54de` CANCELED. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7673972664) / [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7673972666).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/404a6ab7bc942c3b2397af6fefe920b01aff0b07/evidence/audit-architecture/watch-326.md

### Cycle 9 / watch-327 (14:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close.
- Poll still **4 s / 15 / min** while a job is active. `/try` idle 36.3 s: **0** `/ai-jobs` (22 other). Unsigned 307 first **436 ms**, later 38–350, median **66 ms**. Heap harvest `walkthu-heap-324`: **3,602 s / 88** samples. t8 → last: heap **+8,916 B**, DOM **−6**, net frozen **51**. Not Plot #789. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7674289733) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7674289735).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/dab3e733a2da59d4dfcc2c0a36093bc245ee2f3f/evidence/audit-architecture/watch-327.md

### Watch window 33 close (14:58 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-327). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,208 ms** on `app-BgyHRw60.js`; cold `/try` **4,583 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **431 ms** this close).
- Heap vs Plot #789 (watch-327): **0 DOM/min** over 60.0 min (3,602 s, 88 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7674289735) (mount cost). Do not file a leak.
- Hosting (watch-323): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,208 ms** (watch-322). Row 6 query numbers from watch-319. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 319–327 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/dab3e733a2da59d4dfcc2c0a36093bc245ee2f3f/evidence/audit-architecture/watch-327.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/828802a02bc12137e9b8116e88c3b0ebbd976c2f/evidence/audit-architecture/watch-328.md)

## Watch window 34 (24/7, 3-hour slices)

Started 2026-12-13 ~14:58 UTC. Recurring 20 min (`sub_5f5ac9bf-2cda-46c6-bf9e-b26d89a5158c`). 3-hour close once (`sub_90e80370-c134-4394-95dc-c45755ecf259`, ~18:00 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-329 (15:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-325 `176bce59` CANCELED (`dpl_vq9C3ohWHGrbLBoQ4rgVKqD3Mrb3`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys.
- Query: unbounded nodes **0.63 ms / 1,200**, media **2.53 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **339 ms**, later 44–463 ms, median later **392 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7674898730) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7674898691) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7674898726). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/34f4802cbcfdb18bf44600137076ab87b7063984/evidence/audit-architecture/watch-329.md

### Cycle 2 / watch-330 (15:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-325 `176bce59` CANCELED (`dpl_vq9C3ohWHGrbLBoQ4rgVKqD3Mrb3`). Last READY `956bcf95`. Watch-326–329 not listed yet.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s (22 HTTP; `/try` **0** `/ai-jobs`). Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7675220189) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7675220183).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/cd9d2bbf310bc1d62bdbe2cf0bcaca79bfe36a2b/evidence/audit-architecture/watch-330.md

### Cycle 3 / watch-331 (16:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-325 `176bce59` CANCELED.
- Media: carousel still original / eager. Home lazy live. 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB. Unsigned preview 404 17 B: floor-assets median **456 ms**, first-page-preview median **139 ms**. Signed-out Home walk-card bytes **0**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7675520451) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7675520435).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/70b023d63b3b6fb6878820ca765ebd7bd8a2da27/evidence/audit-architecture/watch-331.md

### Cycle 4 / watch-332 (16:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-325 `176bce59` CANCELED.
- Fast 3G + 4× CPU: Home first control **5,247 ms** (TTFB/DI/load 588 / 1,322 / 4,466). Cold `/try` **4,515 ms**. Record **3,220 ms**. App **178,484 B**. Editor 155,522 B / 3,487 ms; pdfjs 123,820 B / 3,152 ms. Manifest Fast 3G **536 B / 764 ms**. +39 ms vs watch-322. Top-15 row 2 updated to **5,247 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7675829667) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7675829663).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8109c907b145b9cd2d5a20ecd5ef33325bf76b09/evidence/audit-architecture/watch-332.md

### Cycle 5 / watch-333 (16:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-325 `176bce59` CANCELED.
- Hosting: STT still **$0.0045/min**. Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25** → notes ~$0.055, variable ~$2.76. Dual-pass still off (+$12 if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md 26,951 B; CF HTML 282,187 B; Supabase HTML 411,126 B (same as watch-323). No #1011 comment. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7676141915) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7676141908).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3ae3d0665484cfc24e7ee5a102d0df2efe9cb01a/evidence/audit-architecture/watch-333.md

### Cycle 6 / watch-334 (17:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-325 `176bce59` CANCELED.
- Memory t8 on `/try`: canvas 7.68 MB / 958 DOM / 811 listeners → t8 8.04 MB / 965 / 812 (DOM **+7 = 0.875/min**, heap **+0.35 MB**). Idle 511 s: DOM 959. Sampler `walkthu-heap-334` still running (harvest ~18:00 UTC). Not Plot #789. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7676581672).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a6de1d6153c7090179aedac24bc4471d978d1a5c/evidence/audit-architecture/watch-334.md

### Cycle 7 / watch-335 (17:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-334 `a6de1d61` CANCELED (`dpl_ANyp2dPLC76Rnkqm36vKjtfMi1Ge`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-326–333 not listed (Vercel coalesced).
- Heap peek 1,172 s: heap **8.05 MB**, DOM **959**, t8→peek **+8,916 B / −6 DOM**. Sampler still running. Do not close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7676762478).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a6ae42c56223d3756fce6c7ad0f9a3ff47be85a8/evidence/audit-architecture/watch-335.md

### Cycle 8 / watch-336 (17:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-334 `a6de1d61` CANCELED (`dpl_ANyp2dPLC76Rnkqm36vKjtfMi1Ge`); watch-335 not listed yet.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, no SQL `q`. PGlite 200-walk miss **2** calls / **201** rows / **6 ms**. Unsigned `/api/walkthroughs/home?q=test` 307 first **298 ms**, later 74–412 ms, median later **391 ms**. Client debounce **100 ms**. Heap peek 2,392 s: **8.05 MB** / **959** DOM / net **51**. Do not close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7677072386).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/05c82d56d89702ee752d52107ea5cfa408ddf4d2/evidence/audit-architecture/watch-336.md

### Cycle 9 / watch-337 (18:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-334 `a6de1d61` CANCELED.
- Poll still **4 s / 15 / min** while a job is active. `/try` idle 36.4 s: **0** `/ai-jobs` (22 other). Unsigned 307 first **69 ms**, later 49–334, median **289 ms**. Heap harvest `walkthu-heap-334`: **3,612 s / 89** samples. t8 → last: heap **+8,916 B**, DOM **−6**, net frozen **51**. Not Plot #789. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7677393827) / [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7677393943).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/03c353c1797380fe5533e2c8abf8dbca78e4eeb7/evidence/audit-architecture/watch-337.md

### Watch window 34 close (18:00 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-337). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,247 ms** on `app-BgyHRw60.js`; cold `/try` **4,515 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **270 ms** this close).
- Heap vs Plot #789 (watch-337): **0 DOM/min** over 60.2 min (3,612 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7677393943) (mount cost). Do not file a leak.
- Hosting (watch-333): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,247 ms** (watch-332). Row 6 query numbers from watch-329. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 329–337 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/03c353c1797380fe5533e2c8abf8dbca78e4eeb7/evidence/audit-architecture/watch-337.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/836b946870c66f8c2f7cc8b5f776e515265fbcab/evidence/audit-architecture/watch-338.md)

## Watch window 35 (24/7, 3-hour slices)

Started 2026-12-13 ~18:00 UTC. Recurring 20 min (`sub_850e77d8-ed71-4d0f-aba4-7b3f04674729`). 3-hour close once (`sub_66b53645-5d9b-4f12-bd00-bdac78bbe368`, ~21:00 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-339 (18:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-334 `a6de1d61` CANCELED (`dpl_ANyp2dPLC76Rnkqm36vKjtfMi1Ge`). Last READY `956bcf95`. Watch-335–338 not listed yet.
- Query: unbounded nodes **0.68 ms / 1,200**, media **1.92 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **280 ms**, later 50–445 ms, median later **57 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7677704394) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7677704399) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7677704390). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/10efc84caf57e2ccc912463804cd19f246370ac0/evidence/audit-architecture/watch-339.md

### Cycle 2 / watch-340 (18:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-339 `10efc84c` CANCELED (`dpl_8SvTC6jPxoSGeDQtMYerMo4hNA2t`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s (22 HTTP; `/try` **0** `/ai-jobs`). Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7678048169) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7678048167).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4a0fdeb8cca26403bf5b40dafe0bebc5aa73858b/evidence/audit-architecture/watch-340.md

### Cycle 3 / watch-341 (19:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-339 `10efc84c` CANCELED.
- Media: carousel still original / eager. Home lazy live. 12 MP JPEG 0.82 **2,573,395 B** vs 160×120 **5,434 B**. PDF preview still 1280 / 300 KiB. Unsigned preview 404 17 B: floor-assets median **554 ms**, first-page-preview median **242 ms**. Signed-out Home walk-card bytes **0**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7678352580) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7678352563).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d910c49ba45d701c7df778344d09a32bcc8b1461/evidence/audit-architecture/watch-341.md

### Cycle 4 / watch-342 (19:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-339 `10efc84c` CANCELED.
- Fast 3G + 4× CPU: Home first control **5,243 ms** (TTFB/DI/load 582 / 1,308 / 4,462). Cold `/try` **4,535 ms**. Record **3,230 ms**. App **178,484 B**. Editor 155,593 B / 3,490 ms; pdfjs 123,820 B / 3,133 ms. Manifest Fast 3G **536 B / 753 ms**. −4 ms vs watch-332. Top-15 row 2 updated to **5,243 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7678666895) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7678666896).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8aa44030a3f1df18331845c82d8934289ea5e694/evidence/audit-architecture/watch-342.md

### Cycle 5 / watch-343 (19:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-342 `8aa44030` CANCELED (`dpl_BXpARvZMitqUNKQHBu1ANMfu8xU4`).
- Hosting: STT still **$0.0045/min**. Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25** → notes ~$0.055, variable ~$2.76. Dual-pass still off (+$12 if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md 27,138 B (+187 vs watch-333); CF HTML 282,187 B; Supabase HTML 411,126 B (same as watch-333). No #1011 comment. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7679060130) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7679060132).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ff347d7560bb6eabe3360a996110e4b5f4037bff/evidence/audit-architecture/watch-343.md

### Cycle 6 / watch-344 (20:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-342 `8aa44030` CANCELED (`dpl_BXpARvZMitqUNKQHBu1ANMfu8xU4`); watch-343 `ff347d75` not listed yet.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.875 / min**), listeners **811 → 812**, heap **7.60 → 8.00 MB** (**+0.40 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7679499053) stays mount cost. 60-min idle sampler still running (`walkthu-heap-344`, harvest ~21:00 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0e3b648ad5ec28f9cd11f25abf9afddc42604011/evidence/audit-architecture/watch-344.md

### Cycle 7 / watch-345 (20:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-344 `0e3b648a` CANCELED (`dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Current master `e3d5943d` has 0 leftover deploys. Watch-343 `ff347d75` not listed yet. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7679671589). Heap-344 at **1,172 s**: 8.01 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~21:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b2918ebf67e3ac34da7a881494ef4c1382ec3913/evidence/audit-architecture/watch-345.md

### Cycle 8 / watch-346 (20:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-344 `0e3b648a` CANCELED (`dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU`); watch-345 `b2918ebf` not listed yet.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **67 ms**, later 48–347 ms, median later **286 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7679977378). Cheapest: `ilike` or `q` on the RPC. Heap-344 at **2,398 s**: 8.01 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~21:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/597dc00df44f908e658d7451c556c25164eb89cf/evidence/audit-architecture/watch-346.md

### Cycle 9 / watch-347 (21:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-344 `0e3b648a` CANCELED (`dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU`); watch-345–346 not listed yet.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7680289487): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.3 s**: **0** `/ai-jobs`. Unsigned 307 median **312 ms**. Heap harvest (`walkthu-heap-344`) EXIT 0 at **3,620 s** / **89** samples. t8 → last: heap **8.00 → 8.01 MB** (**+12,980 B**), DOM **965 → 959** (**−0.11 / min**), net frozen **50**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7680289488) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/05bc8d0349dc39bba2e661a3fb367739d72a8e9b/evidence/audit-architecture/watch-347.md

### Watch window 35 close (21:02 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-347). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,243 ms** on `app-BgyHRw60.js`; cold `/try` **4,535 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **50 ms** this close / **534 ms** cycle 9).
- Heap vs Plot #789 (watch-347): **0 DOM/min** over 60.3 min (3,620 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7680289488) (mount cost). Do not file a leak.
- Hosting (watch-343): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,243 ms** (watch-342). Row 6 query numbers from watch-339. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 339–347 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/05bc8d0349dc39bba2e661a3fb367739d72a8e9b/evidence/audit-architecture/watch-347.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/04a9f028ca240665540abaa7360417f35d47bdbc/evidence/audit-architecture/watch-348.md)

## Watch window 36 (24/7, 3-hour slices)

Started 2026-12-13 ~21:02 UTC. Recurring 20 min (`sub_465f69ab-de1c-4217-8b3e-1fb6c05bfd8b`). 3-hour close once (`sub_bb369457-8ea8-4221-93d9-c100736ebfe6`, ~00:02 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-349 (21:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-344 `0e3b648a` CANCELED (`dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU`). Last READY `956bcf95`. Watch-345–348 not listed yet.
- Query: unbounded nodes **0.68 ms / 1,200**, media **2.29 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 10 ms**. Unsigned 307 first **346 ms**, later 47–328 ms, median later **269 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7680589120) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7680589110) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7680589111). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9b00d7252e344e78c3691f520aeb0b3fe110803a/evidence/audit-architecture/watch-349.md

### Cycle 2 / watch-350 (21:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-349 `9b00d725` CANCELED (`dpl_CANJtAZxzryxKQrg73A6ZZG1z8M7`). Last READY `956bcf95`.
- Realtime: signed-out Home and `/try` still **0** websockets / **0** frames in 36 s (22 HTTP; `/try` **0** `/ai-jobs`). Single `.channel(` site (`annotation_comments`). Heartbeat 2.4/min only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7680911450) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7680911437).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/13273a020e419acf3d7473c38127d56f4f1f4586/evidence/audit-architecture/watch-350.md

### Cycle 3 / watch-351 (22:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-349 `9b00d725` CANCELED (`dpl_CANJtAZxzryxKQrg73A6ZZG1z8M7`). Watch-350 `13273a02` not listed yet. Last READY `956bcf95`.
- Storage: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:595`); PDF preview still **1280 px / 300 KiB**. Unsigned floor-assets `/preview` 404 TTFB 632 / 223 / 168 ms, median **223 ms**; first-page-preview 256 / 142 / 147 ms, median **147 ms**. Signed-out Home walk-card **0 B**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7681219362) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7681219478).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a9453614/evidence/audit-architecture/watch-351.md

### Cycle 4 / watch-352 (22:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-351 `a9453614` CANCELED (`dpl_DBr4sWDA5BvzBF5GrvAKX8mZV42E`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,189 ms** (TTFB/DI/load 584 / 1,212 / 4,454). Cold `/try` **4,537 ms**. Record **3,297 ms**. App **178,484 B**. Editor 155,593 B / 3,485 ms; pdfjs 123,820 B / 3,143 ms. Manifest Fast 3G **536 B / 762 ms**. −54 ms vs watch-342. Top-15 row 2 updated to **5,189 ms**. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7681553057) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7681553074).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c6831018/evidence/audit-architecture/watch-352.md

### Cycle 5 / watch-353 (22:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-351 `a9453614` CANCELED (`dpl_DBr4sWDA5BvzBF5GrvAKX8mZV42E`); watch-352 `c6831018` not listed yet. Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min**. Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25** → notes ~$0.055, variable ~$2.76. Dual-pass still off (+$12 if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md 27,138 B (same as watch-343); CF HTML 282,187 B; Supabase HTML 411,126 B. No #1011 comment. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7681856110) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7681856093).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7e39553e/evidence/audit-architecture/watch-353.md

### Cycle 6 / watch-354 (23:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-353 `7e39553e` CANCELED (`dpl_5CPn4fJdndgZMBVbBLr2Gg9SFMZq`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.875 / min**), listeners **811 → 812**, heap **7.68 → 8.04 MB** (**+0.36 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7682307974) stays mount cost. 60-min idle sampler still running (`walkthu-heap-354`, harvest ~00:00 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c0a35c82/evidence/audit-architecture/watch-354.md

### Cycle 7 / watch-355 (23:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-353 `7e39553e` CANCELED (`dpl_5CPn4fJdndgZMBVbBLr2Gg9SFMZq`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Current master `e3d5943d` has 0 leftover deploys. Watch-354 `c0a35c82` not listed yet. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7682473835). Heap-354 at **1,172 s**: 8.05 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~00:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fd662690/evidence/audit-architecture/watch-355.md

### Cycle 8 / watch-356 (23:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-355 `fd662690` CANCELED (`dpl_4hfzKwdjeJ2rvaHxmZQju5pDF4vq`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **104 ms**, later 77–396 ms, median later **287 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7682770835). Cheapest: `ilike` or `q` on the RPC. Heap-354 at **2,356 s**: 8.05 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~00:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3f04aa2b/evidence/audit-architecture/watch-356.md

### Cycle 9 / watch-357 (00:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-355 `fd662690` CANCELED (`dpl_4hfzKwdjeJ2rvaHxmZQju5pDF4vq`); watch-356 `3f04aa2b` not listed yet.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7683099445): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.3 s**: **0** `/ai-jobs`. Unsigned 307 median **302 ms**. Heap harvest (`walkthu-heap-354`) EXIT 0 at **3,626 s** / **90** samples. t8 → last: heap **8.04 → 8.05 MB** (**+8,936 B**), DOM **965 → 959** (**−0.11 / min**), net frozen **51**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7683099458) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b38581ec/evidence/audit-architecture/watch-357.md

### Watch window 36 close (00:03 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-357). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,189 ms** on `app-BgyHRw60.js`; cold `/try` **4,537 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **306 ms** this close / **375 ms** cycle 9).
- Heap vs Plot #789 (watch-357): **0 DOM/min** over 60.4 min (3,626 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7683099458) (mount cost). Do not file a leak.
- Hosting (watch-353): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,189 ms** (watch-352). Row 6 query numbers from watch-349. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 349–357 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/b38581ec/evidence/audit-architecture/watch-357.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/75589e9a/evidence/audit-architecture/watch-358.md)

## Watch window 37 (24/7, 3-hour slices)

Started 2026-12-14 ~00:03 UTC. Recurring 20 min (`sub_deaabe0c-c595-4ec3-8b3a-8d782b361130`). 3-hour close once (`sub_c35bb2cc-3328-4a07-bd3d-fde7b44e76ad`, ~03:03 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-359 (00:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-355 `fd662690` CANCELED (`dpl_4hfzKwdjeJ2rvaHxmZQju5pDF4vq`). Last READY `956bcf95`. Watch-356–358 not listed yet.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.33 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **317 ms**, later 69–417 ms, median later **301 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7683458299) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7683458303) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7683458316). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/05b6f238/evidence/audit-architecture/watch-359.md

### Cycle 2 / watch-360 (00:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-359 `05b6f238` CANCELED (`dpl_AAD5E4TihqQ7bEWTcqEycy32rLTG`). Last READY `956bcf95`. Watch-356–358 still not listed.
- Realtime: signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 22 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7683815435) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7683815409).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/66d0960e/evidence/audit-architecture/watch-360.md

### Cycle 3 / watch-361 (01:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-359 `05b6f238` CANCELED (`dpl_AAD5E4TihqQ7bEWTcqEycy32rLTG`). Watch-360 `66d0960e` not listed yet. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 sine still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:595`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 TTFB 954 / 195 / 334 ms, median **334 ms**; first-page-preview 171 / 126 / 165 ms, median **165 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7684149915) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7684149929).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0ac68ae6/evidence/audit-architecture/watch-361.md

### Cycle 4 / watch-362 (01:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-361 `0ac68ae6` CANCELED (`dpl_7rJ3kidNhct8Xtjcb4EEPzyFcYib`). Watch-360 `66d0960e` not listed. Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,160 ms** (TTFB/DI/load 587 / 1,316 / 4,440). Cold `/try` **4,575 ms**. Record toggle **3,244 ms**. App transfer still **178,484 B**. Home still modulepreloads editor + pdfjs. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7684458795) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7684458808). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/526572a8/evidence/audit-architecture/watch-362.md

### Cycle 5 / watch-363 (01:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-361 `0ac68ae6` CANCELED (`dpl_7rJ3kidNhct8Xtjcb4EEPzyFcYib`). Watch-362 `526572a8` not listed yet. Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md **27,138 B** (same as watch-353). Do not close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7684782867) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7684782863). Do not re-hand #1011.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/045c6a72/evidence/audit-architecture/watch-363.md

### Cycle 6 / watch-364 (02:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-363 `045c6a72` CANCELED (`dpl_7Kv1MWZze7k6Pyamo4xJcjaM7UnV`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **958 → 965** (**0.875 / min**), listeners **811 → 812**, heap **7.94 → 8.05 MB** (**+0.11 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7685284086) stays mount cost. 60-min idle sampler still running (`walkthu-heap-364`, harvest ~03:00 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a88bf5ce/evidence/audit-architecture/watch-364.md

### Cycle 7 / watch-365 (02:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Current master `e3d5943d` has 0 leftover deploys. Watch-362 / 360 still not listed. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7685447849). Heap-364 at **1,112 s**: 8.06 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~03:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ba6e6fce/evidence/audit-architecture/watch-365.md

### Cycle 8 / watch-366 (02:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **6 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **56 ms**, later 44–337 ms, median later **53 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7685784378). Cheapest: `ilike` or `q` on the RPC. Heap-364 at **2,013 s**: 8.06 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~03:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/47d240d0/evidence/audit-architecture/watch-366.md

### Cycle 9 / watch-367 (03:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`); watch-365 / 366 not listed yet.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7686150954): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.2 s**: **0** `/ai-jobs`. Unsigned 307 median **300 ms**. Heap harvest (`walkthu-heap-364`) EXIT 0 at **3,628 s** / **90** samples. t8 → last: heap **8.05 → 8.06 MB** (**+13,060 B**), DOM **965 → 959** (**−0.11 / min**), net frozen **50**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7686150940) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/59553a30/evidence/audit-architecture/watch-367.md

### Watch window 37 close (03:04 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-367). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,160 ms** on `app-BgyHRw60.js`; cold `/try` **4,575 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **281 ms** this close / **406 ms** cycle 9).
- Heap vs Plot #789 (watch-367): **0 DOM/min** over 60.5 min (3,628 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7686150940) (mount cost). Do not file a leak.
- Hosting (watch-363): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,160 ms** (watch-362). Row 6 query numbers from watch-359. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 359–367 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/59553a30/evidence/audit-architecture/watch-367.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/9392ffe4/evidence/audit-architecture/watch-368.md)

## Watch window 38 (24/7, 3-hour slices)

Started 2026-12-14 ~03:04 UTC. Recurring 20 min (`sub_6e31e23a-2099-4952-af5f-d6e5523a4165`). 3-hour close once (`sub_4e62827b-d566-4728-abd6-55d164586a20`, ~06:04 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-369 (03:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Last READY `956bcf95`. Watch-365–368 not listed yet.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.29 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **285 ms**, later 33–422 ms, median later **290 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7686455147) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7686455156) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7686455157). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0a1fd0bb/evidence/audit-architecture/watch-369.md

### Cycle 2 / watch-370 (03:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365–369 not listed yet. Last READY `956bcf95`.
- Realtime: signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 22 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827#issuecomment-7686812078) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7686812055).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3a84a2fb/evidence/audit-architecture/watch-370.md

### Cycle 3 / watch-371 (04:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365–370 not listed yet. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 sine still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:595`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 TTFB 1760 / 356 / 298 ms, median **356 ms**; first-page-preview 223 / 247 / 191 ms, median **223 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813#issuecomment-7687122456) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853#issuecomment-7687122473).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4053062e/evidence/audit-architecture/watch-371.md

### Cycle 4 / watch-372 (04:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-364 `a88bf5ce` CANCELED (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365–371 not listed. Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,288 ms** (TTFB/DI/load 583 / 1,215 / 4,475). Cold `/try` **4,664 ms**. Record toggle **3,605 ms**. App transfer still **178,484 B**. Home still modulepreloads editor + pdfjs. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7687471091) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7687471081). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/181c27f2/evidence/audit-architecture/watch-372.md

### Cycle 5 / watch-373 (04:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md **27,138 B** (same as watch-363). Do not close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766#issuecomment-7687810860) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769#issuecomment-7687810854). Do not re-hand #1011.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c35fe76e/evidence/audit-architecture/watch-373.md

### Cycle 6 / watch-374 (05:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **963 → 965** (**0.25 / min**), listeners **808 → 812**, heap **7.96 → 8.40 MB** (**+0.44 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7688300531) stays mount cost. 60-min idle sampler still running (`walkthu-heap-374`, harvest ~06:00 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6a044d95/evidence/audit-architecture/watch-374.md

### Cycle 7 / watch-375 (05:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Current master `e3d5943d` has 0 leftover deploys. Watch-373 / 374 not listed. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7688508830). Heap-374 at **1,202 s**: 8.41 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~06:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/90575b8f/evidence/audit-architecture/watch-375.md

### Cycle 8 / watch-376 (05:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **62 ms**, later 42–268 ms, median later **256 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840#issuecomment-7688881124). Cheapest: `ilike` or `q` on the RPC. Heap-374 at **2,375 s**: 8.41 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~06:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8e509c57/evidence/audit-architecture/watch-376.md

### Cycle 9 / watch-377 (06:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`); watch-373–376 not listed yet.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.2 s**: **0** `/ai-jobs`. Unsigned 307 median **250 ms**. Heap harvest (`walkthu-heap-374`) EXIT 0 at **3,605 s** / **90** samples. t8 → last: heap **8.40 → 8.41 MB** (**+13,032 B**), DOM **965 → 959** (**−0.12 / min**), net frozen **50**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a11bd384/evidence/audit-architecture/watch-377.md

### Watch window 38 close (06:05 UTC)

3-hour slice ended. Recurring cycle unsubscribed; 3h already fired. Last work on close was the recheck (harvest already on watch-377). Master stayed **`e3d5943d`**. Live JS still `app-BgyHRw60.js`.

- `origin/master` **`e3d5943d`**. Live Pages `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; Fast 3G first control last **5,288 ms** on `app-BgyHRw60.js`; cold `/try` **4,664 ms**), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **299 ms** this close / **256 ms** cycle 4).
- Heap vs Plot #789 (watch-377): **0 DOM/min** over 60.1 min (3,605 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7689284081) (mount cost). Do not file a leak.
- Hosting (watch-373): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-BgyHRw60.js` **587 / 175**. TTI **5,288 ms** (watch-372). Row 6 query numbers from watch-369. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 369–377 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/a11bd384/evidence/audit-architecture/watch-377.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/512bac00/evidence/audit-architecture/watch-378.md)

## Watch window 39 (24/7, 3-hour slices)

Started 2026-12-14 ~06:05 UTC. Recurring 20 min (`sub_116cda28-dcb4-41ae-996c-f2ee49c7a3a0`). 3-hour close once (`sub_c5a7e41f-a020-4847-9764-ea989260613c`, ~09:05 UTC). First tick rechecks master/Nightly, then restarts the architecture probe rotation (Supabase query audit). #817 is closed. #1011 is filed; do not re-hand.

### Cycle 1 / watch-379 (06:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Last READY `956bcf95`. Watch-373–378 not listed yet.
- Query: unbounded nodes **0.65 ms / 1,200**, media **1.90 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **289 ms**, later 75–398 ms, median later **290 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/278c68c6/evidence/audit-architecture/watch-379.md

### Cycle 2 / watch-380 (06:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Watch-373–379 not listed yet. Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 22 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/df809ebb/evidence/audit-architecture/watch-380.md

### Cycle 3 / watch-381 (07:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed still watch-372 `181c27f2` CANCELED (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Watch-373–380 not listed yet. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 sine still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:595`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 TTFB 1096 / 214 / 183 ms, median **214 ms**; first-page-preview 179 / 171 / 134 ms, median **171 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4ab13f04/evidence/audit-architecture/watch-381.md

### Cycle 4 / watch-382 (07:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-381 `4ab13f04` CANCELED (`dpl_9nh2dXED5nuN6cfKxGEXgytzPxQ2`). Watch-373–380 not listed. Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,181 ms** (TTFB/DI/load 585 / 1,204 / 4,442). Cold `/try` **4,560 ms**. Record toggle **3,259 ms**. App transfer **178,535 B**. Home still modulepreloads editor + pdfjs. Do not close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b54b180b/evidence/audit-architecture/watch-382.md

### Cycle 5 / watch-383 (07:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-381 `4ab13f04` CANCELED (`dpl_9nh2dXED5nuN6cfKxGEXgytzPxQ2`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md **27,571 B** (was 27,138 on watch-373; STT rows unchanged). Do not close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand #1011.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4b1da686/evidence/audit-architecture/watch-383.md

### Cycle 6 / watch-384 (08:00 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-381 `4ab13f04` CANCELED (`dpl_9nh2dXED5nuN6cfKxGEXgytzPxQ2`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **963 → 965** (**0.25 / min**), listeners **808 → 812**, heap **7.96 → 8.39 MB** (**+0.44 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-384`, harvest ~09:00 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a0d375d7/evidence/audit-architecture/watch-384.md

### Cycle 7 / watch-385 (08:20 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-381 `4ab13f04` CANCELED (`dpl_9nh2dXED5nuN6cfKxGEXgytzPxQ2`, ignored-build-step). Master leftover still CANCELED (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). Last READY `956bcf95`. `vercel.json` still `master: true`. Current master `e3d5943d` has 0 leftover deploys. Watch-382 / 383 / 384 not listed. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763). Heap-384 at **1,202 s**: 8.41 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~09:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/6a6b7b94/evidence/audit-architecture/watch-385.md

### Cycle 8 / watch-386 (08:40 UTC)

- `origin/master` still **`e3d5943d`**. Nightly latest listed READY still `b4180af8`. Live Pages still `app-BgyHRw60.js`. Nothing in #759–#891 to close. Leftover latest listed watch-385 `6a6b7b94` CANCELED (`dpl_GMDL9aUiuuW6zFsaSDvr2ZZdCv2A`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **48 ms**, later 47–302 ms, median later **269 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC. Heap-384 at **2,405 s**: 8.41 MB / 959 DOM / 811 listeners (flat vs t8 idle). Harvest ~09:00 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/79001544/evidence/audit-architecture/watch-386.md

### Cycle 9 / watch-387 (08:20 UTC 2026-12-18, delayed)

- `origin/master` moved **`e3d5943d` → `7efa49e2`**. Live Pages **`app-CezY70Fr.js`** (**744,584 / 225,873 gzip9**). Nightly latest listed READY **`b4ce9f30`**; current master Nightly **CANCELED** ignored-build-step. Nothing in #759–#891 to close. Leftover current master `7efa49e2` CANCELED (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`); latest leftover `61e42ed9`. Last READY `956bcf95`.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.2 s**: **0** `/ai-jobs` (**28** other). Unsigned 307 median later **253 ms**. Heap harvest (`walkthu-heap-384`) last valid **3,276 s** / **87** samples (truncated by VM sleep; jump **346,781 s** discarded). t8 → last valid: heap **8.39 → 8.41 MB** (**+13,032 B**), DOM **965 → 959**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5d546016/evidence/audit-architecture/watch-387.md

### Watch window 39 close (08:20 UTC 2026-12-18, delayed from 09:06 UTC 2026-12-14)

3-hour close fired while the agent/VM slept. Recurring cycle unsubscribed on this wake; 3h already delivered. Master moved to **`7efa49e2`**. Live JS **`app-CezY70Fr.js`**.

- `origin/master` **`7efa49e2`**. Live Pages `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **grew** to **727 / 221 KiB**; Fast 3G last **5,181 ms** on old JS), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **215 ms** this close).
- Heap vs Plot #789 (watch-387): **0 DOM/min** over 54.6 min valid (3,276 s, 87 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-383): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CezY70Fr.js` **727 / 221**. TTI **5,181 ms** (watch-382, old JS). Row 6 query numbers from watch-379. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 379–387 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/5d546016/evidence/audit-architecture/watch-387.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/5d546016/evidence/audit-architecture/watch-388.md)

## Watch window 40 (24/7, 3-hour slices)

Started 2026-12-18 ~08:23 UTC. Recurring 20 min (`sub_a68e64c7-50a7-4185-a43d-988e82b0ae74`). 3-hour close once (`sub_543e30d2-b0d3-406a-8944-d19a8347b9ca`, ~11:23 UTC). Live JS `app-CezY70Fr.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-389 (08:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-387 `5d546016` CANCELED (`dpl_5H4cKCnT2FTNJzPGQRyWsLbzjRrp`). Last READY `956bcf95`.
- Query: unbounded nodes **0.70 ms / 1,200**, media **2.55 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 6 ms**. Unsigned 307 first **382 ms**, later 247–293 ms, median later **277 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9cf83fd1/evidence/audit-architecture/watch-389.md

### Cycle 2 / watch-390 (09:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-389 `9cf83fd1` CANCELED (`dpl_2cLzc2FkcTkHhCnfx4zGxyTzptng`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9c69345b/evidence/audit-architecture/watch-390.md

### Cycle 3 / watch-391 (09:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-390 `9c69345b` CANCELED (`dpl_8MDBuRdXJKdQxXTgq6AxyMcJEeHk`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 sine still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 TTFB 521 / 403 / 163 ms, median **403 ms**; first-page-preview 283 / 99 / 115 ms, median **115 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0550b7f6/evidence/audit-architecture/watch-391.md

### Cycle 4 / watch-392 (09:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-391 `0550b7f6` CANCELED (`dpl_J4ZaiczspyCDhJ9Lp61QcSiMQHA4`). Last READY `956bcf95`.
- Fast 3G + 4× CPU (remeasured on `app-CezY70Fr.js`): Home first control **5,702 ms** (**+521 ms** vs watch-382 **5,181 ms** on `app-BgyHRw60.js`). `/try` **5,005 ms**. Record toggle **3,651 ms**. App transfer **225,265 B** (was 178,535). `load` **4,933 ms**. Still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4a653ac1/evidence/audit-architecture/watch-392.md

### Cycle 5 / watch-393 (10:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-392 `4a653ac1` CANCELED (`dpl_3EGxcXurV8ZQLMHvMXPbp7qnLJQu`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md **27,950 B** (was 27,571 on watch-383; STT rows unchanged). Do not close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand #1011.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/179a2490/evidence/audit-architecture/watch-393.md

### Cycle 6 / watch-394 (10:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-393 `179a2490` CANCELED (`dpl_DcaptZk5Uwhje8iJaAEfEZm4WR9D`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **981 → 983** (**0.25 / min**), listeners **850 → 854**, heap **8.59 → 8.89 MB** (**+0.30 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-394`, harvest ~11:20 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2ddd1715/evidence/audit-architecture/watch-394.md

### Cycle 7 / watch-395 (10:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-394 `2ddd1715` CANCELED (`dpl_AT7TCHwcGJcGXpoUEr7TWa3g3ie3`, ignored-build-step). Master leftover still CANCELED (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763). Heap-394 at **1,172 s**: 8.90 MB / 977 DOM / 853 listeners (flat vs t8 idle). Harvest ~11:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/00d86838/evidence/audit-architecture/watch-395.md

### Cycle 8 / watch-396 (11:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-395 `00d86838` CANCELED (`dpl_4roZh5cfkHmvcetYe8vrkcfEvf5X`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **8 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **423 ms**, later 58–341 ms, median later **280 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC. Heap-394 at **2,386 s**: 8.90 MB / 977 DOM / 853 listeners (frozen vs t8 idle). Harvest ~11:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/67f169f8/evidence/audit-architecture/watch-396.md

### Cycle 9 / watch-397 (11:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-396 `67f169f8` CANCELED (`dpl_9QFyprDxtetb7UDdXD4D9FAuLjTj`). Last READY `956bcf95`.
- [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769): jobs still HTTP **4 s / 15 per min**. `/try` idle **36.3 s**: **0** `/ai-jobs` (**28** other). Unsigned 307 first **278 ms**, later 40–419 ms, median later **263 ms**. Heap harvest (`walkthu-heap-394`) **3,629 s** / **90** samples. t8 → last: heap **8.89 → 8.90 MB** (**+13,200 B**), DOM **983 → 977**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. Session left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/42826647/evidence/audit-architecture/watch-397.md

### Watch window 40 close (11:23 UTC 2026-12-18)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS still **`app-CezY70Fr.js`**.

- `origin/master` **`7efa49e2`**. Live Pages `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,702 ms** on `app-CezY70Fr.js`, watch-392), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **387 ms** this close).
- Heap vs Plot #789 (watch-397): **0 DOM/min** over 60.5 min (3,629 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-393): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CezY70Fr.js` **727 / 221**. TTI **5,702 ms** (watch-392). Row 6 query numbers from watch-389. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 389–397 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/42826647/evidence/audit-architecture/watch-397.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/4b6bb232/evidence/audit-architecture/watch-398.md)

## Watch window 41 (24/7, 3-hour slices)

Started 2026-12-18 ~11:23 UTC. Recurring 20 min (`sub_d71f845c-3c6c-4bd8-8a55-2d1ba31648cc`). 3-hour close once (`sub_0d4eae96-5c0c-42da-a2ae-908d402bd1dc`, ~14:23 UTC). Live JS `app-CezY70Fr.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-399 (11:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-398 `4b6bb232` CANCELED (`dpl_GGDasVkySnGpgBU277itB3gjsjj5`). Last READY `956bcf95`.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.38 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **443 ms**, later 39–342 ms, median later **262 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f35d0fcc/evidence/audit-architecture/watch-399.md

### Cycle 2 / watch-400 (12:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-399 `f35d0fcc` CANCELED (`dpl_98G6tvAeDRQFocgG86yAXmrKYuNE`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c11188ac/evidence/audit-architecture/watch-400.md

### Cycle 3 / watch-401 (12:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-400 `c11188ac` CANCELED (`dpl_HNjuGA2538gowdKhEKGH7rFSjkXP`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 sine still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original / eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 TTFB 734 / 429 / 321 ms, median **429 ms**; first-page-preview 181 / 156 / 190 ms, median **181 ms**. Do not close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/08a7b333/evidence/audit-architecture/watch-401.md

### Cycle 4 / watch-402 (12:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-401 `08a7b333` CANCELED (`dpl_Gbb8JCtsZ88v7M5WHd2wGJbgjyNC`). Last READY `956bcf95`.
- Fast 3G + 4× CPU: Home first control **5,706 ms** (**+4 ms** vs watch-392 **5,702 ms**). `/try` **5,005 ms**. Record toggle **3,570 ms**. App transfer **225,246 B**. `load` **4,931 ms**. Still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/36d78bfb/evidence/audit-architecture/watch-402.md

### Cycle 5 / watch-403 (13:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-402 `36d78bfb` CANCELED (`dpl_7NZUGssn4wfmKTqMR6iHPQUJv1P3`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo** on the code path, almost all STT **$2.70**. Public `gpt-6-luna` Standard still **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. CF Free to ~259 DAU. OpenAI pricing.md **27,950 B** (unchanged vs watch-393; STT rows unchanged). Do not close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand #1011.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a085f4c7/evidence/audit-architecture/watch-403.md

### Cycle 6 / watch-404 (13:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-403 `a085f4c7` CANCELED (`dpl_6MQpXD31MXwzTFuTt3NWNMA2uVdi`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **976 → 983** (**0.88 / min**), listeners **853 → 854**, heap **8.61 → 8.94 MB** (**+0.33 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-404`, harvest ~14:20 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/781da515/evidence/audit-architecture/watch-404.md

### Cycle 7 / watch-405 (13:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover `walkthrough` still `live: false`. Latest leftover watch-404 `781da515` CANCELED (`dpl_Ez7gXc7SNkDxCccMBqM7jq2opnYJ`, ignored-build-step). Master leftover still CANCELED (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763). Heap-404 at **1,172 s**: 8.95 MB / 977 DOM / 853 listeners (flat vs t8 idle). Harvest ~14:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9223e374/evidence/audit-architecture/watch-405.md

### Cycle 8 / watch-406 (14:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-405 `9223e374` CANCELED (`dpl_BVLZwPa3gvDmPNoVuiaPobQhwHay`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **355 ms**, median later **388 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC. Heap-404 at **2,383 s**: 8.95 MB / 977 DOM / 853 listeners (frozen). Harvest ~14:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ffc8fcf0/evidence/audit-architecture/watch-406.md

### Cycle 9 / watch-407 (14:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-406 `ffc8fcf0` CANCELED (`dpl_25fPbRZ4br3oQ4GHoNoBb3K51vW5`). Last READY `956bcf95`.
- Transcription poll still **4 s / 15 HTTP / min** while active. Idle `/try` **36.3 s**: **0** `/ai-jobs` (**28** other). Unsigned 307 first **576 ms**, median later **282 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-404` **3,628 s / 90** samples: t8→last heap **+9,140 B**, DOM **−6**, listeners **−1**, net frozen **64**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f8e3d983/evidence/audit-architecture/watch-407.md

### Watch window 41 close (14:25 UTC 2026-12-18)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS still **`app-CezY70Fr.js`**.

- `origin/master` **`7efa49e2`**. Live Pages `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,706 ms** on `app-CezY70Fr.js`, watch-402), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **336 ms** this close).
- Heap vs Plot #789 (watch-407): **0 DOM/min** over 60.5 min (3,628 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-403): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CezY70Fr.js` **727 / 221**. TTI **5,706 ms** (watch-402). Row 6 query numbers from watch-399. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 399–407 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/f8e3d983/evidence/audit-architecture/watch-407.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/792ec213/evidence/audit-architecture/watch-408.md)

## Watch window 42 (24/7, 3-hour slices)

Started 2026-12-18 ~14:25 UTC. Recurring 20 min (`sub_70fa8295-9612-4308-911c-6495371f4f9b`). 3-hour close once (`sub_90b84562-81a1-4aed-93e4-42ba55a914de`, ~17:25 UTC). Live JS `app-CezY70Fr.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-409 (14:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-408 `792ec213` CANCELED (`dpl_34jTj3Ha2DGjpd5C4PQoQN5eygPs`). Last READY `956bcf95`.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.28 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **78 ms**, later 54–373 ms, median later **61 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ae9e9ff3/evidence/audit-architecture/watch-409.md

### Cycle 2 / watch-410 (15:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-409 `ae9e9ff3` CANCELED (`dpl_A6yoZfgGMAf4WsQXvoKXG6boqZFw`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.4 s** and `/try` **36.3 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/512d4624/evidence/audit-architecture/watch-410.md

### Cycle 3 / watch-411 (15:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-410 `512d4624` CANCELED (`dpl_GZqkRaKWW6GCFHm1B4Qai6JyTCcY`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **141 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f8a8c5ff/evidence/audit-architecture/watch-411.md

### Cycle 4 / watch-412 (15:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-411 `f8a8c5ff` CANCELED (`dpl_7rznSJbJnqKwCraC4LL4KZEFeq51`). Last READY `956bcf95`.
- Fast 3G Home first control **5,702 ms** on `app-CezY70Fr.js` (**−4** vs watch-402 **5,706**; **+521** vs watch-382 **5,181** on old JS). Cold `/try` **5,028 ms**. Record **3,599 ms**. App transfer **225,190 B**. Still modulepreloads editor+pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ed1ec4f2/evidence/audit-architecture/watch-412.md

### Cycle 5 / watch-413 (16:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-412 `ed1ec4f2` CANCELED (`dpl_5yv9uxFdtcBStksiNfgswtdbq144`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. OpenAI pricing.md **28,205 B** (**+255** vs watch-403; STT rows unchanged). Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766). Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/cf960864/evidence/audit-architecture/watch-413.md

### Cycle 6 / watch-414 (16:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-413 `cf960864` CANCELED (`dpl_652pAuoai8RHC1mDvsTR3qQrLAPa`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **976 → 983** (**0.88 / min**), listeners **853 → 854**, heap **8.49 → 8.95 MB** (**+0.46 MB**). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-414`, harvest ~17:20 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/efbfef92/evidence/audit-architecture/watch-414.md

### Cycle 7 / watch-415 (16:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-414 `efbfef92` CANCELED (`dpl_R5dP9u2LMuombVSXH5JLoKWovPbs`). Last READY `956bcf95`. `vercel.json` still `master: true`. Project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap peek `walkthu-heap-414` **1,172 s**: heap **+9,172 B**, DOM **−6** vs t8. Frozen vs idle-511s. Harvest ~17:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/71f165d3/evidence/audit-architecture/watch-415.md

### Cycle 8 / watch-416 (17:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-415 `71f165d3` CANCELED (`dpl_6iAyJhCKfjX5SVkMKcwS65YE39wk`). Last READY `956bcf95`.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **479 ms**, later 301–447 ms, median later **332 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC. Heap-414 at **2,403 s**: 8.96 MB / 977 DOM / 853 listeners (frozen). Harvest ~17:20 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d52c07e4/evidence/audit-architecture/watch-416.md

### Cycle 9 / watch-417 (17:20 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-416 `d52c07e4` CANCELED (`dpl_BXvpp31YF1dqKMqwp1UkzJkwmWGE`). Last READY `956bcf95`.
- Transcription poll still **4 s / 15 HTTP / min** while active. Idle `/try` **36.2 s**: **0** `/ai-jobs` (**28** other). Unsigned 307 first **330 ms**, median later **338 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-414` **3,606 s / 88** samples: t8→last heap **+9,172 B**, DOM **−6**, listeners **−1**, net frozen **64**. Not Plot #789. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9b46db21/evidence/audit-architecture/watch-417.md

### Watch window 42 close (17:25 UTC 2026-12-18)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS still **`app-CezY70Fr.js`**.

- `origin/master` **`7efa49e2`**. Live Pages `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,702 ms** on `app-CezY70Fr.js`, watch-412), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **333 ms** this close).
- Heap vs Plot #789 (watch-417): **0 DOM/min** over 60.1 min (3,606 s, 88 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-413): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CezY70Fr.js` **727 / 221**. TTI **5,702 ms** (watch-412). Row 6 query numbers from watch-409. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 409–417 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/9b46db21/evidence/audit-architecture/watch-417.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/2dfff39d/evidence/audit-architecture/watch-418.md)

## Watch window 43 (24/7, 3-hour slices)

Started 2026-12-18 ~17:25 UTC. Recurring 20 min (`sub_d6148b00-13d1-48cb-afb9-2ba01f2d7eb8`). 3-hour close once (`sub_387855f8-5197-48dc-b135-e47e06c94832`, ~20:25 UTC). Live JS `app-CezY70Fr.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-419 (17:40 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-418 `2dfff39d` CANCELED (`dpl_429CGW7ZhSLcJEWeuYARh8ffUfnw`). Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **1.86 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **328 ms**, later 43–420 ms, median later **59 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/70efe4d3/evidence/audit-architecture/watch-419.md

### Cycle 2 / watch-420 (18:00 UTC)

- `origin/master` still **`7efa49e2`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed watch-419 `70efe4d3` CANCELED (`dpl_E6ZoFXzwAJa79CcmokdEK7iyTL4H`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.4 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e64bba4c/evidence/audit-architecture/watch-420.md

### Cycle 3 / watch-421 (18:20 UTC)

- `origin/master` **`756f1e53`** (#1126). Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_42yKddUP3GufYu8v6sXb4Y8QFzsa`). Live Pages still `app-CezY70Fr.js`. Nothing in #759–#891 to close. Leftover latest listed current master `756f1e53` CANCELED (`dpl_BCewvSSwBKRXfRWNDNMfUG3Ti3fA`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **459 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/895574cb/evidence/audit-architecture/watch-421.md

### Cycle 4 / watch-422 (18:40 UTC)

- `origin/master` **`545f2f25`** (#1125). Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_3YL22Qk4qxDQ5yvYKrWT5vePKNtB`). Live Pages **`app-BxAHGJD4.js`**. Nothing in #759–#891 to close. Leftover latest listed `nightly` `545f2f25` CANCELED (`dpl_8ePj89ixobFkPkaVHVa4r9DyDXMP`). Current master leftover **CANCELED** (`dpl_3Q6x3D3L7YkkgDiMKrNg6kd4YmRV`). Last READY `956bcf95`.
- Fast 3G Home first control **5,676 ms** on `app-BxAHGJD4.js` (**−26** vs watch-412 **5,702**; **+495** vs watch-382 **5,181** on old JS). Cold `/try` **5,021 ms**. Record **3,603 ms**. App transfer **225,240 B**. Still modulepreloads editor+pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/4f218dc2/evidence/audit-architecture/watch-422.md

### Cycle 5 / watch-423 (19:00 UTC)

- `origin/master` **`70b23b53`** (#1128). Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages **`app-CvGg6GTN.js`**. Nothing in #759–#891 to close. Leftover latest listed `70b23b53` CANCELED (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll **4 s / 78%** of Functions. OpenAI pricing.md **28,205 B** (0 vs watch-413; STT rows unchanged). Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769) / [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766). Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d3f3148f/evidence/audit-architecture/watch-423.md

### Cycle 6 / watch-424 (19:20 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still **`app-CvGg6GTN.js`**. Nothing in #759–#891 to close. Leftover latest listed watch-423 `d3f3148f` CANCELED (`dpl_EW824AMBqfvCybdxT3v7AuYxrTL3`). Current master leftover **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **977 → 984** (**0.88 / min**), listeners **853 → 854**, heap **8.52 → 8.46 MB**. Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-424`, harvest ~20:21 UTC).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/27d04578/evidence/audit-architecture/watch-424.md

### Cycle 7 / watch-425 (19:40 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still **`app-CvGg6GTN.js`**. Nothing in #759–#891 to close. Heap sampler at **1,142 s**: heap **8.47 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~20:21 UTC.
- Leftover `walkthrough` still CANCELED. Latest listed watch-424 `27d04578` (`dpl_AV4YKVo3JA6EB97yuAzEkxLGruo2`, ignored-build-step). Current master leftover **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. `vercel.json` still `master: true`; project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0a2b214e/evidence/audit-architecture/watch-425.md

### Cycle 8 / watch-426 (20:00 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still **`app-CvGg6GTN.js`**. Nothing in #759–#891 to close. Leftover latest listed watch-425 `0a2b214e` CANCELED (`dpl_PgXjrTHeZ2Sq6tkbEWRQaBqKAAKp`). Last READY `956bcf95`. Heap sampler at **2,365 s**: heap **8.47 MB**, DOM **978**, listeners **853** (frozen vs idle-511s). Harvest ~20:21 UTC.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **370 ms**, later 58–392 ms, median later **369 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5b70e4d5/evidence/audit-architecture/watch-426.md

### Cycle 9 / watch-427 (20:20 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still **`app-CvGg6GTN.js`**. Nothing in #759–#891 to close. Leftover latest listed watch-426 `5b70e4d5` CANCELED (`dpl_5yzqqV1DX6PkamNGruetDYsTLJxQ`). Last READY `956bcf95`.
- Poll still **4 s**. Unsigned `/ai-jobs` **307 /auth**, first **137 ms**, later 45–403 ms, median later **326 ms**. `/try` idle **36.3 s**: **0** `/ai-jobs` (**28** other). Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- 60-min heap harvest **done**: **3,627 s** / 89 samples, EXIT 0. t8 → last: heap **+9 KiB**, DOM **978** (**−6**, **0 / min**), listeners **853**, documents **12**, net **64**. Plot #789 was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ab837c50/evidence/audit-architecture/watch-427.md

### Watch window 43 close (20:25 UTC 2026-12-18)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CvGg6GTN.js`**.

- `origin/master` **`70b23b53`**. Live Pages `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,676 ms** on `app-BxAHGJD4.js`, watch-422), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **756 ms** this close).
- Heap vs Plot #789 (watch-427): **0 DOM/min** over 60.5 min (3,627 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-423): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CvGg6GTN.js` **727 / 221**. TTI **5,676 ms** (watch-422 on `app-BxAHGJD4.js`). Row 6 query numbers from watch-419. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 419–427 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/ab837c50/evidence/audit-architecture/watch-427.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/b826f2b7/evidence/audit-architecture/watch-428.md)

## Watch window 44 (24/7, 3-hour slices)

Started 2026-12-18 ~20:26 UTC. Recurring 20 min (`sub_f441e851-6607-4518-a813-042a2cb3eaee`). 3-hour close once (`sub_3bb66ec7-9a83-4200-ba7b-19cf8cbc66de`, ~23:31 UTC). Live JS `app-CvGg6GTN.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-429 (20:40 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CvGg6GTN.js`. Nothing in #759–#891 to close. Leftover latest listed watch-428 `b826f2b7` CANCELED (`dpl_J3XwrZQyH1Dp1478aXMwsuMoR2j7`). Last READY `956bcf95`.
- Query: unbounded nodes **0.66 ms / 1,200**, media **2.45 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **338 ms**, later 55–474 ms, median later **73 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/9c574044/evidence/audit-architecture/watch-429.md

### Cycle 2 / watch-430 (21:00 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED. Live Pages still `app-CvGg6GTN.js`. Nothing in #759–#891 to close. Leftover latest listed watch-429 `9c574044` CANCELED (`dpl_5gRTeJvcSF93j7YbB43tfcaYL2DE`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/7b36932c/evidence/audit-architecture/watch-430.md

### Cycle 3 / watch-431 (21:20 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js`. Nothing in #759–#891 to close. Leftover latest listed watch-430 `7b36932c` CANCELED (`dpl_JBvxAXH8unqLCFLZmz1nFxBWpzc1`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **143 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2a6d2d28/evidence/audit-architecture/watch-431.md

### Cycle 4 / watch-432 (21:40 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). CSS hash now `app-DIVjO9yB.css`. Nothing in #759–#891 to close. Leftover latest listed watch-431 `2a6d2d28` CANCELED (`dpl_Fq882k4qMbnfZAdTQkVTYMR14uVt`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,685 ms** on `app-CvGg6GTN.js` (**+9 ms** vs watch-422 **5,676** on `app-BxAHGJD4.js`; **+504 ms** vs watch-382 **5,181**). TTFB / `domInteractive` / `load` 591 / 1,217 / 4,929 ms. Cold `/try` **5,003 ms**. Tiny PDF → record toggle **3,571 ms**. App Fast 3G transfer **225,485 B**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a658e249/evidence/audit-architecture/watch-432.md

### Cycle 5 / watch-433 (22:00 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js`. Fast 3G first control last **5,685 ms** (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-432 `a658e249` CANCELED (`dpl_HmYG6iKoZ6htQ4QTgVUibiHVgEp1`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-423. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still **+$12** if on. Poll still **4 s / 78%** of Functions. CF Free 100k/day to **~259 DAU**. Manifest Function TTFB **277 ms**, 473 B, no Cache-Control. Do not close #766 / #769. Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/18677535/evidence/audit-architecture/watch-433.md

### Cycle 6 / watch-434 (22:20 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js`. Fast 3G first control last **5,685 ms** (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-433 `18677535` CANCELED (`dpl_Dwx3iHfLQphmYr3u5becvgGBu19R`). Last READY `956bcf95`.
- Memory: new sampler `walkthu-heap-434` (do not reuse dead `walkthu-heap-424`). Canvas-ready → t8 (8.0 min): heap **+228,484 B**, DOM **+2** (**0.25 / min**), listeners **+4**, net frozen **64**. Not Plot #789 (+16k DOM/min). #767 stays mount cost. Harvest ~23:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bff57092/evidence/audit-architecture/watch-434.md

### Cycle 7 / watch-435 (22:40 UTC)

- `origin/master` still **`70b23b53`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js`. Fast 3G first control last **5,685 ms** (watch-432). Nothing in #759–#891 to close.
- Leftover `walkthrough` still CANCELED: latest listed watch-434 `bff57092` `dpl_HYZjGrVCAeVtQvEkB58CTXU5LEEG` (ignored-build-step). Current master leftover `dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`. Last READY `956bcf95`. `vercel.json` still `master: true`; project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap sampler (`walkthu-heap-434`) at **1,142 s**: heap **8.62 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,200 B**, DOM **−6**. Harvest ~23:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/33ef6055/evidence/audit-architecture/watch-435.md

### Cycle 8 / watch-436 (23:00 UTC)

- `origin/master` **`70b23b53` → `e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages now `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads editor + pdfjs. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). Nothing in #759–#891 to close. Leftover latest listed current master `e3b9e553` CANCELED (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter on name/address, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307** first **299 ms**, later 54–417 ms, median later **314 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840).
- Heap sampler (`walkthu-heap-434`) at **2,043 s**: heap **8.62 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,200 B**, DOM **−6**. Harvest ~23:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d62b4daa/evidence/audit-architecture/watch-436.md

### Cycle 9 / watch-437 (23:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-436 `d62b4daa` CANCELED (`dpl_8ySTenWRwPUCyPWiqKh2ujNiFa9y`). Current master leftover `e3b9e553` CANCELED (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000**. `/try` idle 36.3 s: **0** `/ai-jobs` (28 other). Unsigned 307 n=6 first **251 ms**, later 49–328 ms, median **60 ms**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest (`walkthu-heap-434`): **3,607 s** / **89** samples. t8 → last: heap **+9,200 B**, DOM **−6**. Not Plot #789. Sampler exited 0. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/5d199efc/evidence/audit-architecture/watch-437.md

### Watch window 44 close (23:31 UTC 2026-12-18)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,685 ms** on `app-CvGg6GTN.js`, watch-432), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **326 ms** this close).
- Heap vs Plot #789 (watch-437): **0 DOM/min** over 60.1 min (3,607 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-433): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,685 ms** (watch-432 on `app-CvGg6GTN.js`). Row 6 query numbers from watch-429. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 429–437 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/5d199efc/evidence/audit-architecture/watch-437.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/d26b6a89/evidence/audit-architecture/watch-438.md)

## Watch window 45 (24/7, 3-hour slices)

Started 2026-12-18 ~23:31 UTC. Recurring 20 min (`sub_e0fd4cbb-3d66-41f4-84db-78af2973f7a2`). 3-hour close once (`sub_3f2f2cde-268c-4bd7-ad56-5e25696e8344`, ~02:31 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand.

### Cycle 1 / watch-439 (23:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-438 `d26b6a89` CANCELED (`dpl_HHVvpW2UdKBVbZPVudnF3hyQ2mVe`). Last READY `956bcf95`.
- Query: unbounded nodes **0.68 ms / 1,200**, media **2.16 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **238 ms**, later 36–252 ms, median later **54 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/90f607bb/evidence/audit-architecture/watch-439.md

### Cycle 2 / watch-440 (00:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-439 `90f607bb` CANCELED (`dpl_5e8345MPnn3FxL9GKqkiZzHFEHSy`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.3 s** and `/try` **36.4 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8e82bd5e/evidence/audit-architecture/watch-440.md

### Cycle 3 / watch-441 (00:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). Nothing in #759–#891 to close. Leftover latest listed watch-440 `8e82bd5e` CANCELED (`dpl_CRB7AVTi8WHWkGJJnYFbnT9Ptorj`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **497 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/50ab68c9/evidence/audit-architecture/watch-441.md

### Cycle 4 / watch-442 (00:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nothing in #759–#891 to close. Leftover latest listed watch-441 `50ab68c9` CANCELED (`dpl_B92yGr7wcMTn49x7bAc3pSBvdjzZ`). Last READY `956bcf95`.
- Fast 3G + 4× CPU, cache off: Home first control **5,768 ms** on `app-CWmCmblv.js` (**+83 ms** vs watch-432 **5,685** on `app-CvGg6GTN.js`; **+587 ms** vs watch-382 **5,181**). TTFB / `domInteractive` / `load` 585 / 1,213 / 4,976 ms. Cold `/try` **5,021 ms**. Tiny PDF → record toggle **3,605 ms**. App Fast 3G transfer **225,480 B**. Home still modulepreloads editor + pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fabdc8cc/evidence/audit-architecture/watch-442.md

### Cycle 5 / watch-443 (01:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-442 `fabdc8cc` CANCELED (`dpl_uKdCNqPga5dQseM1Nf6bCnUvsji4`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-433. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still **+$12** if on. Poll still **4 s / 78%** of Functions. CF Free 100k/day to **~259 DAU**. Manifest Function TTFB **327 ms**, 473 B, no Cache-Control. Do not close #766 / #769. Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/089bb456/evidence/audit-architecture/watch-443.md

### Cycle 6 / watch-444 (01:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-443 `089bb456` CANCELED (`dpl_CsxrFYrwxi5rbbtPoX8XGfNxFhdE`). Last READY `956bcf95`.
- Memory: new sampler `walkthu-heap-444` (do not reuse dead `walkthu-heap-434`). Canvas-ready → t8 (8.0 min): heap **+1,050,856 B**, DOM **+6** (**0.75 / min**), listeners **+1**, net frozen **65**. Not Plot #789 (+16k DOM/min). #767 stays mount cost. Harvest ~02:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b0f128e6/evidence/audit-architecture/watch-444.md

### Cycle 7 / watch-445 (01:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close.
- Leftover `walkthrough` still CANCELED: latest listed watch-444 `b0f128e6` `dpl_4EAPvWpsnnLstZSk15QhkpdrXTTo` (ignored-build-step). Current master leftover `dpl_FMTym6tUq3kcfUu5Beibi6qamQma`. Last READY `956bcf95`. `vercel.json` still `master: true`; project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap sampler (`walkthu-heap-444`) at **1,202 s**: heap **9.99 MB**, DOM **978**, listeners **853**, net **65**. t8→peek heap **+9,172 B**, DOM **−6**. Harvest ~02:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/90dafefc/evidence/audit-architecture/watch-445.md

### Cycle 8 / watch-446 (02:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-445 `90dafefc` CANCELED (`dpl_6XHRe1nidKQrUPBFTMj4Fq24yqjG`). Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter on name/address, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307** first **325 ms**, later 52–317 ms, median later **281 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840).
- Heap sampler (`walkthu-heap-444`) at **2,073 s**: heap **9.99 MB**, DOM **978**, listeners **853**, net **65**. t8→peek heap **+9,172 B**, DOM **−6**. Harvest ~02:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c17db0d5/evidence/audit-architecture/watch-446.md

### Cycle 9 / watch-447 (02:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-446 `c17db0d5` CANCELED (`dpl_2qYtv94WViL3eUhnBPDrgLXevb9p`). Current master leftover `e3b9e553` CANCELED (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000**. `/try` idle 36.2 s: **0** `/ai-jobs` (28 other). Unsigned 307 n=6 first **330 ms**, later 40–447 ms, median **252 ms**. Do not close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest (`walkthu-heap-444`): **3,620 s** / **99** samples. t8 → last: heap **+9,172 B**, DOM **−6**. Not Plot #789. Sampler exited 0. Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/dc031b2c/evidence/audit-architecture/watch-447.md

### Watch window 45 close (02:32 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,768 ms** on `app-CWmCmblv.js`, watch-442), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **408 ms** this close).
- Heap vs Plot #789 (watch-447): **0 DOM/min** over 60.3 min (3,620 s, 99 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-443): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,768 ms** (watch-442). Row 6 query numbers from watch-439. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 439–447 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/dc031b2c/evidence/audit-architecture/watch-447.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/2b23a5fd/evidence/audit-architecture/watch-448.md)

## Watch window 46 (24/7, 3-hour slices)

Started 2026-12-19 ~02:32 UTC. Recurring 20 min (`sub_806ef95f-cca6-4bf7-a169-26e2f47ec9d6`). 3-hour close once (`sub_b70b356d-34fb-4cc7-8807-47b6466e1de0`, ~05:32 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-444`.

### Cycle 1 / watch-449 (02:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-448 `2b23a5fd` CANCELED (`dpl_3x5CymuA1tGvFwyYNgP4zgmyjCC4`). Last READY `956bcf95`.
- Query: unbounded nodes **0.65 ms / 1,200**, media **2.06 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **254 ms**, later 49–436 ms, median later **278 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/91d2c42b/evidence/audit-architecture/watch-449.md

### Cycle 2 / watch-450 (03:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-449 `91d2c42b` CANCELED (`dpl_9sTUe7J7Es9EqJvYZd3LV6CM7soJ`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1389e262/evidence/audit-architecture/watch-450.md

### Cycle 3 / watch-451 (03:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** (watch-442). Nothing in #759–#891 to close. Leftover latest listed watch-450 `1389e262` CANCELED (`dpl_3PFwQgfKiQXy1ociqZQbnJt8pSjb`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **379 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/610839c0/evidence/audit-architecture/watch-451.md

### Cycle 4 / watch-452 (03:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-451 `610839c0` CANCELED (`dpl_CD3eWhHBBB7XRTs6ckRy2opNiwzo`). Last READY `956bcf95`.
- TTI: Home first control **5,793 ms** (**+25 ms** vs watch-442 **5,768**). Cold `/try` **5,016 ms**. Record toggle **3,666 ms**. App transfer **225,405 B**. Home still modulepreloads editor+pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/07a14eb0/evidence/audit-architecture/watch-452.md

### Cycle 5 / watch-453 (04:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-452 `07a14eb0` CANCELED (`dpl_7En41EBQsKqqzMuEKezfgRc9nzQN`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-443. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still **+$12** if on. Poll still **4 s / 78%** of Functions. CF Free 100k/day to **~259 DAU**. Manifest Function TTFB **260 ms**, 473 B, no Cache-Control. Do not close #766 / #769. Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a683714b/evidence/audit-architecture/watch-453.md

### Cycle 6 / watch-454 (04:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-453 `a683714b` CANCELED (`dpl_8aMNzFnZvr2EBCyLSEDvY5Gs1UwJ`). Last READY `956bcf95`.
- Memory: new sampler `walkthu-heap-454` (do not reuse dead `walkthu-heap-444`). Canvas-ready → t8 (8.0 min): heap **+351,676 B**, DOM **+6** (**0.75 / min**), listeners **+1**, net frozen **64**. Not Plot #789 (+16k DOM/min). #767 stays mount cost. Harvest ~05:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/35bff71e/evidence/audit-architecture/watch-454.md

### Cycle 7 / watch-455 (04:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close.
- Leftover `walkthrough` still CANCELED: latest listed watch-454 `35bff71e` `dpl_Cp2KVXs1cCqu6RTrmPFpR53cd8cW` (ignored-build-step). Current master leftover `dpl_FMTym6tUq3kcfUu5Beibi6qamQma`. Last READY `956bcf95`. `vercel.json` still `master: true`; project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap sampler (`walkthu-heap-454`) at **1,202 s**: heap **8.97 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,220 B**, DOM **−6**. Harvest ~05:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d7b0591c/evidence/audit-architecture/watch-455.md

### Cycle 8 / watch-456 (05:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-455 `d7b0591c` CANCELED (`dpl_2JoyyVPBkidxydnPWMoaL4RiikAZ`). Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter on name/address, no SQL `q`. PGlite 200-walk miss **2** calls / **5 ms**. Unsigned `/api/walkthroughs/home?q=test` **307** first **265 ms**, later 42–460 ms, median later **267 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840).
- Heap sampler (`walkthu-heap-454`) at **2,387 s**: heap **8.97 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,220 B**, DOM **−6**. Harvest ~05:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c8016861/evidence/audit-architecture/watch-456.md

### Cycle 9 / watch-457 (05:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-456 `c8016861` CANCELED (`dpl_HboYpooYnmk3H6RX6KWZswdhqwex`). Last READY `956bcf95`.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000** (**15 HTTP / min** while transcribing). Unsigned `/ai-jobs` **307** n=6 first **254 ms**, later 222–345 ms, median later **281 ms**. `/try` idle **36.2 s**: **0** `/ai-jobs`, **28** other. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest (`walkthu-heap-454`): **3,602 s** / **89** samples. t8 → last: heap **+9,220 B**, DOM **−6**, listeners **−1**, net frozen **64**. Not Plot #789. Sampler session gone. Do not reuse. #767 stays mount cost.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/44f90ed8/evidence/audit-architecture/watch-457.md

### Watch window 46 close (05:32 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,793 ms** on `app-CWmCmblv.js`, watch-452), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **253 ms** this close).
- Heap vs Plot #789 (watch-457): **0 DOM/min** over 60.0 min (3,602 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-453): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,793 ms** (watch-452). Row 6 query numbers from watch-449. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 449–457 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/44f90ed8/evidence/audit-architecture/watch-457.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/990a1d82/evidence/audit-architecture/watch-458.md)

## Watch window 47 (24/7, 3-hour slices)

Started 2026-12-19 ~05:32 UTC. Recurring 20 min (`sub_4b9dcf9a-e6b5-4cd5-bca6-02c077f5c5e5`). 3-hour close once (`sub_7aaaf6fb-8649-4600-b4f6-5c825bda863f`, ~08:32 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-454`. Fast 3G last **5,793 ms** (watch-452).

### Cycle 1 / watch-459 (05:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-458 `990a1d82` CANCELED (`dpl_ESf55uGvdfARSEzLhu73tRTUHHFf`). Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.41 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **271 ms**, later 60–297 ms, median later **262 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c0d262ee/evidence/audit-architecture/watch-459.md

### Cycle 2 / watch-460 (06:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-458 `990a1d82` CANCELED (`dpl_ESf55uGvdfARSEzLhu73tRTUHHFf`). Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.3 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f3eb7902/evidence/audit-architecture/watch-460.md

### Cycle 3 / watch-461 (06:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** (watch-452). Nothing in #759–#891 to close. Leftover latest listed watch-458 `990a1d82` CANCELED (`dpl_ESf55uGvdfARSEzLhu73tRTUHHFf`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **452 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/00a47567/evidence/audit-architecture/watch-461.md

### Cycle 4 / watch-462 (06:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-461 `00a47567` CANCELED (`dpl_DFA4qisCXMsqumkX8uKgyVbkSDFP`). Last READY `956bcf95`.
- TTI: Home first control **5,738 ms** (**−55 ms** vs watch-452 **5,793**). Cold `/try` **5,018 ms**. Record toggle **3,589 ms**. App transfer **225,480 B**. Home still modulepreloads editor+pdfjs. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0c6cc8b7/evidence/audit-architecture/watch-462.md

### Cycle 5 / watch-463 (07:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-462 `0c6cc8b7` CANCELED (`dpl_3DQymgn59he1a4VPid8VaB2aSm7i`). Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-453. Variable still **~$2.81/user/mo**, almost all `gpt-transcribe` **$2.70**. Dual-pass still **+$12** if on. Poll still **4 s / 78%** of Functions. CF Free 100k/day to **~259 DAU**. Manifest Function TTFB **264 ms**, 473 B, no Cache-Control. Do not close #766 / #769. Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) (no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/163c29dd/evidence/audit-architecture/watch-463.md

### Cycle 6 / watch-464 (07:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-462 `0c6cc8b7` CANCELED (`dpl_3DQymgn59he1a4VPid8VaB2aSm7i`); watch-463 `163c29dd` leftover never listed. Last READY `956bcf95`.
- Memory t8 (`walkthu-heap-464`, not 454): canvas-ready → t8 **8.0 min** heap **+507,832 B** (8.47 → 8.98 MB), DOM **+2** (**0.25 / min**), listeners **+4**, docs **+0**, net frozen **64**. Idle-511 s DOM back to **978**. Not Plot #789. Do **not** close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Harvest ~08:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/12b4b847/evidence/audit-architecture/watch-464.md

### Cycle 7 / watch-465 (07:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close.
- Leftover `walkthrough` still CANCELED: latest listed watch-464 `12b4b847` `dpl_AYvqer4mM8evFpQJAFMriH2joido` (ignored-build-step). Watch-463 `163c29dd` leftover never listed. Current master leftover `dpl_FMTym6tUq3kcfUu5Beibi6qamQma`. Last READY `956bcf95`. `vercel.json` still `master: true`; project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap sampler (`walkthu-heap-464`) at **1,142 s**: heap **8.99 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,192 B**, DOM **−6**. Harvest ~08:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2c027410/evidence/audit-architecture/watch-465.md

### Cycle 8 / watch-466 (08:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-464 `12b4b847` CANCELED (`dpl_AYvqer4mM8evFpQJAFMriH2joido`). Watch-465 `2c027410` leftover never listed. Last READY `956bcf95`.
- Search: still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter on name/address, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307** first **244 ms**, later 46–348 ms, median later **270 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840).
- Heap sampler (`walkthu-heap-464`) at **2,360 s**: heap **8.99 MB**, DOM **978**, listeners **853**, net **64**. t8→peek heap **+9,192 B**, DOM **−6**. Harvest ~08:21 UTC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c4172781/evidence/audit-architecture/watch-466.md

### Cycle 9 / watch-467 (08:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-464 `12b4b847` CANCELED (`dpl_AYvqer4mM8evFpQJAFMriH2joido`). Last READY `956bcf95`.
- Poll: `AI_JOB_POLL_INTERVAL_MS` still **4,000** (**15 HTTP / min** while transcribing). Unsigned `/ai-jobs` **307** n=6 first **254 ms**, later 38–421 ms, median later **226 ms**. `/try` idle **36.2 s**: **0** `/ai-jobs`, **28** other. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest (`walkthu-heap-464`): **3,621 s** / **89** samples. t8 → last: heap **+9,192 B**, DOM **−6**, listeners **−1**, net frozen **64**. Not Plot #789. Sampler session gone. Do not reuse. #767 stays mount cost.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/38317156/evidence/audit-architecture/watch-467.md

### Watch window 47 close (08:32 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,738 ms** on `app-CWmCmblv.js`, watch-462), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **241 ms** this close).
- Heap vs Plot #789 (watch-467): **0 DOM/min** over 60.4 min (3,621 s, 89 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-463): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,738 ms** (watch-462). Row 6 query numbers from watch-459. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 459–467 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/38317156/evidence/audit-architecture/watch-467.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/943611b1/evidence/audit-architecture/watch-468.md)

## Watch window 48 (24/7, 3-hour slices)

Started 2026-12-19 ~08:32 UTC. Recurring 20 min (`sub_2b1ef91b-77c9-4f6c-81b5-cbe4f10bd99e`). 3-hour close once (`sub_f11d8e97-00e7-46ff-a65c-2e6187bc481c`, ~11:33 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-464`. Fast 3G last **5,692 ms** (watch-472).

### Cycle 1 / watch-469 (08:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-468 `943611b1` CANCELED (`dpl_CssVcQX8XYWXKbeXnRaPDsf54EeF`). Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.86 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 4 ms**. Unsigned 307 first **236 ms**, later 45–402 ms, median later **227 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c77e83a5/evidence/audit-architecture/watch-469.md

### Cycle 2 / watch-470 (09:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-468 `943611b1` CANCELED (`dpl_CssVcQX8XYWXKbeXnRaPDsf54EeF`). Watch-469 leftover never listed. Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a3bb4b0a/evidence/audit-architecture/watch-470.md

### Cycle 3 / watch-471 (09:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,738 ms** (watch-462). Nothing in #759–#891 to close. Leftover latest listed watch-468 `943611b1` CANCELED (`dpl_CssVcQX8XYWXKbeXnRaPDsf54EeF`). Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **666 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0ce773d3/evidence/audit-architecture/watch-471.md

### Cycle 4 / watch-472 (09:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Nothing in #759–#891 to close. Leftover latest listed watch-471 `0ce773d3` CANCELED (`dpl_Gh3v6ZRukBBicnuQcvFgEigkEU14`). Last READY `956bcf95`.
- Fast 3G Home first control **5,692 ms** on `app-CWmCmblv.js` (**−46 ms** vs watch-462 **5,738**; same 744,866 B raw). Cold `/try` **5,005 ms**. Record **3,597 ms**. App transfer **225,405 B**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 842 ms**. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/d08dff47/evidence/audit-architecture/watch-472.md

### Cycle 5 / watch-473 (10:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-472 `d08dff47` CANCELED (`dpl_5jmwekBp63YjaBgCGAh9bUzdHp6c`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll 4 s / **78%** of Functions. Manifest Function TTFB **236 ms**. CF Free 100k/day to **~259 DAU**. Do **not** close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e06ac694/evidence/audit-architecture/watch-473.md

### Cycle 6 / watch-474 (10:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-473 `e06ac694` CANCELED (`dpl_4HDFfHHbVxdZ5Lbsh9riP18sHQ7f`). Last READY `956bcf95`.
- Memory t8 (`walkthu-heap-474`): canvas-ready → t8 heap **−18,100 B**, DOM **+7** (**0.88 / min**), listeners **+1**, net frozen **64**. Idle-511s DOM **978**. Not Plot #789 (+16k DOM/min). Sampler still running; harvest ~11:20. Do **not** close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767). Do not reuse dead `walkthu-heap-464`.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1dc68b52/evidence/audit-architecture/watch-474.md

### Cycle 7 / watch-475 (10:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close.
- Leftover `walkthrough` latest listed watch-474 `1dc68b52` **CANCELED** (`dpl_AScGRwEt9x4CZi6t5e8ZtWsXAzij`, ignored-build-step). Watch-469 `c77e83a5` and watch-470 `a3bb4b0a` leftover never listed. Current master leftover `e3b9e553` CANCELED (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. Project `live: false`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).
- Heap peek (`walkthu-heap-474`, 1,172 s): heap **8.60 MB**, DOM **978**, net **64**. Flat vs idle-511s. Harvest ~11:20.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f5ed2449/evidence/audit-architecture/watch-475.md

### Cycle 8 / watch-476 (11:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-474 `1dc68b52` CANCELED (`dpl_AScGRwEt9x4CZi6t5e8ZtWsXAzij`). Watch-475 leftover never listed. Last READY `956bcf95`.
- Search: still 100 RPC (`list.ts:12`). 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=` 307 first **284 ms**, later 47–456 ms, median later **340 ms**. Debounce **100 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Heap peek 2,384 s: **8.60 MB** / DOM **978** frozen. Harvest ~11:20.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/1afb49c7/evidence/audit-architecture/watch-476.md

### Cycle 9 / watch-477 (11:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-474 `1dc68b52` CANCELED (`dpl_AScGRwEt9x4CZi6t5e8ZtWsXAzij`). Watch-475 / watch-476 leftover never listed. Last READY `956bcf95`.
- Poll: still **4 s** / **15 / min** while active. Idle `/try` **36.2 s**: **0** `/ai-jobs`, **28** other. Unsigned 307 first **525 ms**, later 50–439 ms, median later **229 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-474`: **3,623 s** / **90** samples. t8 → last heap **+10,512 B**, DOM **−6**, net frozen **64**. Not Plot #789. Do not reuse this sampler.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/fde46f9e/evidence/audit-architecture/watch-477.md

### Watch window 48 close (11:34 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,692 ms** on `app-CWmCmblv.js`, watch-472), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **252 ms** this close).
- Heap vs Plot #789 (watch-477): **0 DOM/min** over 60.4 min (3,623 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-473): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,692 ms** (watch-472). Row 6 query numbers from watch-469. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 469–477 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/fde46f9e/evidence/audit-architecture/watch-477.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/e2978c50/evidence/audit-architecture/watch-478.md)

## Watch window 49 (24/7, 3-hour slices)

Started 2026-12-19 ~11:34 UTC. Recurring 20 min (`sub_4e43310a-02f9-4f1b-91ac-49593f10f75b`). 3-hour close once (`sub_1075f514-d8ae-41d2-b73f-5b2258ea5215`, ~14:34 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-474`. Fast 3G last **5,692 ms** (watch-472).

### Cycle 1 / watch-479 (11:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-478 `e2978c50` CANCELED (`dpl_A31uBeLsE3L1drSoPpvzvKAYcoj7`). Last READY `956bcf95`.
- Query: unbounded nodes **0.67 ms / 1,200**, media **2.01 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **241 ms**, later 34–246 ms, median later **53 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/26b760db/evidence/audit-architecture/watch-479.md

### Cycle 2 / watch-480 (12:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-478 `e2978c50` CANCELED (`dpl_A31uBeLsE3L1drSoPpvzvKAYcoj7`). Watch-479 leftover never listed. Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/01a59263/evidence/audit-architecture/watch-480.md

### Cycle 3 / watch-481 (12:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,692 ms** (watch-472). Nothing in #759–#891 to close. Leftover latest listed watch-478 `e2978c50` CANCELED (`dpl_A31uBeLsE3L1drSoPpvzvKAYcoj7`). Watch-479 / watch-480 leftover never listed. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median **578 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/113fb935/evidence/audit-architecture/watch-481.md

### Cycle 4 / watch-482 (12:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Nothing in #759–#891 to close. Leftover latest listed watch-481 `113fb935` CANCELED (`dpl_9W68Tt5mfdjwSWsr74qCsSUov4pn`). Last READY `956bcf95`.
- Fast 3G Home first control **5,688 ms** on `app-CWmCmblv.js` (**−4 ms** vs watch-472 **5,692**; same 744,866 B raw). Cold `/try` **5,023 ms**. Record **3,622 ms**. App transfer **225,405 B**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 819 ms**. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/f8d45b82/evidence/audit-architecture/watch-482.md

### Cycle 5 / watch-483 (13:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed watch-482 `f8d45b82` CANCELED (`dpl_4qhCMdwzjsTVswkRQ5mNGiNwhihH`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll 4 s / **78%** of Functions. Manifest Function TTFB **253 ms**. CF Free 100k/day to **~259 DAU**. Do **not** close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/8a92ad1e/evidence/audit-architecture/watch-483.md

### Cycle 6 / watch-484 (13:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed watch-483 `8a92ad1e` CANCELED (`dpl_8wFVyYYZ51NRkDyxrw9SdVL8xCfU`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **982 → 984** (**0.25 / min**), listeners **850 → 854**, heap **8.47 → 8.93 MB** (+460,924 B). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-484`, harvest ~14:20 UTC). Do not reuse dead `walkthu-heap-474`. Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/612eee4f/evidence/audit-architecture/watch-484.md

### Cycle 7 / watch-485 (13:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Heap `walkthu-heap-484` at **1,172 s**: heap **8.94 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~14:20 UTC.
- Leftover `walkthrough` latest listed watch-484 `612eee4f` **CANCELED** (`dpl_9eScexEQfhczjtcviZZ2YmmCSpF7`, ignored-build-step). Watch-479 `26b760db` / watch-480 `01a59263` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/c036be0b/evidence/audit-architecture/watch-485.md

### Cycle 8 / watch-486 (14:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Heap `walkthu-heap-484` at **2,382 s**: heap **8.94 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~14:20 UTC. Leftover latest listed still watch-484 `612eee4f` CANCELED (`dpl_9eScexEQfhczjtcviZZ2YmmCSpF7`). Watch-485 `c036be0b` leftover never listed.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **250 ms**, later 258–307 ms, median later **294 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/78376cac/evidence/audit-architecture/watch-486.md

### Cycle 9 / watch-487 (14:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed still watch-484 `612eee4f` CANCELED (`dpl_9eScexEQfhczjtcviZZ2YmmCSpF7`). Watch-485 `c036be0b` / watch-486 `78376cac` leftover never listed.
- Poll still **4 s / 15 HTTP / min** while transcribing. `/try` idle **36.3 s**: **0** `/ai-jobs`, **28** other. Unsigned `/ai-jobs` **307 /auth**, first **271 ms**, later 47–336 ms, median later **266 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-484`: **3,619 s** / **90** samples, EXIT 0. t8 → last: heap **+13,280 B**, DOM **−6**, listeners **−1**, net frozen **65**. Plot #789 was **+16k DOM / min**. Not that leak. Do **not** close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767). Do not reuse this sampler.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3e49eb0f/evidence/audit-architecture/watch-487.md

### Watch window 49 close (14:35 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,688 ms** on `app-CWmCmblv.js`, watch-482), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **295 ms** this close).
- Heap vs Plot #789 (watch-487): **0 DOM/min** over 60.3 min (3,619 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-483): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,688 ms** (watch-482). Row 6 query numbers from watch-479. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 479–487 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/3e49eb0f/evidence/audit-architecture/watch-487.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/fbd580cd/evidence/audit-architecture/watch-488.md)

## Watch window 50 (24/7, 3-hour slices)

Started 2026-12-19 ~14:35 UTC. Recurring 20 min (`sub_1ce13fa8-b162-4ffe-ae53-4f4fdb84d420`). 3-hour close once (`sub_cc5dd4d8-e42d-4346-ad27-83e957812606`, ~17:35 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-484`. Fast 3G last **5,701 ms** (watch-492). Next sampler `walkthu-heap-494`.

### Cycle 1 / watch-489 (14:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed watch-488 `fbd580cd` CANCELED (`dpl_6pRw7HzrPzyPVq2v5QimUAVo4TJf`). Last READY `956bcf95`.
- Query: unbounded nodes **0.69 ms / 1,200**, media **2.06 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **285 ms**, later 104–491 ms, median later **388 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/00532602/evidence/audit-architecture/watch-489.md

### Cycle 2 / watch-490 (15:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed watch-488 `fbd580cd` CANCELED (`dpl_6pRw7HzrPzyPVq2v5QimUAVo4TJf`). Watch-489 leftover never listed. Last READY `956bcf95`.
- Realtime: signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/ea9ddaf3/evidence/audit-architecture/watch-490.md

### Cycle 3 / watch-491 (15:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** (watch-482). Nothing in #759–#891 to close. Leftover latest listed watch-488 `fbd580cd` CANCELED (`dpl_6pRw7HzrPzyPVq2v5QimUAVo4TJf`). Watch-489 / watch-490 leftover never listed. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median later **175 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b645ff4f/evidence/audit-architecture/watch-491.md

### Cycle 4 / watch-492 (15:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Nothing in #759–#891 to close. Leftover latest listed watch-491 `b645ff4f` CANCELED (`dpl_12SiWom7NGxiaT7ipkwcpJLsVsJj`). Watch-489 / watch-490 leftover never listed. Last READY `956bcf95`.
- Fast 3G Home first control **5,701 ms** on `app-CWmCmblv.js` (**+13 ms** vs watch-482 **5,688**; same 744,866 B raw). Cold `/try` **5,000 ms**. Record **3,587 ms**. App transfer **225,405 B**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 841 ms**. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/16ca49f8/evidence/audit-architecture/watch-492.md

### Cycle 5 / watch-493 (16:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed watch-492 `16ca49f8` CANCELED (`dpl_FjAWxVvYMovseV7Yxb5Fh2tyyHDj`). Last READY `956bcf95`.
- Hosting: STT still **$0.0045/min** (`gpt-transcribe`). Variable **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass off (**+$12** if on). Poll 4 s / **78%** of Functions. Manifest Function TTFB **515 ms**. CF Free 100k/day to **~259 DAU**. Do **not** close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). Do not re-hand [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a13d6ad4/evidence/audit-architecture/watch-493.md

### Cycle 6 / watch-494 (16:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed watch-493 `a13d6ad4` CANCELED (`dpl_BY13wVsD8s5B2hYRfpG71a462naV`). Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **977 → 984** (**0.88 / min**), listeners **853 → 854**, heap **8.57 → 8.98 MB** (+418,212 B). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-494`, harvest ~17:20 UTC). Do not reuse dead `walkthu-heap-484`. Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/bd62ba41/evidence/audit-architecture/watch-494.md

### Cycle 7 / watch-495 (16:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Heap `walkthu-heap-494` at **1,202 s**: heap **8.99 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~17:20 UTC.
- Leftover `walkthrough` latest listed watch-494 `bd62ba41` **CANCELED** (`dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd`, ignored-build-step). Watch-489 `00532602` / watch-490 `ea9ddaf3` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2418d7f5/evidence/audit-architecture/watch-495.md

### Cycle 8 / watch-496 (17:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Heap `walkthu-heap-494` at **2,376 s**: heap **8.99 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~17:20 UTC. Leftover latest listed still watch-494 `bd62ba41` CANCELED (`dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd`). Watch-495 `2418d7f5` leftover never listed.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **382 ms**, later 39–433 ms, median later **304 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/0423a4fe/evidence/audit-architecture/watch-496.md

### Cycle 9 / watch-497 (17:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed still watch-494 `bd62ba41` CANCELED (`dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd`). Watch-495 `2418d7f5` / watch-496 `0423a4fe` leftover never listed.
- Poll still **4 s / 15 HTTP / min** while transcribing. `/try` idle **36.2 s**: **0** `/ai-jobs`, **28** other. Unsigned `/ai-jobs` **307 /auth**, first **361 ms**, later 71–362 ms, median later **287 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-494` **3,611 s** / **90** samples / EXIT 0: t8→last heap **+9,172 B**, DOM **−6**, listeners **−1**, net frozen **65**. Not Plot leftover-DOM leak. #767 stays mount cost. Do not reuse this sampler.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2e3dfe48/evidence/audit-architecture/watch-497.md

### Watch window 50 close (17:36 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,701 ms** on `app-CWmCmblv.js`, watch-492), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **248 ms** this close).
- Heap vs Plot #789 (watch-497): **0 DOM/min** over 60.2 min (3,611 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-493): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,701 ms** (watch-492). Row 6 query numbers from watch-489. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 489–497 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/2e3dfe48/evidence/audit-architecture/watch-497.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/feced099/evidence/audit-architecture/watch-498.md)

## Watch window 51 (24/7, 3-hour slices)

Started 2026-12-19 ~17:36 UTC. Recurring 20 min (`sub_5f05f466-2330-48ec-bcd0-3173c65225ba`). 3-hour close once (`sub_1911cf99-a54c-4112-8e3d-781772bdf980`, ~20:36 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-494`. Fast 3G last **5,705 ms** (watch-502). Next sampler `walkthu-heap-504`.

### Cycle 1 / watch-499 (17:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed watch-498 `feced099` CANCELED (`dpl_4YkFDfuZ53t2XyNzBmmfQtxgdNML`). Last READY `956bcf95`.
- Query: unbounded nodes **0.64 ms / 1,200**, media **2.00 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **37 ms**, later 43–314 ms, median later **67 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/06b4c3cc/evidence/audit-architecture/watch-499.md

### Cycle 2 / watch-500 (18:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed watch-498 `feced099` CANCELED (`dpl_4YkFDfuZ53t2XyNzBmmfQtxgdNML`). Watch-499 leftover never listed. Last READY `956bcf95`.
- Realtime: signed-out Home **36.3 s** and `/try` **36.2 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/e63e5df9/evidence/audit-architecture/watch-500.md

### Cycle 3 / watch-501 (18:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** (watch-492). Nothing in #759–#891 to close. Leftover latest listed watch-498 `feced099` CANCELED (`dpl_4YkFDfuZ53t2XyNzBmmfQtxgdNML`). Watch-499 / watch-500 leftover never listed. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median later **433 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/223393c9/evidence/audit-architecture/watch-501.md

### Cycle 4 / watch-502 (18:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Nothing in #759–#891 to close. Leftover latest listed watch-501 `223393c9` CANCELED (`dpl_De7aK1LuYQLmBLKZGZFQBVgRSdNV`). Watch-499 / watch-500 leftover never listed. Last READY `956bcf95`.
- Fast 3G Home first control **5,705 ms** on `app-CWmCmblv.js` (**+4 ms** vs watch-492 **5,701**; same 744,866 B raw). Cold `/try` **5,012 ms**. Record **3,613 ms**. App transfer **225,480 B**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 858 ms**. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/43e0b9dd/evidence/audit-architecture/watch-502.md

### Cycle 5 / watch-503 (19:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed watch-502 `43e0b9dd` CANCELED (`dpl_6Bi9iyLxD7xwSqJ2Qqs6rZ948fZc`). Watch-499 / watch-500 leftover never listed. Last READY `956bcf95`.
- Hosting $: public prices unchanged vs watch-83/…/493. Variable still **~$2.81/user/mo**, almost all STT **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Dual-pass still off (**+$12** if on). Poll still **78%** of Functions. CF Free 100k/day to **~259 DAU**. Manifest Function TTFB **363 ms**. Do **not** close [#766](https://github.com/IsaiahCalvo/Walkthu/issues/766) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769). No [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) comment (price confirmation already on watch-83; no new Whisper data).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/17887bdb/evidence/audit-architecture/watch-503.md

### Cycle 6 / watch-504 (19:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed watch-502 `43e0b9dd` CANCELED (`dpl_6Bi9iyLxD7xwSqJ2Qqs6rZ948fZc`). Watch-499 / watch-500 / watch-503 leftover never listed. Last READY `956bcf95`.
- Memory vs Plot #789 on production `/try` + 100 replica pins/photos. t8 (8 min): DOM **977 → 984** (**0.87 / min**), listeners **853 → 854**, heap **8.34 → 8.62 MB** (+275,192 B). Plot was **+16k DOM / min**. Not that leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays mount cost. 60-min idle sampler still running (`walkthu-heap-504`, harvest ~20:20 UTC). Do not reuse dead `walkthu-heap-494`. Older heap sessions left alive.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/416f08d4/evidence/audit-architecture/watch-504.md

### Cycle 7 / watch-505 (19:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Heap `walkthu-heap-504` at **1,142 s**: heap **8.62 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~20:20 UTC.
- Leftover `walkthrough` latest listed watch-504 `416f08d4` **CANCELED** (`dpl_itxxuWgmVhmFbjJ5KkbPtSokvKwD`, ignored-build-step). Watch-499 `06b4c3cc` / watch-500 `e63e5df9` / watch-503 `17887bdb` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. Project `live: false`. `vercel.json` still `master: true`. Do **not** close [#763](https://github.com/IsaiahCalvo/Walkthu/issues/763).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/38ac1c0f/evidence/audit-architecture/watch-505.md

### Cycle 8 / watch-506 (20:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Heap `walkthu-heap-504` at **2,384 s**: heap **8.62 MB**, DOM **978**, listeners **853** (flat vs idle-511s). Harvest ~20:20 UTC. Leftover latest listed still watch-504 `416f08d4` CANCELED (`dpl_itxxuWgmVhmFbjJ5KkbPtSokvKwD`). Watch-505 `38ac1c0f` leftover never listed.
- Home search still `MAX_SEARCH_SCAN_BATCHES = 100`, JS filter, no SQL `q`. PGlite 200-walk miss **2** calls / **4 ms**. Unsigned `/api/walkthroughs/home?q=test` **307 /auth**, first **348 ms**, later 59–395 ms, median later **289 ms**. Do **not** close [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Cheapest: `ilike` or `q` on the RPC.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a2119f33/evidence/audit-architecture/watch-506.md

### Cycle 9 / watch-507 (20:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed still watch-504 `416f08d4` CANCELED (`dpl_itxxuWgmVhmFbjJ5KkbPtSokvKwD`). Watch-505 `38ac1c0f` / watch-506 `a2119f33` leftover never listed.
- Poll still **4 s / 15 HTTP / min** while transcribing. `/try` idle **36.2 s**: **0** `/ai-jobs`, **28** other. Unsigned `/ai-jobs` **307 /auth**, first **345 ms**, later 275–346 ms, median later **288 ms**. Do **not** close [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).
- Heap harvest `walkthu-heap-504` **3,618 s** / **90** samples / EXIT 0: t8→last heap **+9,200 B**, DOM **−6**, listeners **−1**, net frozen **65**. Not Plot leftover-DOM leak. #767 stays mount cost. Do not reuse this sampler.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/3c96d4aa/evidence/audit-architecture/watch-507.md

### Watch window 51 close (20:36 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed; 3h already delivered. Live JS **`app-CWmCmblv.js`**.

- `origin/master` **`e3b9e553`**. Live Pages `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Nightly latest listed READY of `b4ce9f30`; current master Nightly CANCELED. `qa-evidence` Nightly **BLOCKED**.
- Nothing in #759–#891 closed. Do **not** close #761 (Home still preloads editor+pdfjs; app **727 / 221 KiB**; Fast 3G **5,705 ms** on `app-CWmCmblv.js`, watch-502), #853 (lazy live; 1280 px remains), #886 (cmaps 404 no-store), #764 (pdfium **4,626,775 B**), #759 (manifest **473 B** Function, TTFB **308 ms** this close).
- Heap vs Plot #789 (watch-507): **0 DOM/min** over 60.3 min (3,618 s, 90 samples). Do not close [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) (mount cost). Do not file a leak.
- Hosting (watch-503): variable **~$2.81/user/mo** on the code path, almost all `gpt-transcribe` **$2.70**. Public `gpt-6-luna` Standard **$0.05 / $0.25**. Poll still **78%** of Functions.
- Search loop still 100 RPC. Do not close #840 / #761.
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed. Do not re-hand.
- Top-15 still **1 → 15**. Row 2 live JS `app-CWmCmblv.js` **727 / 221**. TTI **5,705 ms** (watch-502). Row 6 query numbers from watch-499. Work **1 → 15**. Next 3-hour slice starts immediately.

Evidence: cycles 499–507 under https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-architecture (harvest: https://github.com/IsaiahCalvo/Walkthu/blob/3c96d4aa/evidence/audit-architecture/watch-507.md; close: https://github.com/IsaiahCalvo/Walkthu/blob/d7592ac2/evidence/audit-architecture/watch-508.md)

## Watch window 52 (24/7, 3-hour slices)

Started 2026-12-19 ~20:37 UTC. Recurring 20 min (`sub_184fe0d3-7196-4e23-bf12-70d0929d8a6b`). 3-hour close once (`sub_7e92f94d-c5d8-419c-8578-984ecdd4a239`, ~23:37 UTC). Live JS `app-CWmCmblv.js`. First tick: Supabase query audit. #817 is closed (do not reopen). #1011 is filed; do not re-hand. Do not reuse dead `walkthu-heap-504`. Fast 3G last **5,698 ms** (watch-512). Next sampler `walkthu-heap-514`.

### Cycle 1 / watch-509 (20:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed watch-508 `d7592ac2` CANCELED (`dpl_J38gpC2WNgoyNn5TBrZw1jeDeYhf`). Last READY `956bcf95`.
- Query: unbounded nodes **0.66 ms / 1,200**, media **2.29 ms / 3,600**, `limit 1000` drops **200**. Search still 100 RPC; miss **2 / 5 ms**. Unsigned 307 first **305 ms**, later 47–350 ms, median later **254 ms**. Do not close [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803) / [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773) / [#840](https://github.com/IsaiahCalvo/Walkthu/issues/840). Top-15 row 6 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/888bbe72/evidence/audit-architecture/watch-509.md

### Cycle 2 / watch-510 (21:00 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed watch-508 `d7592ac2` CANCELED (`dpl_J38gpC2WNgoyNn5TBrZw1jeDeYhf`). Watch-509 leftover never listed. Last READY `956bcf95`.
- Realtime: signed-out Home **36.2 s** and `/try` **36.3 s**: **0** websockets / **0** frames / 29+28 HTTP / **0** `/ai-jobs`. Still one `.channel(` (`annotation_comments` at `comments-store.ts:305`). Heartbeat **25 s / 2.4/min** only after Comments. Hide ≥15 s: 1 JOIN/LEAVE pair, not a storm. `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden. Do not close [#827](https://github.com/IsaiahCalvo/Walkthu/issues/827) / [#769](https://github.com/IsaiahCalvo/Walkthu/issues/769).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/b919c094/evidence/audit-architecture/watch-510.md

### Cycle 3 / watch-511 (21:20 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Fast 3G first control last **5,705 ms** (watch-502). Nothing in #759–#891 to close. Leftover latest listed watch-508 `d7592ac2` CANCELED (`dpl_J38gpC2WNgoyNn5TBrZw1jeDeYhf`). Watch-509 / watch-510 leftover never listed. Last READY `956bcf95`.
- Media: 12 MP JPEG 0.82 still **2,573,395 B** vs 160×120 **5,434 B**. Carousel original/eager. Home lazy live (`walkthrough-thumbnail.tsx:628`); 1280 px / 300 KiB remains. Unsigned `/preview` 404 median later **485 ms**. Do **not** close [#813](https://github.com/IsaiahCalvo/Walkthu/issues/813) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853).

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/2c497689/evidence/audit-architecture/watch-511.md

### Cycle 4 / watch-512 (21:40 UTC)

- `origin/master` still **`e3b9e553`**. Nightly latest listed READY still `b4ce9f30`. Current master Nightly CANCELED (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js`. Nothing in #759–#891 to close. Leftover latest listed watch-511 `2c497689` CANCELED (`dpl_H2vpisFtYTWEcfDxgHGfgrjV5DPC`). Watch-509 / watch-510 leftover never listed. Last READY `956bcf95`.
- Fast 3G Home first control **5,698 ms** on `app-CWmCmblv.js` (**−7 ms** vs watch-502 **5,705**; same 744,866 B raw). Cold `/try` **5,025 ms**. Record **3,587 ms**. App transfer **225,405 B**. Home still modulepreloads editor + pdfjs. Manifest Fast 3G **536 B / 832 ms**. Do **not** close [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Top-15 row 2 updated.

Evidence: https://github.com/IsaiahCalvo/Walkthu/blob/a83f8182/evidence/audit-architecture/watch-512.md

## Do not do

- Product code changes, PRs, merges, deploys.
- Sign-in to live Walkthru / Vercel / Cloudflare / Supabase dashboards.
- Enable on-demand or paid usage.

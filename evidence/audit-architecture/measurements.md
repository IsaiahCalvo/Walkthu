# Walkthru architecture audit measurements

Date: 2026-12-07 (UTC). Commit measured: `40c870b8` on `master` (Walkthu).
Build: `npm ci` then `npm run build -w @walkthrough/web` (Vite 8.1.3).
No live account was used. Numbers are from the production build on disk and a local `vite preview` of `dist/`.

## Cold Home JavaScript and CSS

`dist/index.html` **modulepreloads PDF.js and the notes editor on every first visit**, including Home, sign-in, and privacy. The entry file `assets/app-*.js` has static imports of both vendor chunks.

| File | Raw | Gzip (level 9) | On Home? |
| --- | ---: | ---: | --- |
| `assets/app-BkKO91N0.js` | 497.0 KiB | 148.4 KiB | yes (entry) |
| `assets/vendor-editor-BYEsJdUD.js` (TipTap / ProseMirror packed with React exports) | 482.6 KiB | 149.7 KiB | yes |
| `assets/vendor-pdfjs-Be45Eedx.js` | 410.5 KiB | 119.6 KiB | yes |
| `assets/vendor-supabase-CNgwye8v.js` | 211.1 KiB | 54.2 KiB | yes |
| `assets/client-d11dY47l.js` | 23.1 KiB | 9.2 KiB | yes |
| `assets/rolldown-runtime-aKtaBQYM.js` | 1.1 KiB | 0.6 KiB | yes |
| `assets/modulepreload-polyfill-Dezn_h7o.js` | 0.7 KiB | 0.4 KiB | yes |
| `assets/vendor-pdfjs-rptWOpCb.css` | 8.9 KiB | 1.9 KiB | yes |
| `assets/app-B7L010ak.css` | 122.8 KiB | 22.7 KiB | yes |
| `index.html` | 2.4 KiB | 0.9 KiB | yes |
| **Home total (JS + CSS + HTML)** | **1,758 KiB** | **~507 KiB** | |

July 2026 Home (KAL-350, Next.js, after the cold-bundle work): **199,329 bytes** transferred (~195 KiB), with **zero** PDF.js on Home. Today is about **2.6×** that, and PDF.js is back on Home.

`npm run audit:client-bundles` reports the SPA entry as **1,415 KiB raw / 430 KiB gzip** across 6 JS chunks (CSS extra). It does **not** fail the build for size. `npm run test:bundle-audit` still tests the old Next.js RSC auditor against fake fixtures, not this Vite output.

Local `vite preview` serial fetch of the Home modulepreload list: **69 ms** on localhost (not a real network). On a phone network, ~507 KiB gzip plus Google Fonts is the wait before the app can run.

## Viewer and other deferred chunks (not Home, but paid on first open / first HEIC)

| File | Raw | Gzip | When |
| --- | ---: | ---: | --- |
| `assets/walkthrough-viewer-CgvA_V21.js` | 954.7 KiB | 280.1 KiB | first walk open |
| `pdf.worker.min.mjs` | 1,021.7 KiB | 280.6 KiB | when PDF.js starts a worker |
| `assets/heic-decode-BPFPpodE.js` | 1,426.6 KiB | 506.7 KiB | first HEIC photo / plan |
| `embedpdf/pdfium.wasm` | 4,518.3 KiB | 2,079.2 KiB | **copied into every deploy**; no production route uses it |
| `assets/pdf-export.worker-CfdMzk79.js` | 544.2 KiB | 217.5 KiB | PDF export |
| `assets/vendor-pdflib-D8zUvO2u.js` | 415.1 KiB | 172.4 KiB | PDF export |
| Whole `dist/` | **12 MiB** | ~4.3 MiB gzip-equivalent | every Cloudflare Pages deploy |

## Pin / Node DOM cost (no virtualization)

Source: `apps/web/src/components/viewer/pin-layer/pin-layer.tsx` maps every Node to a `<Pin>` and a `<PinHoverTooltip>`. Pages are not windowed for pins. Last published viewer stress run (2026-05-06) used **4 pins** and **15 pages**, not a large Node set.

| Scale | Pin host components | Page portals | MutationObservers |
| --- | ---: | ---: | ---: |
| 1,000 Nodes, 50 pages | 2,050 | 50 | 50 |
| 5,000 Nodes, 200 pages | 10,200 | 200 | 200 |

Bucketing 5,000 Nodes in the same algorithm as `bucketPinLayerNodesByPage` took **1.5 ms**. The cost is the DOM / React tree, not the bucket math.

## Cloudflare Functions paths

`apps/web/public/_routes.json` sends these URLs to Pages Functions (free plan **100,000 Functions requests / day**):

- `/api/*`
- `/auth/callback`
- `/manifest.webmanifest` — a tiny JSON file, regenerated in `api-router.ts` from `app/manifest.ts`. **There is no `dist/manifest.webmanifest`.** Every browser that reads the PWA tag pays a Function.
- `/storage/v1/object/sign/walkthrough-assets/*` — every rewritten photo / PDF / audio URL.

`index.html` also loads Geist from `fonts.googleapis.com` on every visit (three extra third-party requests). CSP in `public/_headers` allows those hosts.

Opening a walk can fire **three** details API calls: hover prefetch, tab-shell warm (`level=initial`), then `level=full` after 4 seconds (`walkthrough-open-warmup.ts`, `use-walkthrough-viewer-registry.ts`). Transcription UI polls `/api` every **4 seconds** while a job is active.

## OpenAI prices in code (checked 2026-12-01 in source)

From `apps/web/src/lib/openai-transcription-provider.ts` and `meeting-intelligence-server.ts`:

| Call | Default model | Stated cost |
| --- | --- | --- |
| Words | `gpt-transcribe` | **$0.0045 / minute** |
| Optional second pass (times + speakers) | `gpt-4o-transcribe-diarize` | about **$0.02 / minute**; only ≤ 5 minutes of audio |
| Combined when timing is on | both | about **$0.0245 / minute** (~5.4× words-only) |
| Meeting notes | `gpt-6-luna` | $0.10 / $0.50 per million tokens in/out |

The timing pass is off unless `WALKTHROUGH_OPENAI_TIMING_MODEL` is `on`. Production Cloudflare env (docs) sets `WALKTHROUGH_NOTES_PROVIDER=openai`.

## Tests and CI

| Suite | Test files | Timed here |
| --- | ---: | --- |
| web | 714 files / 4,179 tests | **277.3 s** wall (`vitest run`). Environment 233.9 s, import 113.6 s, tests 361.6 s. 2 failures in `send-to-plot-menu-item.test.tsx`. |
| mobile | 53 | — |
| shared | 31 files / 219 tests | **3.53 s** |
| scripts + cron | 5 | — |

`.github/workflows/verify.yml` runs **`npm run verify:lint`** on every pull request: lint (shared+web only; mobile is not linted) + all tests including mobile + typecheck of all three + full Vite build. `backend-alerts.yml` runs **hourly**. GitHub's own checks often do not start in this repo (SUITE-RULES).

Local `vite preview` of `dist/`: `GET /manifest.webmanifest` returns **HTML** (`index.html`, 2,424 bytes). Home HTML **does** modulepreload `vendor-editor` and `vendor-pdfjs`. `/pdf.worker.min.mjs` is **not** in the Home document (fetched only when PDF.js starts).

## Duplicated Survey / Plot code (this repo)

- `apps/web/src/vendor/survey-*`: **37 files**. Colour picker README says recopy from Survey, do not edit. 10 of 24 mapped colour/selection files already differ from `/tmp/Survey`.
- `apps/web/public/survey-icons/`: **164 KiB** of Survey tool SVGs.
- `.kvjob` writer in Walkthru (`lib/suite/walk-package.ts`) vs Survey `jobPackage.js` vs Plot live `src/document/kvjob.ts`.
- `stroke-layer.tsx`: **6,858 lines / 266 KiB** of source.

Plot was compared on live branch `claude/gallant-brahmagupta-12ilw6` (clone `main` is stale).

## Pass 5 — cache, Functions, storage, realtime

Local `wrangler pages dev dist` on http://127.0.0.1:8788. Dist from `40c870b8`. `origin/master` `ea1562ff`. No live sign-in.

Hashed `/assets/*`: `public, max-age=31536000, immutable`. `/pdf.worker.min.mjs` **1,046,214 B** and `/embedpdf/pdfium.wasm` **4,626,775 B**: `public, max-age=0, must-revalidate`. Manifest **382 B**, no Cache-Control, Function.

10/100 DAU model (2 Home + 1 walk/day, 30 days): Functions **~$0** either way (free 100k/day). Photo egress with 8 × 1.5 MiB originals and 7 signed-URL reloads: **~$2.3 / ~$23**. Same as 20 KiB thumbs once: **~$0 / ~$0.50**.

Idle open walk: **~14 Function reads/hour**. Transcribing: **~914/hour** (4 s poll). One realtime channel: `annotation_comments`.

No Claude audit-arch fix on master after `bf66a7a`. Full write-up: `pass-5.md`.

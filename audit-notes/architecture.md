# Architecture audit notes

Auditor pass on Walkthru (`IsaiahCalvo/Walkthu`). Notes only. No product-code PR.

- Branch: `audit/architecture`
- Evidence: `qa-evidence` / `evidence/audit-architecture/`
- Measured commit: `40c870b8` (`master`)
- Date: 2026-12-07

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

Medium:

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

## Next if more runtime

- Query-plan numbers need a local or anonymized DB; do not use production.
- Deeper Plot live-branch kvjob byte diff (local Plot `main` has no `kvjob` string; live branch did).
- Expo JS bundle size (needs a mobile export; not run this pass).

## Do not do

- Product code changes, PRs, merges, deploys.
- Sign-in to live Walkthru / Vercel / Cloudflare / Supabase dashboards.
- Enable on-demand or paid usage.

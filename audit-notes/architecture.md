# Architecture audit notes

Auditor pass on Walkthru (`IsaiahCalvo/Walkthu`). Notes only. No product-code PR.

- Branch: `audit/architecture`
- Evidence: `qa-evidence` / `evidence/audit-architecture/`
- Measured commit: `40c870b8` (`master`)
- Date: 2026-12-07

## Searched before filing

- GitHub open + closed: no `[Audit-Arch]` issues, no `audit` label on existing issues (re-checked immediately before create).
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

## Issues filed this pass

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

Low:

- [#775](https://github.com/IsaiahCalvo/Walkthu/issues/775) Google Fonts on every page (confirmed in `apps/web/index.html`)

## Pass 2 — next measurements

- Browser / curl of local `vite preview` Home (no live sign-in): confirm whether `pdf.worker.min.mjs` is fetched on Home.
- Wall clock of `npm run test:web` for CI minutes estimate.
- HEIC decoder chunk size (lazy; may be a low issue if it is on a cold path).
- Mobile vs web duplicated outbox / sync modules.
- Query-plan numbers need a local or anonymized DB; do not use production.

## Do not do

- Product code changes, PRs, merges, deploys.
- Sign-in to live Walkthru / Vercel / Cloudflare / Supabase dashboards.
- Enable on-demand or paid usage.

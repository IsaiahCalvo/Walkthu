# Architecture audit notes

Auditor pass on Walkthru (`IsaiahCalvo/Walkthu`). Notes only. No product-code PR.

- Branch: `audit/architecture`
- Evidence: `qa-evidence` / `evidence/audit-architecture/`
- Measured commit: `40c870b8` (`master`)
- Date: 2026-12-07

## Searched before filing

- GitHub open + closed: no `[Audit-Arch]` issues, no `audit` label on existing issues.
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

(filled after GitHub create)

## Next if more runtime

- Browser CDP of Home vs viewer (no live sign-in): confirm `pdf.worker.min.mjs` is or is not fetched on Home.
- Time `npm run test:web` and `npm run verify` wall clock for CI minutes.
- Query-plan numbers need a local or anonymized DB; do not use production.
- Deeper Plot live-branch kvjob byte diff.

## Do not do

- Product code changes, PRs, merges, deploys.
- Sign-in to live Walkthru / Vercel / Cloudflare / Supabase dashboards.
- Enable on-demand or paid usage.

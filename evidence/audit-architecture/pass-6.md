# Pass 6 — CI minutes, outbox two-tab, fix-PR tracking

Date: 2026-12-07 (UTC). `origin/master` still `ea1562ff`. No live Walkthru sign-in.

## 1. GitHub Actions

`GITHUB_GET_WORKFLOW_USAGE` returned `{ "billable": {} }` for every workflow. Recent jobs have **empty steps**, `runner_id: 0`, logs **404**, and finish in **3–4 s**. That matches the known billing blocker (`docs/suite/CI-FALLBACK.md`). Minutes billed **now** are ~0. The numbers below are what the YAML will burn **when GitHub runs again**.

| Workflow | Triggers | Lifetime runs | Last success | Recent |
| --- | --- | ---: | --- | --- |
| `verify.yml` | every PR + push `master`/`main` | **1,294** | **615–850 s** (mean **749 s / 12.5 min**) on 2026-12-02 | 20/20 fail in 3–4 s |
| `supabase-advisor.yml` | every PR + push `master` | **1,272** | same events as verify | 3–4 s fail |
| `backend-alerts.yml` | hourly cron | **67** | — | 3–17 s fail |
| `backup-drill.yml` | weekly Mon | few | — | not sampled today |
| `full-backup.yml` | manual | few | — | — |

`verify.yml` has **no `concurrency` / cancel-in-progress**. A PR that pushes three times starts three 12-minute jobs. Advisor is a second job on the same event; on PRs it cannot use secrets so it is a boot-and-skip.

**If billing worked**, ~209 verify runs/month (1,294 in ~6.2 months) × 12.5 min ≈ **2,600 min/month**, over the **2,000 min** private free quota. That is why Actions is already a blocker. Duplicate advisor + hourly alerts would add more.

What to cut (once GitHub runs):

1. `concurrency: { group: verify-${{ github.ref }}, cancel-in-progress: true }`
2. Do not run `supabase-advisor` on pull_request (secrets already skipped)
3. Skip `verify` on `qa-evidence` / docs-only paths
4. Split mobile out of the PR job (#772); web tests alone were **277 s** (#783)
5. Pause or widen `backend-alerts` until secrets + billing work

## 2. Vercel (#763)

`vercel.json` still enables git deploys on **`master` only**. Project `walkthrough` also has **Ignore Build = `exit 0`**. Master production deploys for `ea1562ff` and later are **CANCELED**. Last **READY** production is `956bcf95` (old). Webhooks still create a CANCELED deployment per push, including **every `qa-evidence` commit**.

Project `walkthu-nightly` builds **READY** for:

- `master` production (`ea1562ff`)
- **every `qa-evidence` push** (15 READY deploys in this audit morning, including `07d420bb` pass-5 notes)

Nightly is the real Vercel spend. Hobby includes a small build-minute pool; a full `npm ci &&` Vite build per evidence push will eat it. Cloudflare Pages is supposed to be production (`docs/deploy/cloudflare-pages.md`).

## 3. Cloudflare Pages

Cannot open the dashboard (no sign-in). From repo docs: project `walkthru`, **master only**, preview branches **none**, command `cd ../.. && npm ci && npm run build`, free **500 builds/month**. Each `master` merge spends one of those. 30–60 merges/month is fine. Duplicate of Nightly Vercel, not of GitHub Actions.

## 4. Outbox / offline (#792)

Web still has five local queues (not `@walkthrough/shared/outbox`):

| Queue | Store | Reload | Two tabs |
| --- | --- | --- | --- |
| pending nodes | localStorage | survives | last `writeAll` wins |
| node changes | localStorage | survives | last `writeAll` wins; merge only if the later tab re-reads |
| stroke marks | localStorage | survives | same |
| template edits | localStorage | survives | same |
| photos | IndexedDB `walkthru-pending-media` | survives | shared DB |
| recordings | IndexedDB | survives | shared DB |
| `uploadedThisPage` / `deletedThisPage` | **in-memory Map** | **lost** | per tab |

Retries: marks keep the row on timeout/504 (`isRetryableMarkSaveReason`). Nodes/marks send `clientId` / `mutationId` so a **resend** should not double on the server. Two tabs both flushing the **same** queued row can still race the last localStorage write.

Harness (no sign-in): two iframes, same origin, same `walkthru:pending-node-changes:walk-audit` key.

- Sequential: Tab A queues 10%, Tab B queues 90% → B merges, both show 90. Storage events fire.
- Race (both read, then write): Tab A writes 10, Tab B writes 90 **without merging** → **10 is gone**. Final row is `xPct: 90, note: tab-B`.
- Reload Tab B: localStorage queue still there; Tab B **memory uploads empty**; Tab A still holds its in-memory upload.

Video: `outbox-two-tabs.webm`.

## 5. Claude fixes after `bf66a7a`

`origin/master` has not moved (`ea1562ff`). No audit-arch fix PR. Nothing re-measured. Nothing reopened.

Issues: #818 CI minutes, #817 Nightly builds every branch, #816 two-tab queue clobber. Comments on #763, #772, #792.

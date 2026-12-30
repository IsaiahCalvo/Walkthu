# Operational Guardrails

This is the KAL-136 first batch for env validation, error reporting, and build
health. Keep this file current when adding provider, billing, storage, auth, or
deployment-sensitive behavior.

## First Code Guardrail

`apps/web/src/lib/env.ts` validates the public Supabase env contract used by the
browser, server, and middleware Supabase clients:

- `NEXT_PUBLIC_SUPABASE_URL` must be set and must be an `http` or `https` URL.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` must be set.
- Missing or invalid values throw `EnvValidationError` with the variable name
  and setup location, but never the configured value.

Client-side public env reads must remain direct property reads, such as
`process.env.NEXT_PUBLIC_SUPABASE_URL`. Next inlines direct `NEXT_PUBLIC_*`
references at build time; dynamic lookups such as `process.env[name]` are not
inlined for browser bundles.

`apps/web/src/lib/server-env.ts` is the server-only import boundary for
secret-bearing config. It imports `server-only`, returns redacted
`not configured` results for optional providers, and throws only for malformed
configured values such as invalid URLs or non-numeric timeouts. Do not import it
from client components, browser utilities, or middleware.

`apps/mobile/src/lib/env.ts` validates `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before the mobile Supabase client is
created. `EXPO_PUBLIC_APP_URL` is validated when mobile finalizes a master
audio upload through the authenticated web boundary. Mobile should use
explicit Expo public env names rather than falling back to web `NEXT_PUBLIC_*`
names. Both mobile remote URLs require HTTPS; plain HTTP is allowed only for
`localhost`, `127.0.0.1`, and `::1` development endpoints.

## Env Map

| Area | Variables | Surface | Guardrail |
| --- | --- | --- | --- |
| Web Supabase auth/storage | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser, server, middleware | Required through `getPublicSupabaseEnv`. |
| Mobile Supabase auth/storage | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Expo mobile app | Required through `supabaseEnv`; missing/invalid values fail before client creation. |
| Mobile audio finalization | `EXPO_PUBLIC_APP_URL` | Expo mobile app | Required through `mobileAppUrl`; points to the deployed web app that validates and attaches uploaded master audio. |
| Supabase admin/audio finalization | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Service role is required by the web audio promotion boundary; never expose it as `NEXT_PUBLIC_*` or `EXPO_PUBLIC_*`. |
| Share and billing return URLs | `NEXT_PUBLIC_APP_URL`, `VERCEL_PROJECT_PRODUCTION_URL` | Server and public URL generation | Prefer explicit `NEXT_PUBLIC_APP_URL`; Vercel URL is a fallback only. |
| Stripe billing | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_PRO_PRICE_ID`, `STRIPE_PRO_50_PRICE_ID`, `STRIPE_PRO_75_PRICE_ID`, `STRIPE_PRO_100_PRICE_ID`, `STRIPE_PRO_150_PRICE_ID`, `STRIPE_ENTERPRISE_PRICE_ID`, `STRIPE_ENTERPRISE_CLAUDE_USAGE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_ENTERPRISE_AI_USAGE_EVENT_NAME` | Server, except publishable key | Optional group through `getStripeServerEnv`; missing server keys return `not configured`. |
| Cloud transcription | `DEEPGRAM_API_KEY`, `WALKTHROUGH_DEEPGRAM_API_KEY`, `WALKTHROUGH_DEEPGRAM_MODEL`, `WALKTHROUGH_DEEPGRAM_DIARIZE`, `ASSEMBLYAI_API_KEY`, `WALKTHROUGH_ASSEMBLYAI_API_KEY`, `WALKTHROUGH_ASSEMBLYAI_MODEL`, `WALKTHROUGH_ASSEMBLYAI_COMPARE`, `WALKTHROUGH_ASSEMBLYAI_BASE_URL`, `WALKTHROUGH_ASSEMBLYAI_POLL_MS`, `WALKTHROUGH_ASSEMBLYAI_TIMEOUT_MS` | Server | Deepgram Nova-3 is primary; AssemblyAI Universal-2 is fallback/QA. Missing keys disable only that provider. |
| Meeting intelligence | `GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `WALKTHROUGH_GEMINI_MODEL`, `WALKTHROUGH_GEMINI_QUALITY`, `OPENAI_API_KEY`, `WALKTHROUGH_GPT_SCHEMA_FALLBACK_MODEL` | Server | Provider groups through `getAiProviderServerEnv`; prefer provider fallback, then local fallback output. |
| Local/offline transcription | `WALKTHROUGH_FFMPEG_BIN`, `WALKTHROUGH_WHISPER_BIN`, `WALKTHROUGH_WHISPER_MODEL`, `WHISPER_CPP_BIN`, `WHISPER_CPP_MODEL`, `WALKTHROUGH_WHISPER_ARGS`, `WALKTHROUGH_WHISPER_DEVICE`, `WHISPER_CPP_DEVICE`, `WALKTHROUGH_WHISPER_TIMEOUT_MS`, `WALKTHROUGH_LOCAL_LLM_URL`, `WALKTHROUGH_LOCAL_LLM_MODEL` | Local server/dev | Optional group through `getLocalTranscriptionServerEnv`; invalid configured URLs/timeouts throw redacted setup errors. |
| Enterprise invites/email | `BREVO_API_KEY`, `INVITE_EMAIL_FROM` | Server | Optional group through `getEmailServerEnv`; links should still be created when email is unavailable. |
| Daily crash summary & nightly crons | `CRON_SECRET`, `BREVO_API_KEY`, `ALERT_EMAIL_TO`, `ALERT_EMAIL_FROM` (optional; falls back to `INVITE_EMAIL_FROM`), `CLEANUP_PROFILE` | Server / Cloudflare Pages & `workers/cron` | `/api/internal/crash-summary` sends via Brevo (`https://api.brevo.com/v3/smtp/email`) using `BREVO_API_KEY` (`api-key` header), `ALERT_EMAIL_TO` (recipient), and `ALERT_EMAIL_FROM ?? INVITE_EMAIL_FROM` (sender, accepts `email@domain` or `Display Name <email@domain>`). Missing any of those three returns `200` with `sent: false` without failing the cron. |
| Developer access | `WALKTHROUGH_DEVELOPER_EMAILS` | Server | Optional allowlist; do not treat as an auth substitute. |
| Stress tooling | `STRESS_BASE_URL`, `STRESS_PRIMARY_WALKTHROUGH_ID`, `STRESS_SECONDARY_WALKTHROUGH_ID`, `STRESS_OUTPUT_DIR` | Local script | Local-only. |

## Stripe Account Routing

The Codex Stripe connector may still point at Survey. For Walkthrough work, use
the local Stripe CLI profiles instead:

- `stripe --project-name walkthrough-sandbox ...` for Walkthrough sandbox test
  products, prices, and checkout setup.
- `stripe --project-name walkthrough ...` for the real Walkthrough account.
- `stripe-org each ...` when an audit needs every configured Stripe profile.

Do not use the default Stripe CLI profile for Walkthrough. The default profile is
Survey. Walkthrough sandbox currently has the test pricing catalog. Walkthrough
live has read access through the local CLI and the live pricing catalog was
copied on 2026-06-02. The local live CLI key is an expiring restricted key; do
not put it in Vercel Production as `STRIPE_SECRET_KEY`.

Current live Stripe/Vercel status:

- Walkthrough live prices exist. Vercel Production Stripe env names exist and
  were recently updated, but sensitive values cannot be read back from Vercel.
- The copied live catalog still has dashboard cleanup warnings: several products
  have no default price, the copied legacy `Walkthrough Pro` product is still
  active, and the enterprise usage price metadata still references the sandbox
  meter id even though the price is attached to the live meter.
- The local CLI cannot create/update live webhooks or catalog records because
  Stripe only granted it a restricted `rk_live` key.
- The live webhook endpoint exists at `https://walkthru.tools/api/stripe/webhook`
  and is subscribed to checkout/session and subscription update/delete events.
- Vercel Production has `STRIPE_WEBHOOK_SECRET`, but it is sensitive, so agents
  cannot read it back. Verify it with a real checkout/webhook smoke test or
  replace it if the Stripe endpoint secret is regenerated.
- Verify Vercel Production `STRIPE_SECRET_KEY` is a permanent Walkthrough live
  key with checkout-session and webhook-read permissions, not Survey, sandbox,
  test mode, or the 90-day Stripe CLI key.

Vercel Development and the `codex/parallel-readiness-audit` Preview branch use
Walkthrough sandbox Stripe env values. Production must use live Walkthrough
values only; do not set production to sandbox or test keys.

Use `npm run check:billing` after Stripe or Vercel billing-env changes. It is a
manual local check because it requires the authenticated Stripe and Vercel CLIs.
As of 2026-06-02 it passes, with warnings for sensitive Vercel values and
cosmetic live catalog cleanup blocked by the restricted local Stripe key.

## Error Reporting

- Server actions currently use typed results like `{ ok: false, reason }`.
  Preserve that contract for expected user/action failures.
- Throw for operational misconfiguration only when continuing would make the
  app behave incorrectly, such as missing required Supabase env.
- User-visible reasons should explain the action failure, not expose provider
  responses, SQL details, tokens, paths, or secret values.
- For upload, media, audio, transcription, notes, and share flows, keep errors
  visible through existing alert/banner state. Do not convert visible failures
  into console-only logging.
- No broad route-level error boundary was found in this audit. The only
  route-level fallback found was `apps/web/src/app/walkthroughs/[id]/loading.tsx`.

## Production Observability

`apps/web/src/lib/observability.ts` is the server-only observability foundation.
Use `emitObservabilityEvent` for server actions, route handlers, background AI
workflows, billing callbacks, and storage/admin helpers. The helper returns the
redacted event it logs, and logging is best-effort so it must not change
user-facing action result contracts.

Event names must be lowercase dot-delimited names with at least three segments:
`<domain>.<object>.<outcome>`. Prefer constants from `OBSERVABILITY_EVENTS`.

| Event | Default severity | When to use |
| --- | --- | --- |
| `auth.access.denied` | `warn` | Expected auth or ownership denial that should be counted. |
| `share.resolve.failed` | `warn` | Public share token lookup fails due to backend/RPC error. |
| `share.link.created` | `info` | Share link creation succeeds. |
| `share.link.revoked` | `info` | Share link revocation succeeds. |
| `storage.signed_url.failed` | `error` | Server-side signed URL generation fails. |
| `storage.cleanup.failed` | `warn` | Delete cleanup partially fails after user-visible work continues. |
| `upload.flow.failed` | `error` | Upload orchestration fails after validation. |
| `audio.upload_url.created`, `audio.upload_url.failed` | `info` / `error` | Walkthrough recording upload URL creation succeeds or fails. |
| `audio.storage.attached`, `audio.storage.attach_failed` | `info` / `warn` / `error` | Recording storage path finalization succeeds or is rejected/fails. |
| `audio.recording.deleted`, `audio.recording.delete_failed` | `info` / `warn` / `error` | Recording delete succeeds, is denied, or fails before the typed result returns. |
| `ai.job.queued`, `ai.job.started`, `ai.job.retrying` | `info` | Durable AI workflow state changes before completion. |
| `ai.job.succeeded` | `info` | AI workflow produces accepted output. |
| `ai.job.failed` | `error` | AI workflow reaches a terminal failure. |
| `billing.usage_event.failed` | `warn` | Billing usage capture fails without blocking the user action. |
| `database.query.failed` | `error` | Unexpected database failure outside an expected typed result. |
| `server_action.invoke.failed` | `error` | Unexpected server action exception after mapping the user result safely. |

Pass `requestId` and `workflowId` whenever available. Use `requestId` for a
single HTTP/server-action request and `workflowId` for durable work such as an AI
job id, upload flow id, share-link operation id, or billing usage attempt id.

Redaction is on by default for:

- tokens, bearer headers, cookies, JWTs, and signed URL query values;
- signed URLs, including Supabase storage sign URLs;
- SQL statements and database detail/hint/schema/table/column fields;
- raw provider payloads and provider request/response bodies;
- API keys, service keys, secrets, passwords, and webhook secrets;
- emails unless `allowEmails: true` is explicitly set for a necessary support
  workflow;
- local filesystem paths from stack traces and error messages.

Future-agent rules:

- Do not import the helper into client components.
- Add or reuse an `OBSERVABILITY_EVENTS` constant before adding a new event name.
- Put thrown errors in the `error` field, not in `metadata`, so normalization is
  consistent.
- Do not log raw provider payloads, SQL details, signed URLs, share tokens,
  cookies, API keys, or local paths outside this helper.
- Preserve typed action result shapes; observability should only add server-side
  evidence.
- Keep instrumentation changes narrow and avoid mixing them with UI, migration,
  signer, sync, or provider-strategy work.

Current production action-domain instrumentation starts with
`apps/web/src/app/actions/audio-actions.ts`, limited to walkthrough recording
upload URL creation, storage-path finalization, and atomic deferred recording
deletion. Next domains to instrument with the same pattern:
media upload/delete actions, share-link actions, then AI job route/worker
transitions that do not already emit durable job events.

## Generated Asset Cleanup

`apps/web/src/lib/generated-asset-cleanup.ts` provides the server-only cleanup
path for generated AI outputs. It is conservative by design:

- Dry run is the default. Inspect `planned`, `protectedCurrent`, `failed`, and
  `prunedAttemptMetadataIds` before enabling deletion.
- It only targets generated rows with `generation_job_id`; it must not delete
  current outputs, source recordings, floor assets, or user media uploads.
- Default retention is 30 days for superseded generated files, 30 days for
  soft-deleted generated files, and 90 days for AI job attempt metadata.
- Storage removal is best-effort per object. One failed delete emits
  `storage.cleanup.failed` and does not hide successful deletions in the same
  run.
- Run manually from a server/admin context today. Future cron/scheduled
  automation should call the same utility rather than duplicating retention
  logic.

## Build And Deploy Health

### Audio upload expand/contract rollout

KAL-321 is an explicit compatibility rollout. The restrictive contract SQL is
intentionally outside `supabase/migrations`, so expand cannot apply it.

1. **Expand DB first:** apply
   `20260712022000_audio_upload_quota_reservations.sql`. It adds reservation,
   leased-finalization, an exact-object storage ledger with indexed workspace
   counters, deterministic orphan/legacy backfill, and deletion tombstones.
   Direct authenticated table/Storage writes and deletes remain compatible.
   Observers count direct storage attachment, recording/walkthrough deletion,
   and no-reservation legacy finalization without revoking old capabilities.
2. **Deploy web preflight:** deploy exact-path authorization, finalization, the
   daily cleanup job, and `SUPABASE_SERVICE_ROLE_KEY`. Confirm reservation
   grants, `x-signature` TUS creation, claim/release, targeted cleanup, cron
   cleanup, and quota-denial metrics. Every newly issued capability reserves
   the full 100 MiB bucket cap because signed tokens are not size-bound.
3. **Release compatible mobile:** ship the client that preflights every replay,
   uploads with `x-signature`, routes recording deletion through the
   authenticated server endpoint, and treats expired/busy authorization as
   retryable. New `audioRecording` delete outbox rows must carry
   `walkthrough_id`; existing v1 `{ id }` rows recover it from the owner-scoped
   local recording. They must never update `deleted_at` directly.
4. **Hold a compatibility grace:** wait through the supported old-client window
   and confirm `direct_audio_storage_write`, `direct_audio_delete`,
   `direct_walkthrough_delete`, and `legacy_finalization` metrics are all zero.
   Verify every live object has an exact ledger row, no live row is unclassified
   or tenant-poisoned, and every deleted parent/dependent/reservation/ledger
   identity has a consistent tombstone. Wait at least 28 hours after the ledger
   backfill and latest legacy/direct write while monitoring late TUS completions.
5. **Contract last, separate release:** only after step 4, review/apply
   `supabase/contract/20260712023000_server_validated_audio_finalization.sql`.
   Never place it in the expand PR's migration set. It blocks bearer writes in
   both audio namespaces, protects attached/deletion identity, and flips
   reservation enforcement on. One locked transaction covers the gates and
   restrictive DDL. It refuses to run unless every walkthrough, recording,
   dependent, reservation, exact reference, byte/counter, ledger, membership,
   and tombstone gate passes. Committed Storage rows require final byte metadata;
   the check is deferred so Supabase's rolled-back signed-upload permission
   probe remains compatible.
6. **Deferred purge gate:** keep the cleanup job running. SQL will not claim
   walkthrough tombstones until contract enforcement itself is 28 hours old.
   The worker removes only durable exact object names for recording and
   walkthrough tombstones. Completion re-queries both the ledger and Storage,
   refuses while bytes remain, then hard-cascades the parent while retaining
   the completed audit tombstone. Failed leases remain retryable.

Rollback before step 5 is code-only: retain expand state and redeploy the prior
compatible client/web version. After step 5, execute the tested
`supabase/contract/20260712024000_rollback_server_validated_audio_finalization.sql`
artifact. It restores legacy policies/helpers and disables enforcement while
preserving reservations, ledgers, tombstones, observers, and cleanup state. Do
not hand-edit rollback SQL or drop durable state while capabilities may exist.
Never expose signed upload tokens, paths, provider errors, or service keys in
rollout logs.

`/api/internal/audio-cleanup` runs nightly at 03:00 UTC from a scheduled job in
the shared database (`pg_cron`, `walkthru-audio-cleanup`) and requires
`CRON_SECRET`. Each invocation drains up to five bounded pages in reservation,
recording-tombstone, then walkthrough-tombstone order and reports before/after
backlog age/count metrics. Upload authorization does targeted cleanup for only
its own recording and then restarts full access/membership/identity checks; it
must not synchronously drain the global backlog.

Transient mobile audio upload/finalization failures retain capped backoff
indefinitely while the captured local file exists. A missing local master or
invalid immutable identity is terminal and visible in sync state.

- Default handoff gate: `npm run verify`.
- Use `npm run verify:lint` for lint-sensitive changes, broad refactors, or
  config changes.
- CI runs `npm run verify:lint` and is intentionally no-secret. Do not add
  Supabase service-role keys, provider keys, Stripe secrets, or local Docker
  requirements to the default PR gate.
- Use `npm run check:vercel` before Vercel deploy/debug work. This check only
  inspects the Vercel CLI on `PATH`; it does not install or upgrade global
  packages.
- For web-only operational changes, run at least:
  - `npm run test -w @walkthrough/web -- env`
  - `npm run typecheck -w @walkthrough/web`
  - `npm run build -w @walkthrough/web` when practical
- For mobile env/sync tooling changes, run at least:
  - `npm run test -w @walkthrough/mobile`
  - `npm run typecheck -w @walkthrough/mobile`
- For Supabase migration, RLS, RPC, or storage policy changes, validate against
  the PostgreSQL 17 PGlite harness in
  `apps/web/src/lib/audio-rollout-postgres.test.ts` without Docker, then the
  real linked Walkthru project without applying changes. The harness executes
  the complete expand, contract, and rollback artifacts and behaviorally covers
  policies, triggers, attribution poison, counters, tombstones, claims, and
  purge ordering:
  - `supabase migration list --linked`
  - `supabase db push --linked --dry-run`
  - focused read-only `supabase db query --linked` schema checks
  Applying expand or contract SQL is a separate production rollout step. Never
  use review validation as an implicit `db push`.
- For security/RLS changes, add deterministic, read-only linked schema checks
  and static contract tests. Run post-deploy write-path smoke checks only in the
  explicit rollout window.
- KAL-351/KAL-352 saved-stroke receipts are durable and private, with RLS enabled and
  all direct grants revoked. A receipt stores a 32-byte SHA-256 payload hash
  plus bounded result metadata. Create/update geometry is reconstructed from
  the hashed canonical request; restore metadata must retain the authoritative
  tombstone stroke so replay remains truthful even after later edits. Both the
  request and stored result metadata have a 512 KiB cap, and the batch has a
  20,000-point cap. Retention is
  intentionally indefinite so delayed replay remains truthful. The
  `created_at` index supports measurement and a future explicit client-aware
  cleanup policy; do not delete receipts ad hoc or add TTL cleanup without a
  product replay-window decision.
- Deploy the KAL-351 additive migration only after KAL-187, then KAL-352 after
  KAL-351. Dry-run and advisor
  checks are review-safe; applying it and running linked two-client write
  verification require the explicit production rollout step. No Docker or
  local Supabase database is part of this contract.
- Viewer stress replay is Tier 2 and manual-only. It requires Playwright
  installed manually, a running web app, Supabase service-role auth env, and
  explicit large fixture walkthrough ids. Use
  `docs/audits/viewer-performance-stress-harness.md` as the source of truth and
  keep it out of no-secret CI until fixture/dependency ownership is settled.
- Vercel CLI minimum for current deployment/debug notes: `54.7.1`. Only run a
  global upgrade from an agent session when the repo owner explicitly approves
  it. Recommend one of these when needed:
  - `npm i -g vercel@latest`
  - `pnpm add -g vercel@latest`

## Next Guardrail Candidates

- Migrate existing Stripe, AI, email, and Supabase admin implementation modules
  to the server-only env helper without changing their user-facing behavior.
- Add one route-level or viewer-level error boundary once ownership is clear.
- Normalize server-action operational errors so database/provider details are
  logged server-side and mapped to safe user reasons.
- Capture production build warnings in this doc after the next clean
  `npm run build -w @walkthrough/web`.

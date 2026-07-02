# Security Audit — Walkthrough (and Survey secondary) — 2026-07-01

Read-only audit. Primary target: Walkthrough Next.js 16 monorepo at
`/Users/isaiahcalvo/Projects/Walkthru/.claude/worktrees/bold-khorana-4a0212`.
Secondary (context only): Survey app at `/Users/isaiahcalvo/Desktop/Survey-BetaSafeS2`
(symlink → `/Users/isaiahcalvo/Documents/Projects/Active/Survey-BetaSafeS2`).

Four parallel auditors covered RLS, secrets, abuse/cost, and AI. This document
is the verified synthesis. The four most severe findings were spot-checked
against source; corrections are noted inline.

---

## Executive Summary

Walkthrough's data layer is in good shape: every application table has RLS
enabled with owner-or-org policies, share links are hashed + expiry-constrained,
public share RPCs are `SECURITY DEFINER` and granted only to `service_role`, and
server actions verify ownership before ever using the service-role client. No
committed secrets exist anywhere in the Walkthrough tree or its 339-commit
history. The real gaps are two: (1) there is **no rate limiting anywhere** in the
Walkthrough stack — no middleware limiter, no Upstash dependency, no Vercel WAF
config — so every cost-bearing surface (signup email, public share-asset egress,
Stripe checkout, PDF proxy) can be looped at full speed; and (2) the **Survey
app bakes a real login email + password into its built client bundle** via
`VITE_`-prefixed env vars, and stores an account-wide Supabase access token +
service key on disk. The Survey issues do not touch Walkthrough data but share
the same Supabase account blast radius and the owner's identity. Lower-severity
Walkthrough items are integrity/hygiene: content-row `owner_id` can be spoofed
within a tenant via direct PostgREST calls, AI-generated meeting-note JSON skips
the app's own TipTap content policy, and the public share bundle leaks the
owner's internal UUID. Live confirmation is impossible right now because the
production Supabase project has been paused since Jun 23 — treat all live checks
as UNKNOWN, not safe.

### Coverage by area

- **RLS** — COVERED: all ~35 app tables + storage bucket + RPCs reviewed against
  migrations through `20260603200000` plus the uncommitted erase RPC
  (`20260701090000`). NOT LIVE-VERIFIED: production project paused; no anon key
  in worktree.
- **Secrets** — COVERED: full current-tree scan + git-history needle scan (11
  needles across all 339 commits). NOT COVERED: Vercel dashboard env scoping;
  full-entropy history scan; Survey git history (out of scope).
- **Abuse / cost** — COVERED: all API routes, server actions, Stripe webhook,
  upload caps, share-token entropy, AI cost guards. UNKNOWN: Vercel WAF /
  platform rate limits; production Auth dashboard settings.
- **AI** — COVERED: full AI-usage inventory (Gemini/OpenAI meeting intelligence,
  Deepgram/AssemblyAI STT, dormant TTS), prompt-injection posture, output
  validation, cost guards. UNKNOWN: whether cloud AI is enabled in production;
  whether insights appear on the public `/shared` surface.

### The three email items

- **Walkthru production project paused (Jun 23, id `whykqvjslxprlyztwcbp`)** —
  confirmed as context; all live REST/Auth probes are UNKNOWN, not safe. Un-pause
  before verifying any live fix. Also verify whether anon/service keys were
  rotated after CI/local handling.
- **`rls_disabled_in_public` CRITICAL advisor (id `zgdkyslxbkusexmkfvgd`,
  "survey-test")** — this project belongs to the **Survey** app, not
  Walkthrough. It is NOT reproducible from Survey's migrations (every table there
  enables RLS), so the exposed table was almost certainly created in the
  dashboard/seed data and exists only remotely. The specific table and its row
  sensitivity are UNKNOWN without dashboard/anon-key access. No Walkthrough table
  is affected. Owner must open that project's advisor and enable RLS.
- **High transactional-email bounce rate (May 6, Walkthru project)** — not
  code-assessable here; strongly correlated with the no-captcha/no-throttle
  signup finding below (scripted signups to throwaway/invalid addresses inflate
  bounces). Reviewed from inbox context only.

---

## Findings (critical → low)

### HIGH-1 — No rate limiting anywhere in the Walkthrough stack
- **Files:** `apps/web/src/proxy.ts`, `vercel.json`, `apps/web/package.json`
- **Evidence (verified):** `proxy.ts` only refreshes the Supabase session and
  short-circuits `/shared/` — no throttle. No `upstash`/`ratelimit`/`limiter`
  dependency in either package.json (grep returns nothing). `vercel.json` is
  build-config only (`buildCommand`/`installCommand`/`framework`/
  `outputDirectory`) — no WAF/firewall rules. Every cost-bearing route inherits
  this gap.
- **Fix:** Add `@upstash/ratelimit` + Upstash Redis, wrapped in one
  `limit(kind, key)` helper (key = per-IP for unauthenticated, per-user for
  authenticated mutations, per-org for billing). Enforce a coarse per-IP cap in
  `proxy.ts` and tight per-kind caps at the top of each cost-bearing route. Add
  Vercel WAF/Attack-Challenge rules on `/api/*` and `/shared/*` as an outer
  layer.
- **Verify:** `for i in $(seq 1 50); do curl -s -o /dev/null -w '%{http_code}\n'
  https://<app>/api/billing/checkout -X POST -H 'cookie: <session>'; done` —
  expect 429s after the cap; unit-test `limit()` with a fake clock.

### HIGH-2 — Survey app bakes a real login email + password into the built client bundle
- **Files:** `<Survey>/.env.local`, `<Survey>/src/contexts/AuthContext.jsx`,
  `<Survey>/dist/assets/main-D1krimqL.js`, `<Survey>/dist/assets/PDFViewer-DqfqLCFW.js`
- **Evidence (verified, with correction):** `.env.local` defines
  `VITE_DEV_AUTO_LOGIN_EMAIL` and `VITE_DEV_AUTO_LOGIN_PASSWORD`. Because of the
  `VITE_` prefix, Vite statically inlines them into any build. Confirmed present
  in the built bundle: `dist/assets/main-D1krimqL.js` and `PDFViewer-DqfqLCFW.js`
  both contain `VITE_DEV_AUTO_LOGIN_EMAIL:"isaiahcalvo123@gmail.com"` and a real
  password literal. **Correction to the original finding:** the password baked
  into `dist/` is `Dev-JyZ...N!9` (24 chars), which differs from the *current*
  `.env.local` value (`Sv!W...za9x`, 19 chars) — the built bundle carries a
  stale-but-real credential from an earlier build. Either way a working-looking
  password is shipped in plaintext. `AuthContext.jsx:95` gates only the
  localStorage override behind `import.meta.env.DEV`; lines 108-109 fall back to
  the inlined env vars, and the strings are in the bundle regardless of the
  runtime guard. `dist/` is gitignored (not committed), but if packaged into a
  distributed Electron build the password ships with it.
- **Fix:** Drop the `VITE_` prefix (or wrap the whole credential source +
  auto-login call in `if (import.meta.env.DEV)` so it tree-shakes out of prod),
  delete `dist/`, rebuild, and **rotate the owner's Supabase account password** —
  both the current one and the stale one already exist in artifacts.
- **Verify:** After rebuild, in the Survey repo root:
  `for P in 'Dev-JyZupVwEziMlbN8DdN!9' "$(grep '^VITE_DEV_AUTO_LOGIN_PASSWORD=' .env.local | cut -d= -f2)"; do grep -rqF -- "$P" dist/ && echo "LEAK:$P" || echo CLEAN; done`
  — must print CLEAN for both.

### HIGH-3 — Public share-asset route re-downloads full asset every request, `no-store`, no rate limit
- **File:** `apps/web/src/app/api/shared/[token]/asset/route.ts`
- **Evidence (verified):** Unauthenticated (token-bound). On every GET it uses
  the admin service-role client to `.download()` the whole object, buffers it via
  `await file.arrayBuffer()` (line 83), and sets `Cache-Control: no-store`
  (line 178). Range requests download the whole file first, then `.slice()`. No
  CDN caching, no rate limit. Anyone holding a (forwardable) share link can loop
  GETs, each a fresh Supabase Storage egress + full in-memory buffer of up to a
  100 MB asset.
- **Fix:** (1) Redirect to a short-lived Supabase signed URL, or stream the
  download body instead of buffering the full `arrayBuffer`; (2) set cacheable
  `public, max-age=300` for public share assets so the CDN absorbs repeats;
  (3) add per-IP + per-token rate limiting (e.g. 60/min) at the top of
  `serveSharedAsset`.
- **Verify:** `curl -s -o /dev/null -w '%{http_code} %{size_download}\n'
  'https://<app>/api/shared/<token>/asset?path=<p>'` in a tight loop — expect 429
  after the cap and CDN/cache hits (no fresh Storage download in logs). Live
  check UNKNOWN until the project is un-paused.

### HIGH-4 — Signup / auth flows have no CAPTCHA and no app-level throttle (drives the bounce rate)
- **Files:** `apps/web/src/app/auth/actions.ts`, `supabase/config.toml`
- **Evidence (verified):** `signUpAction` (line 22) calls
  `supabase.auth.signUp({ email, password })` (line 30) with no CAPTCHA token and
  no server-side throttle; email is only `.trim()`-validated. `config.toml` has
  `[auth.captcha]` commented out (line 207) and `email_sent = 2` (line 192) — but
  that is LOCAL dev config; production Auth settings are UNKNOWN (project paused).
  A script can loop signups with throwaway/invalid addresses, each triggering a
  confirmation email — matching the May 6 bounce-rate warning.
- **Fix:** Enable hCaptcha/Turnstile on signup + password-reset + magic-link in
  the production Supabase Auth dashboard, gate `signUpAction` behind a per-IP
  limiter (~5/hour), add server-side email-format validation, and confirm the
  production `email_sent` limit is conservative.
- **Verify:** Attempt >5 signups/hour from one IP → expect rejection; confirm
  Supabase Auth logs show CAPTCHA enforcement. Production values UNKNOWN until
  un-paused.

### MEDIUM-1 — Survey: account-wide Supabase access token + service key for the RLS-off project on disk
- **File:** `<Survey>/.env.test` (untracked/gitignored — good)
- **Evidence:** Contains `SUPABASE_ACCESS_TOKEN` (`sbp_…abf3`, account-wide over
  ALL Supabase projects including Walkthrough's), `SUPABASE_TEST_SERVICE_KEY`
  (service_role JWT) and `SUPABASE_TEST_ANON_KEY` for project
  `zgdkyslxbkusexmkfvgd` — the exact project flagged CRITICAL
  `rls_disabled_in_public`. With RLS off, even the anon key grants full read/write
  of the exposed table.
- **Fix:** Enable RLS on the flagged table (see owner actions), replace the
  `sbp_` PAT with a fine-grained scoped token, rotate the survey-test service key
  after the RLS fix. Keep all three out of git (already are).
- **Verify:** Supabase dashboard → project `zgdkyslxbkusexmkfvgd` → Advisors →
  security: `rls_disabled_in_public` must clear; then
  `curl -s 'https://zgdkyslxbkusexmkfvgd.supabase.co/rest/v1/<table>?select=*' -H 'apikey: <anon>'`
  returns `[]` or a permission error, not rows.

### MEDIUM-2 — AI-generated meeting-notes documentJson bypasses the app's TipTap content-security policy
- **Files:** `apps/web/src/lib/meeting-notes-job-worker.ts`,
  `packages/shared/src/meeting-intelligence.ts`,
  `apps/web/src/lib/walkthrough-read-model/meeting-normalizers.ts`,
  `apps/web/src/lib/tiptap-content-security.ts`
- **Evidence:** User-edited notes are validated via `assertSafeTipTapContent`
  (blocks image nodes with external/data/blob/js srcs; only `/api/` paths
  allowed). But the AI path upserts `meeting.insight.documentJson` directly into
  `transcript_insights` (`meeting-notes-job-worker.ts:223`) with no such check;
  the only sanitizers verify top-level `type==='doc'` and that content items are
  objects — nested `{type:'image',attrs:{src:'https://…'}}` passes through. The
  transcript is user/speaker-influenced (cues editable), so prompt injection can
  steer the model's `documentJson`. Prompt hardening exists but is not a
  guarantee.
- **Fix:** Run `assertSafeTipTapContent(meeting.insight.documentJson)` before the
  upsert (or enforce a node-type allowlist); on failure fall back to
  `buildMeetingDocumentJson(sections)`. Optionally apply the allowlist on the
  read path too.
- **Verify:** Unit test in `meeting-notes-job-worker.test.ts` mocking
  `generateMeetingIntelligence` to return an image node with an external src;
  assert the persisted `document_json` has no image node. `npm run test:web`.

### MEDIUM-3 — Billing checkout has no rate limit; loops create unbounded pending orgs + Stripe sessions
- **Files:** `apps/web/src/app/api/billing/checkout/route.ts`,
  `apps/web/src/lib/organizations.ts`
- **Evidence:** POST is authenticated (`requireUser()`) but not rate-limited. For
  `enterprise` it calls `createPendingEnterpriseOrganization`, which INSERTs a new
  `organizations` row every call, then creates a Stripe checkout session. One
  logged-in user can loop this to spam pending org rows and generate unlimited
  Stripe sessions.
- **Fix:** Per-user rate limit (~5/min) at route top; reuse/upsert a single
  pending enterprise org per user; cap pending-org count per user.
- **Verify:** Loop `POST /api/billing/checkout {plan:'enterprise'}` 20× with one
  session → 429 after cap and only one pending org row
  (`select count(*) from organizations where created_by=<uid> and billing_status='pending'`).

### MEDIUM-4 — Floor-asset PDF route: unbounded in-memory cache + full-file buffering
- **File:** `apps/web/src/app/api/floor-assets/[assetId]/file/route.ts`
- **Evidence:** `const pdfCache = new Map()` (line 23) with a 5-min TTL but NO
  max entry count / byte bound; each miss buffers the full PDF ArrayBuffer
  (line 172). Authorization is correct (RLS user client runs before cache read),
  but browsing many large PDFs grows heap without bound → OOM risk on serverless.
- **Fix:** Bound the cache (LRU by entries or total bytes); stream the download
  body instead of `arrayBuffer()`; consider signed URL + CDN.
- **Verify:** Request many distinct large assetIds, watch function memory,
  confirm eviction; unit-test the LRU bound.

### LOW-1 — Content-row `owner_id` can be spoofed within a tenant via direct PostgREST
- **File:** `supabase/migrations/20260603150000_harden_cross_tenant_rls.sql`
- **Evidence:** `annotations_owner_or_org_all`, `nodes_owner_or_org_all`,
  `media_assets_owner_or_org_all`, etc. check only
  `private.current_user_can_write_walkthrough(walkthrough_id)`. The BEFORE trigger
  validates only that the *claimed* `new.owner_id` can write the walkthrough. An
  org member calling PostgREST directly can INSERT rows with another member's
  `owner_id` (bounded to the same tenant). Server actions set
  `owner_id = user.id` correctly, so only direct API calls are affected —
  integrity/attribution weakness, not cross-tenant exposure.
- **Fix:** Add `and owner_id = (select auth.uid())` to the WITH CHECK of the
  owner_or_org write policies.
- **Verify:** As org member A, direct PostgREST insert into `annotations` with
  `owner_id = B` on a shared walkthrough → expect RLS violation after fix
  (currently succeeds).

### LOW-2 — Public share bundle returns owner's auth UUID + unusable audio/transcript storage paths
- **File:** `supabase/migrations/20260603170000_harden_share_links_and_storage_reads.sql`
- **Evidence:** `get_public_share_walkthrough(text)` returns `w.owner_id` and
  serializes `audio_recordings.storage_path` / `transcripts.storage_path`. This
  feeds the unauthenticated `/shared/<token>` page. The asset proxy only serves
  floor/media paths, so audio/transcript paths are non-fetchable but still
  disclosed. No credential leak, but `owner_id` is an internal identifier the
  viewer doesn't need.
- **Fix:** Drop `owner_id` from the public CTE; omit `storage_path` from the
  public audio/transcript CTEs.
- **Verify:** Call the RPC as service_role; assert returned JSON has no
  `owner_id` and audio/transcript entries have no `storage_path`; confirm
  `/shared/<token>` still renders.

### LOW-3 — Per-plan storage quota not DB-enforced on the signed-upload path
- **File:** `supabase/migrations/20260603181000_restore_signed_upload_insert_policy.sql`
- **Evidence:** The hardening migration's size/quota INSERT policy was replaced
  with `with check (bucket_id = 'walkthrough-assets' and
  (storage.foldername(name))[1] = (select auth.uid())::text)` — no size/quota
  predicate (size metadata unavailable at `createSignedUploadUrl` policy time).
  Bucket-level `file_size_limit` (100 MB) still caps single files; total plan
  quota is only enforced in app preflight/finalize. A client minting signed
  upload URLs directly can exceed its plan allotment (bounded to its own uid
  folder).
- **Fix:** Add a server finalize step that checks cumulative usage via
  `private.current_walkthrough_storage_usage_bytes()` and reaps over-quota
  objects, or route uploads through a server action that stamps size metadata.
- **Verify:** As a free-tier user, mint signed upload URLs to push usage over the
  cap; confirm finalize rejects/reaps.

### LOW-4 — Gemini API key sent as a URL query parameter
- **File:** `apps/web/src/lib/meeting-intelligence-server.ts`
- **Evidence:** Request URL built as `…:generateContent?key=<GEMINI_API_KEY>`.
  Keys in query strings can leak into fetch error messages, proxy/egress logs,
  and observability capture (`apps/web/src/lib/observability.ts` exists).
- **Fix:** Send the key in the `x-goog-api-key` header; keep the URL key-free.
- **Verify:** `grep -n 'key=' apps/web/src/lib/meeting-intelligence-server.ts`
  returns no key-in-URL; `npm run test:web` still passes.

### LOW-5 — Raw, unvalidated LLM responses persisted to `transcript_insights.raw_output`
- **File:** `apps/web/src/lib/meeting-notes-job-worker.ts`
- **Evidence:** Line 224 stores `raw_output: meeting.rawOutput` (full provider
  JSON up to a 2 MB cap) per insight row. Attacker-influenceable arbitrary text;
  no client-facing select reads it today (exposure nil), but any future
  admin/export/shared render without treating it as untrusted re-opens injection,
  and it inflates row size/cost.
- **Fix:** Truncate to ~50 KB or store only provider metadata + a hash; keep out
  of all client selects.
- **Verify:** `grep -rn 'raw_output' apps/web/src` — confirm it never appears in
  a response select and the worker stores a bounded value.

### LOW-6 — Service-role client used inside AI enqueue server actions
- **Files:** `apps/web/src/app/actions/transcript-actions.ts`,
  `apps/web/src/app/actions/tts-actions.ts`
- **Evidence:** Both call `createSupabaseAdminClient()` to enqueue/claim
  `ai_jobs` after an ownership check on the RLS client. Checks are correct today
  (`.eq('owner_id', user.id)` on the user-scoped client), but every write after
  that point runs with RLS bypassed, so a future refactor dropping/reordering the
  check silently becomes a cross-tenant write primitive.
- **Fix:** Perform inserts/claims via the user-scoped client or a SECURITY
  DEFINER RPC that re-derives `owner_id` from `auth.uid()`; if admin stays, pass
  the already-verified row (not raw ids) and mark the check load-bearing.
- **Verify:** `grep -n 'createSupabaseAdminClient' apps/web/src/app/actions/*.ts`
  — confirm each use is preceded by an owner-scoped fetch; add a test that
  enqueue with a foreign id returns `ok:false`.

### LOW-7 — Walkthrough dev-only fallback reads `SUPABASE_SERVICE_ROLE_KEY` from `.env.local` outside the validated env path
- **File:** `apps/web/src/lib/supabase-admin.ts` (lines 7-34)
- **Evidence:** `readDevRootEnv()` walks cwd/`../`/`../../` for `.env.local` and
  hand-parses the service-role key, bypassing `server-env.ts`. Mitigated by
  `import "server-only"`, a hard `NODE_ENV==='production' → undefined` guard, and
  no client component importing it. Residual risk: a monorepo/worktree layout
  could pick up a stray parent `.env.local`.
- **Fix:** Route the dev fallback through `getSupabaseServiceRoleEnv` in
  `server-env.ts`, or log which file it read from.
- **Verify:** Confirm no `use client` file imports `supabase-admin`, and a
  `NODE_ENV=production` run returns undefined from the fallback.

### LOW-8 (Survey) — `usage_metrics` / `project_status` INSERT policies use `WITH CHECK (true)`
- **Files:** `<Survey>/supabase/migrations/20241223000002_create_usage_metrics.sql`,
  `20241224000001_fix_webhook_rls.sql`
- **Evidence:** INSERT policies use `WITH CHECK (true)`; SELECT is correctly
  scoped to `auth.uid() = user_id`. Any authenticated caller can insert
  usage/quota/status rows for another user_id, corrupting quota accounting.
  Secondary app.
- **Fix:** `WITH CHECK (auth.uid() = user_id)`, or revoke INSERT and write via
  SECURITY DEFINER / service role.
- **Verify:** As user A insert with `user_id = B` → expect policy violation after
  fix.

### LOW-9 (Survey) — Production anon key hardcoded in a git-tracked bootstrap script
- **File:** `<Survey>/scripts/bootstrap-dev-env.mjs`
- **Evidence:** Hardcodes `VITE_SUPABASE_URL` (`cvamwtpsuvxvjdnotbeg`) + full anon
  JWT (tracked). Safe only if every public table in that project has RLS enabled
  — UNKNOWN, and the sibling project already has a confirmed RLS-off CRITICAL.
- **Fix:** Acceptable only after confirming RLS on all public tables in
  `cvamwtpsuvxvjdnotbeg`; otherwise source from an untracked file.
- **Verify:** Advisor on `cvamwtpsuvxvjdnotbeg` shows zero
  `rls_disabled_in_public`.

---

## RLS coverage matrix (Walkthrough)

All tables have RLS enabled. "write" = owner_or_org via
`private.current_user_can_write_walkthrough`; "shared_select" = read via
`private.current_user_has_active_walkthrough_share`. OK unless noted.

| Object | RLS | Policy summary | Scope | Status |
|---|---|---|---|---|
| profiles | yes (force no) | select/update self; insert via definer trigger | id=auth.uid() | OK |
| walkthroughs | yes | owner_or_org ALL + shared_select | uid+org | OK |
| walkthrough_shares | yes | owner ALL (must own wt) + invitee self-select; client writes REVOKED | uid/email | OK |
| share_links | yes | owner ALL; sha256 token_hash; 30-day expiry; client writes REVOKED; resolve RPCs service_role-only | uid | OK |
| floors | yes | owner_or_org write + shared_select | via parent | OK |
| floor_assets | yes | owner_or_org write + shared_select; storage_path unique | scoped | OK |
| node_types | yes | owner_or_org (wt-bound/global) + shared_select | scoped | OK |
| nodes | yes | owner_or_org write + shared_select | scoped | OK (owner_id spoof — LOW-1) |
| notes / note_links | yes | owner_or_org write + shared_select | scoped | OK |
| media_assets | yes | owner_or_org write + shared_select; storage_path unique | scoped | OK |
| audio_recordings / audio_ranges | yes | owner_or_org write + shared_select | scoped | OK |
| sync_operations / sync_conflicts | yes | owner ALL (owner_id=auth.uid) | uid | OK |
| transcripts | yes | owner_or_org write + shared_select | scoped | OK |
| transcript_insights | yes | owner_or_org ALL + shared_select | scoped | OK (AI JSON — MED-2) |
| transcript_cues | yes | owner_or_org ALL; shared_select dropped by design | scoped | OK |
| action_items / movement_paths | yes | owner_or_org write + shared_select | scoped | OK |
| templates | yes | owner_or_org ALL | uid/org | OK |
| annotations | yes | owner_or_org ALL; erase RPC invoker+owner-checked | scoped | OK (owner_id spoof — LOW-1) |
| billing_usage_events | yes | select owner_or_org; insert REVOKED (server-only) | uid/org | OK |
| billing_plan_requirements | yes | SELECT true to authenticated; anon REVOKED | public reference | OK (intentional) |
| organizations | yes | select member/creator; insert creator; update owner via definer | scoped | OK |
| organization_members | yes | select self/member; admin writes; client writes REVOKED; is_org_member definer (no recursion) | scoped | OK |
| organization_invites | yes | select admin-or-self-email; admin writes; client writes REVOKED | role/email | OK |
| organization_usage_events | yes | select/insert member; insert REVOKED in lockdown | scoped | OK |
| ai_jobs / ai_job_attempts | yes | owner_or_org SELECT; insert/update REVOKED; claim RPC service_role-only | scoped | OK |
| tts_assets | yes | owner_or_org ALL; insert/update REVOKED | scoped | OK |
| template_share_invites | yes | sender + recipient-email scoped; storage read scoped to pending invite | uid/email | OK |
| storage: walkthrough-assets | private, 100MB cap | owner keyed on foldername[1]=auth.uid(); shared read via definer | uid+ownership | OK (plan quota app-only — LOW-3) |
| RPC resolve_share_link / get_public_share_walkthrough | — | SECURITY DEFINER, search_path pinned, token_hash + expiry, EXECUTE service_role only | token-bound | OK (leaks owner_id — LOW-2) |
| RPC get_walkthrough_for_share | — | legacy definer; EXECUTE revoked from all | n/a | OK (superseded) |
| RPC erase_annotation_strokes | — | SECURITY INVOKER, search_path='', auth.uid()+owner_id checks, row lock, caps | uid | OK |
| RPC claim_ai_job | — | INVOKER; EXECUTE service_role only | n/a | OK |
| private.* helpers | — | DEFINER, search_path pinned; arbitrary-user variants revoked | uid | OK |

NOT LIVE-VERIFIED: production project paused; no anon key in worktree — runtime
confirmation that no public table is anon-readable is UNKNOWN.

---

## Rate-limit recommendations

1. **One shared helper** — `@upstash/ratelimit` + Upstash Redis, `limit(kind, key)`.
2. **Coarse per-IP global cap** in `proxy.ts` (e.g. 100 req / 10s).
3. **Per-kind caps** at each cost-bearing entry point:
   - `signUpAction` / password-reset / magic-link: 5 / hour / IP (+ CAPTCHA).
   - `/api/shared/[token]/asset`: 60 / min / IP + per-token.
   - `/api/billing/checkout`: 5 / min / user.
   - `/api/floor-assets/[assetId]/file`: 60 / min / user.
4. **Vercel WAF / Attack Challenge** on `/api/*` and `/shared/*` as an outer layer.
5. Do not rely on `config.toml` alone — those are local dev values; production
   Auth limits live in the dashboard.

---

## AI guardrails for later

- **Enforce the TipTap content policy on AI output** (MED-2) — same allowlist as
  the user-edit path; fall back to section-built doc on failure.
- **Move the Gemini key to a header** (LOW-4).
- **Bound `raw_output`** and keep it out of client selects (LOW-5).
- **Prefer RLS/definer RPC over the admin client** in enqueue actions (LOW-6).
- **Re-audit the TTS worker when the provider call lands** — the execution path
  is currently dormant; its provider call + output handling are UNKNOWN.
- **Confirm insights are excluded from `/shared`** — if they ever surface there,
  MED-2 escalates from collaborator-injection to public-viewer impact.
- Existing good posture to preserve: transcript wrapped in
  BEGIN/END_UNTRUSTED delimiters, JSON-schema response format on the OpenAI path,
  2 MB provider-response cap, per-user AI cost guards (2 active / 8 hourly /
  daily caps), global cloud-AI kill switch, no `dangerouslySetInnerHTML` anywhere.

---

## Action checklist

### (a) Owner-only (dashboard / billing / rotation)

1. **Rotate the Survey owner's Supabase account password** — a real password is
   baked into `dist/` (both current and a stale build). Do this regardless of
   whether Electron artifacts shipped.
2. **Enable RLS on the flagged table in project `zgdkyslxbkusexmkfvgd`
   (survey-test)** and add owner-scoped policies or revoke anon/authenticated —
   clears the CRITICAL advisor.
3. **Un-pause the Walkthru production project (`whykqvjslxprlyztwcbp`)** so live
   fixes can be verified; then confirm whether anon/service keys were rotated
   after CI/local handling.
4. **Enable CAPTCHA (hCaptcha/Turnstile)** on signup, password-reset, magic-link
   in the Walkthru production Auth settings; set a conservative `email_sent`
   limit (addresses the May 6 bounce warning).
5. **Replace the Survey account-wide `sbp_` PAT** with a fine-grained scoped
   token; rotate the survey-test service key after the RLS fix.
6. **Add Vercel WAF / Attack-Challenge rules** on `/api/*` and `/shared/*`; audit
   Vercel dashboard env var scoping (prod vs preview vs dev).
7. Run the Supabase security advisor on Survey project `cvamwtpsuvxvjdnotbeg`
   (whose anon key is committed) and confirm zero `rls_disabled_in_public`.

### (b) Code fixes ready on approval

1. Add the rate-limit helper + enforce it in `proxy.ts` and per cost-bearing
   route (HIGH-1).
2. Drop the `VITE_` prefix / DEV-gate the Survey auto-login credentials, delete
   `dist/`, rebuild (HIGH-2).
3. Share-asset route: stream body + cacheable header + per-IP/token limit
   (HIGH-3).
4. `signUpAction`: CAPTCHA token + per-IP limiter + email-format validation
   (HIGH-4).
5. Enforce `assertSafeTipTapContent` on AI `documentJson` before persist (MED-2).
6. Bound the floor-asset PDF cache (LRU) + stream instead of full-buffer (MED-4);
   add `owner_id = auth.uid()` to owner_or_org WITH CHECK (LOW-1); move Gemini key
   to header (LOW-4).

---

## UNKNOWNs (must not be assumed safe)

- Live REST/Auth probes against Walkthru prod — project paused since Jun 23.
- The exact table/rows behind the survey-test `rls_disabled_in_public` CRITICAL,
  and whether that project holds production data.
- RLS status of Survey project `cvamwtpsuvxvjdnotbeg`.
- Vercel dashboard env var scoping and any platform-level WAF/rate limits.
- Whether the Survey `dist/` (with baked credentials) was ever packaged into a
  distributed Electron build.
- Whether cloud AI is enabled in Walkthru production; whether insights appear on
  `/shared`.
- Full-entropy git-history scan (only 11 known-prefix needles were searched) and
  Survey git history (out of scope).
- Applied-DB state of the uncommitted annotation-erase migration on any remote.

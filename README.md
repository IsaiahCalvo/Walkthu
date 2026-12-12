# Walkthru

Walkthru is the site walk app of the [Kal Voe Suite](https://kalvoe.com), with
[Plot](https://github.com/IsaiahCalvo/Plot) and
[Survey](https://github.com/IsaiahCalvo/Survey). It records photos, notes and
audio at points on a floor plan, offline first, with a web app at
[walkthru.kalvoe.com](https://walkthru.kalvoe.com) and an Expo field app for
iOS and Android.

| | |
|---|---|
| User guide | [kalvoe.com/docs/walkthru](https://kalvoe.com/docs/walkthru) |
| Developer guide (architecture, `.kvjob`, APIs) | [kalvoe.com/docs/developers](https://kalvoe.com/docs/developers) |
| AI agents and MCP | [kalvoe.com/docs/agents](https://kalvoe.com/docs/agents) |
| Changelog | [kalvoe.com/changelog](https://kalvoe.com/changelog) |
| Security | [kalvoe.com/security](https://kalvoe.com/security) |
| Support | [kalvoe.com/support](https://kalvoe.com/support) |

## Workspace

- `apps/web` - Vite and React single-page web app, with Cloudflare Pages Functions for its API.
- `apps/mobile` - Expo iOS/Android capture app for local-first field use.
- `packages/shared` - Shared Phase 1 types and sync/audio/storage helpers.
- `supabase` - Supabase CLI config and database/storage migration.

## Commands

```bash
npm install
npm run dev:web
npm run dev:mobile
npm run test
npm run test:web
npm run test:shared
npm run test:mobile
npm run typecheck
npm run lint
npm run build
npm run verify
```

`npm run test` runs shared, web, and mobile tests. `npm run verify` is the
default handoff gate for agents: tests, typecheck, and build. `npm run
verify:lint` is the stricter handoff gate and also runs ESLint.

For parallel-agent work, start with `docs/parallel-work-readiness.md`. It maps
the high-conflict files, safe ownership areas, and recommended issue batches.
Use `docs/linear-agent-ready-issue-template.md` when creating Linear issues for
agents so ownership, forbidden paths, verification, and handoff expectations are
clear up front.
Server actions are split by domain under `apps/web/src/app/actions/`; new code
should import the specific domain module instead of the compatibility barrel.

The web app expects Supabase public env vars in `apps/web/.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
NEXT_PUBLIC_APP_URL=http://localhost:3000
# Optional: sign-in buttons to show, once switched on in Supabase Auth.
# See docs/SIGN-IN.md.
AUTH_OAUTH_PROVIDERS=
# Optional public Turnstile key. Configure the matching secret in Supabase Auth.
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
```

Enterprise invite emails are optional. If these are missing, the app still
creates invite links in the workspace admin page:

```bash
BREVO_API_KEY=...
# Set after Brevo verifies the sender. Takes precedence for invites, mentions, and alerts.
KALVOE_EMAIL_FROM=
INVITE_EMAIL_FROM="Walkthrough <invites@yourdomain.com>"
```

The mobile app expects the same values with Expo public names:

```bash
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
EXPO_PUBLIC_APP_URL=http://localhost:3000
```

Server-validated audio finalization requires the Supabase service role on the
web deployment; it is never exposed to Expo or browser code:

```bash
SUPABASE_SERVICE_ROLE_KEY=...
CRON_SECRET=...
```

Production rollout is expand/contract: apply the reservation/lease migration,
deploy web preflight and cleanup cron, release signed-TUS mobile, then wait
through both the old-client window and a 28-hour capability horizon. Expand
keeps legacy writes available and measures them; restrictive SQL and its tested
rollback stay in `supabase/contract/` for separate releases. See
`docs/operational-guardrails.md`.

Other optional server-only integrations are validated as provider groups and
remain disabled when unset in local development:

```bash
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
RESEND_API_KEY=...
DEEPGRAM_API_KEY=...
OPENAI_API_KEY=...
GEMINI_API_KEY=...
WALKTHROUGH_WHISPER_BIN=...
WALKTHROUGH_WHISPER_MODEL=...
```

Do not prefix secret-bearing values with `NEXT_PUBLIC_` or `EXPO_PUBLIC_`.

## Supabase

The Phase 1 schema, RLS policies, private storage bucket, future tables, and
storage policies live in `supabase/migrations`.

Walkthru database work uses the real linked Supabase project. Review schema and
migration state read-only before deploy; do not require a local Docker database:

```bash
supabase migration list --linked
supabase db push --linked --dry-run
supabase db query --linked "select current_setting('server_version');"
```

`db push --dry-run` must show only the intended expand migration. Applying a
migration is a separate production rollout step after review, backup, and
deployment sequencing; read-only validation must never be replaced with an
implicit `db push`. The KAL-321 contract SQL under `supabase/contract/` is
applied separately only after its old-client and upload-capability grace.

## Viewer Stress Replay

The authenticated viewer stress replay is a manual Tier 2 harness, not a normal
CI gate. Start the web app, install Playwright temporarily, and provide
service-role auth plus large fixture walkthrough ids:

```bash
npm run dev:web
npm install --no-save playwright
STRESS_BASE_URL=http://localhost:3000 \
STRESS_PRIMARY_WALKTHROUGH_ID=<large-primary-walkthrough-id> \
STRESS_SECONDARY_WALKTHROUGH_ID=<secondary-walkthrough-id> \
STRESS_OUTPUT_DIR=output/viewer-stress-replay/$(date +%Y%m%d-%H%M%S) \
node apps/web/scripts/viewer-stress-replay.mjs
```

The script preflights required env and fixture ids with redacted setup errors.
See `docs/audits/viewer-performance-stress-harness.md` for fixture scale,
metrics, thresholds, and current blockers for making this no-secret.

## Final Deployment

Before going public, run through `docs/final-deployment-checklist.md`. It tracks
the items that are easy to forget: Supabase production setup, Stripe live price
IDs, webhooks, AI keys, plan limits, Vercel env vars, and final test passes.

## Vercel deploys

Production (walkthru.kalvoe.com) now runs on Cloudflare Pages: see
`docs/deploy/cloudflare-pages.md`. The Vercel notes below describe the
earlier setup.

Two Vercel projects deploy the web app from `master`: `walkthrough`
(walkthru.tools) and `walkthu-nightly`. The account is on Vercel's Hobby plan,
which allows 100 deploys a day across every project, Survey's included. Past
that, merges get no deploy until the day rolls over.

To save deploys, both projects set their Root Directory to `apps/web`, with
"skip unaffected projects" on (KAL-807). `apps/web/vercel.json` is the file
Vercel reads. A merge that changes no file under `apps/web`, `packages/` or the
lockfile entries they use (for example, a phone-only change in `apps/mobile`)
starts no deploy, and Vercel doesn't count it. A change outside the workspaces
(docs, root files) still deploys both. An Ignored Build Step would not help:
Vercel counts a build it cancels as a full deploy. Only `master` deploys:
`git.deploymentEnabled` turns off every other branch (`claude/`, `codex/` and
the rest), so pushes to work branches start no preview build.

## Mobile Notes

Background audio must be validated with a standalone or development build on
real devices. Expo Go is not sufficient for final lock-screen/background
recording verification.

## Optional: Drawio Extension (experimental, default OFF)

Phase 03.5 ships a custom drawing canvas (pen / highlighter / eraser) as the
real drawing experience. To experiment with the
[`@rcode-link/tiptap-drawio`](https://github.com/radans/tiptap-drawio-extension)
diagrams.net embed instead, behind a feature flag:

1. **Install the package** (it is intentionally NOT a default dependency):

   ```bash
   npm install --workspace @walkthrough/web @rcode-link/tiptap-drawio@1.0.21
   ```

2. **Enable the flag** in `apps/web/.env.local`:

   ```bash
   NEXT_PUBLIC_ENABLE_DRAWIO=1
   ```

3. **Rebuild and restart** the web app (Next bakes `NEXT_PUBLIC_*` at build
   time):

   ```bash
   cd apps/web && npm run build && npm run dev
   ```

**Known risk — spike-and-bail.** `@rcode-link/tiptap-drawio@1.0.21` declares
peer-dep `@tiptap/core ^2.0.0-beta.220` and the project ships TipTap 3.22.5.
The package was last published 2024-03-09, before TipTap 3 stable. Whether the
extension actually registers at runtime is unverified. The flag-on path is a
spike: if the dynamic load or schema registration throws, the editor silently
falls back to the custom canvas (the Draw button still works).

Watch the browser console for one of:

- `[drawio:editor] loaded at module scope — flag-on path engaged` — extension
  loaded successfully (does not guarantee the surface renders correctly).
- `[drawio:editor] failed at module scope, falling back to custom canvas
  (Plan 07)` — expected fallback path; package missing or peer-dep
  incompatibility tripped registration.

Leave the flag unset (or `0`) for the supported shipping experience.

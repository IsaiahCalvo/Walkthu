# Walkthrough

Offline-first site walkthrough capture with a Next.js web companion and an Expo
mobile field app.

## Workspace

- `apps/web` - Next 16 setup/review companion with Supabase SSR auth.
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
npm run verify:supabase:local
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
```

Enterprise invite emails are optional. If these are missing, the app still
creates invite links in the workspace admin page:

```bash
RESEND_API_KEY=...
INVITE_EMAIL_FROM="Walkthrough <invites@yourdomain.com>"
```

The mobile app expects the same values with Expo public names:

```bash
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

Optional server-only integrations are validated as provider groups and remain
disabled when unset in local development:

```bash
SUPABASE_SERVICE_ROLE_KEY=...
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

Apply after linking/logging into Supabase:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Local migration/RLS validation needs Docker running because the Supabase local
DB is a Docker container on `127.0.0.1:54322`:

```bash
npm run supabase:start
npm run verify:supabase:local
```

`verify:supabase:local` runs `supabase db reset` followed by `supabase db lint
--local --schema public --fail-on error`. It does not need remote project
secrets, but it does require the Supabase CLI and local Docker. The repo carries
a no-op `supabase/seed.sql` because local reset is configured to load a seed
file.

For security/RLS migrations, run the local Supabase gate first, then run focused
SQL smoke checks against `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
or through `supabase db shell --local`.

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
SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
WALKTHROUGH_DEVELOPER_EMAILS=<fixture-owner-email> \
STRESS_OUTPUT_DIR=output/viewer-stress-replay/$(date +%Y%m%d-%H%M%S) \
node apps/web/scripts/viewer-stress-replay.mjs
```

The script preflights required env and fixture ids with redacted setup errors.
Use `STRESS_MAX_PDF_OPEN_MS` and `STRESS_MAX_CACHED_TAB_SWITCH_MS` only when
establishing a new fixture baseline. See
`docs/audits/viewer-performance-stress-harness.md` for fixture scale, metrics,
thresholds, and current blockers for making this no-secret.

## Final Deployment

Before going public, run through `docs/final-deployment-checklist.md`. It tracks
the items that are easy to forget: Supabase production setup, Stripe live price
IDs, webhooks, AI keys, plan limits, Vercel env vars, and final test passes.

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

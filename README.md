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
npm run typecheck
npm run lint
npm run build
```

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

## Supabase

The Phase 1 schema, RLS policies, private storage bucket, future tables, and
storage policies live in `supabase/migrations`.

Apply after linking/logging into Supabase:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Local validation needs Docker running because the Supabase local DB is a Docker
container on `127.0.0.1:54322`:

```bash
npx supabase start
npx supabase db reset
npx supabase db lint --local
```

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

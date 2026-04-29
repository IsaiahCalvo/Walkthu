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

Local validation needs Docker running:

```bash
npx supabase db reset
npx supabase db lint --local
```

## Mobile Notes

Background audio must be validated with a standalone or development build on
real devices. Expo Go is not sufficient for final lock-screen/background
recording verification.

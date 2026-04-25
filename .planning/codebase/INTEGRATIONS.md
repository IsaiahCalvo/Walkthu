# External Integrations

**Analysis Date:** 2026-04-25

## APIs & External Services

**Supabase:**
- **Service:** Supabase (open-source Firebase alternative)
  - What it's used for: Authentication, PostgreSQL database, real-time subscriptions, file storage
  - SDK/Client: 
    - `@supabase/supabase-js` 2.104.1 (browser and React Native)
    - `@supabase/ssr` 0.10.2 (Next.js server-side integration)
  - Auth: Environment variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Data Storage

**Databases:**

- **PostgreSQL** 17 (managed via Supabase)
  - Connection: Environment variable `NEXT_PUBLIC_SUPABASE_URL` (Supabase API endpoint)
  - Client: `@supabase/supabase-js` (JavaScript/TypeScript client library)
  - Schema location: `supabase/migrations/` directory
  - Local development: Supabase CLI with local PostgreSQL instance
  - Config: `supabase/config.toml` (local development configuration)

**File Storage:**

- **Supabase Storage** (S3-compatible)
  - Upload client: `tus-js-client` 4.3.1 (resumable uploads via Tus protocol)
  - Used in mobile app for file uploads
  - Configured in `supabase/config.toml`:
    - File size limit: 50 MiB
    - S3 protocol enabled for local S3 testing

**Local Storage:**

- **React Native AsyncStorage** (`@react-native-async-storage/async-storage` 3.0.2)
  - Mobile app session persistence
  - Configured in `apps/mobile/src/lib/supabase.ts`

- **Expo SQLite** (`expo-sqlite` 55.0.15)
  - Mobile app local database option

## Authentication & Identity

**Auth Provider:**

- **Supabase Auth** (built-in)
  - Implementation: OAuth2-based, email/password, JWT tokens
  - SDK: `@supabase/supabase-js` (contains auth module)
  - Token handling:
    - Web: Cookie-based via `@supabase/ssr` middleware
    - Mobile: AsyncStorage-based persistence with auto-refresh
  - Configuration: `supabase/config.toml` [auth] section
    - JWT expiry: 3600 seconds (1 hour)
    - Enable signup: true
    - Enable anonymous sign-ins: false
    - MFA: disabled by default
    - Rate limiting configured per endpoint

**Auth Integration Points:**

- Web: `apps/web/src/utils/supabase/server.ts` (Server Components)
- Web: `apps/web/src/utils/supabase/client.ts` (Client Components)
- Web: `apps/web/src/utils/supabase/middleware.ts` (Next.js middleware)
- Mobile: `apps/mobile/src/lib/supabase.ts` (Expo app)

## Monitoring & Observability

**Error Tracking:**
- Not detected

**Logs:**
- Local: Console logging via JavaScript `console` API
- Dev logs: `next-dev.err.log`, `next-dev.out.log`, `web-dev-3001.err.log`, `web-dev-3001.out.log` (git-ignored)

## CI/CD & Deployment

**Hosting:**
- **Web:** Next.js 16 (Vercel-ready deployment)
- **Mobile:** Expo (EAS Build for cloud builds, local via `expo run:android`, `expo run:ios`)
- **Database:** Supabase managed PostgreSQL

**CI Pipeline:**
- Not detected (no GitHub Actions, GitLab CI, or similar configured)

## Environment Configuration

**Required env vars:**

Web and mobile apps require:
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL (public)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - Supabase public key (public)

Mobile alternative prefixes:
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Optional (Supabase local dev):
- `OPENAI_API_KEY` - For Supabase AI in Supabase Studio (optional)

**Secrets location:**

- Root: `.env.local` (present, git-ignored)
- Web: `apps/web/.env.local` (present, git-ignored)
- Both are local development only; production secrets managed via deployment platform

**Local Development:**

- Supabase local setup via `supabase/config.toml`
  - Site URL: `http://127.0.0.1:3000` (for web)
  - Additional redirects: `https://127.0.0.1:3000`
  - API port: 54321
  - Database port: 54322
  - Studio port: 54323
  - Inbucket (email testing) port: 54324

## Webhooks & Callbacks

**Incoming:**
- Not detected

**Outgoing:**
- Not detected (Supabase real-time subscriptions used instead)

## Real-Time Features

**Supabase Realtime:**
- Enabled in `supabase/config.toml`
- Used for live subscriptions to database changes
- Implementation: `@supabase/supabase-js` realtime client

## Local Development Services

**Supabase CLI Stack:**

All configured in `supabase/config.toml`:
- **Realtime:** Enabled for WebSocket subscriptions
- **Storage:** Enabled with 50 MiB file limit
- **Edge Runtime:** Enabled with Deno 2
- **Analytics:** Enabled with PostgreSQL backend
- **Inbucket:** Email testing server (port 54324)

**Network:**
- Pooling disabled (can be enabled for testing)
- Network restrictions disabled by default

---

*Integration audit: 2026-04-25*

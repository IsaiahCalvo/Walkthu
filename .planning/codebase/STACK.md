# Technology Stack

**Analysis Date:** 2026-04-25

## Languages

**Primary:**
- TypeScript 5.9.3 - Used across all packages and applications (web, mobile, shared)

**Secondary:**
- JavaScript (ESM) - Configuration files and some tooling
- PostgreSQL 17 - Database schema and migrations in `supabase/`

## Runtime

**Environment:**
- Node.js 20.9.0+ (for web and shared packages)
- Expo 55.0.17 (for React Native mobile development)

**Package Manager:**
- npm (workspace management via npm workspaces)
- Lockfile: `package-lock.json` present

## Frameworks

**Core:**
- **Next.js** 16.2.4 - Web application framework
  - React 19.2.4 - UI library for web
  - React DOM 19.2.4 - DOM rendering
  - Supabase SSR support (`@supabase/ssr` 0.10.2)

- **Expo** 55.0.17 - Mobile framework and tooling
  - React Native 0.85.2 - Mobile UI framework
  - Expo SDK libraries (audio, camera, clipboard, file-system, sqlite, status-bar)

- **Shared Package** - TypeScript-based shared utilities
  - Type: `module` (ESM)
  - Target: ES2022 compilation

**Testing:**
- Vitest 4.0.16 - Unit test runner and framework
  - Environment: Node
  - Config: `packages/shared/vitest.config.ts`

**Build/Dev:**
- TypeScript 5.9.3 - Type checking and compilation across all workspaces
- ESLint 9 - Linting for web app (Next.js config)
  - Config: `apps/web/eslint.config.mjs` (flat config format)
- Tailwind CSS 4 - Styling framework
  - Integration: `@tailwindcss/postcss` 4
  - PostCSS pipeline in web app

## Key Dependencies

**Critical:**

- **@supabase/supabase-js** 2.104.1 - Supabase client SDK (browser and React Native)
  - Web: `apps/web/package.json`
  - Mobile: `apps/mobile/package.json`

- **@supabase/ssr** 0.10.2 - Supabase server-side rendering utilities (Next.js)
  - Location: `apps/web/package.json`
  - Used for cookie-based auth in Server Components

**Infrastructure:**

- **@walkthrough/shared** - Local monorepo package for shared TypeScript utilities
  - Referenced as `file:../../packages/shared` in web and mobile
  - Compiled to ES2022 with TypeScript

**Mobile-Specific:**

- **@react-native-async-storage/async-storage** 3.0.2 - Persistent session storage for mobile
- **@react-native-community/netinfo** 12.0.1 - Network connectivity detection
- **expo-audio** 55.0.14 - Audio recording/playback
- **expo-camera** 55.0.16 - Camera access
- **expo-clipboard** 55.0.13 - Clipboard operations
- **expo-file-system** 55.0.17 - File system access
- **expo-sqlite** 55.0.15 - Local SQLite database
- **expo-status-bar** 55.0.5 - Status bar styling
- **react-native-url-polyfill** 3.0.0 - URL API polyfill for React Native
- **tus-js-client** 4.3.1 - Resumable file upload client (Tus protocol)

**Web-Specific:**

- **@types/node** 20 - Node.js type definitions
- **@types/react** 19 - React type definitions
- **@types/react-dom** 19 - React DOM type definitions
- **eslint-config-next** 16.2.4 - Next.js ESLint configuration (flat config)

## Configuration

**Environment:**

Supabase client configuration uses environment variables:
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - Supabase public key
- `EXPO_PUBLIC_SUPABASE_URL` - Mobile app variant
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` - Mobile app variant

Environment loading:
- Root: `.env.local` (present)
- Web: `apps/web/.env.local` (present)
- Mobile: Uses `EXPO_PUBLIC_*` prefix convention

**Build:**

- **Next.js Config:** `apps/web/next.config.ts`
  - Transpiles `@walkthrough/shared` package for browser compatibility
  
- **PostCSS:** `apps/web/postcss.config.mjs`
  - Uses `@tailwindcss/postcss` plugin for Tailwind CSS 4
  
- **TypeScript Configs:**
  - Root workspace: TypeScript 5.9.3, Vitest 4.0.16
  - Web app: `apps/web/tsconfig.json` (target: ES2017, strict mode)
  - Mobile app: `apps/mobile/tsconfig.json` (extends `expo/tsconfig.base`)
  - Shared: `packages/shared/tsconfig.json` (target: ES2022, strict mode, source maps)

- **Lint Config:** `apps/web/eslint.config.mjs`
  - ESLint 9 flat config format
  - Uses `eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`

## Root Scripts

**Development:**
- `npm run dev` - Start Next.js web dev server
- `npm run dev:web` - Alias for `npm run dev -w @walkthrough/web`
- `npm run dev:mobile` - Start Expo dev server with `npm run start -w @walkthrough/mobile`

**Build/Production:**
- `npm run build` - Build `@walkthrough/shared` then `@walkthrough/web`
- `npm run typecheck` - Run TypeScript type checking on all workspaces

**Quality:**
- `npm run lint` - Lint `@walkthrough/shared` and `@walkthrough/web`
- `npm run test` - Run tests in `@walkthrough/shared` (Vitest)

## Platform Requirements

**Development:**
- Node.js 20.9.0+
- npm 9+ (or compatible)
- Platform: Supports Windows, macOS, Linux

**Production:**
- **Web:** Next.js deployment target (Vercel-compatible)
- **Mobile:** iOS (via Expo) and Android (via Expo)
- **Database:** PostgreSQL 17 (local via Supabase CLI, remote via Supabase cloud)

**Local Development:**
- Supabase CLI for local development environment
- Expo Go app (optional) or local emulator/simulator for mobile testing

---

*Stack analysis: 2026-04-25*

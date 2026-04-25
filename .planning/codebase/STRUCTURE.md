# Codebase Structure

**Analysis Date:** 2026-04-25

## Directory Layout

```
project-root/
├── apps/
│   ├── web/                     # Next.js 16 web app (SSR)
│   │   ├── src/
│   │   │   ├── app/            # Next.js App Router (file-based routing)
│   │   │   │   ├── page.tsx    # / — home page
│   │   │   │   ├── actions.ts  # Server actions (createWalkthroughAction, etc.)
│   │   │   │   ├── auth/       # /auth routes
│   │   │   │   └── walkthroughs/
│   │   │   │       └── [id]/page.tsx  # /walkthroughs/:id detail view
│   │   │   ├── components/     # Reusable React components
│   │   │   │   └── app-header.tsx
│   │   │   ├── lib/            # Utilities and helpers
│   │   │   │   ├── auth.ts     # getCurrentUser(), requireUser()
│   │   │   │   ├── walkthroughs.ts  # getWalkthroughs(), getWalkthroughDetails()
│   │   │   │   └── floor-assets.ts  # floorAssetFormatForFile(), storagePathForFloorUpload()
│   │   │   ├── utils/
│   │   │   │   └── supabase/   # Supabase client configuration
│   │   │   │       ├── server.ts   # createClient() for server
│   │   │   │       ├── client.ts   # Browser client
│   │   │   │       └── middleware.ts  # Session update middleware
│   │   │   └── proxy.ts         # Entry point for Next.js middleware
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── mobile/                  # Expo 55 React Native app (offline-first)
│       ├── src/
│       │   ├── App.tsx          # Root component with auth state management
│       │   ├── features/        # Feature screens
│       │   │   ├── auth/
│       │   │   │   └── AuthScreen.tsx     # Login/signup
│       │   │   ├── dashboard/
│       │   │   │   └── DashboardScreen.tsx  # List walkthroughs, sync control
│       │   │   └── capture/
│       │   │       ├── CaptureScreen.tsx    # Main capture interface
│       │   │       └── CameraCapture.tsx
│       │   ├── lib/             # Configuration and initialization
│       │   │   ├── env.ts       # Environment vars
│       │   │   ├── supabase.ts  # Supabase client init
│       │   │   └── ids.ts       # Local ID generation
│       │   ├── storage/         # Local data persistence
│       │   │   ├── localDatabase.ts  # SQLite schema + CRUD (walkthroughs, nodes, notes, outbox)
│       │   │   └── walkthroughFiles.ts  # File system layout (ensureWalkthroughFolders, copyIntoMedia)
│       │   └── sync/            # Sync logic
│       │       ├── syncQueue.ts      # syncOutbox(), cacheRemoteWalkthroughs()
│       │       └── resumableUpload.ts # (Reserved for chunked uploads)
│       ├── package.json
│       └── app.json
│
├── packages/
│   └── shared/                  # Shared TypeScript utilities
│       ├── src/
│       │   ├── index.ts         # Barrel export
│       │   ├── types.ts         # Entity types (Walkthrough, Node, MediaAsset, etc.)
│       │   ├── audio.ts         # buildAudioRange(), captureWindowForTimestamp()
│       │   ├── sync.ts          # resolveIncomingEntity() conflict resolution
│       │   ├── storage.ts       # walkthroughStoragePath(), walkthroughLocalLayout()
│       │   ├── naming.ts        # deriveWalkthroughName()
│       │   ├── notes.ts         # (Utilities for note handling)
│       │   └── *.test.ts        # Unit tests (audio.test.ts, sync.test.ts, etc.)
│       ├── package.json
│       └── tsconfig.json
│
├── supabase/
│   ├── migrations/              # Supabase schema migrations
│   └── seed.sql                 # (If applicable)
│
├── package.json                 # Monorepo workspace config
├── package-lock.json
└── tsconfig.json                # Root TypeScript config
```

## Directory Purposes

**apps/web/src/app/**

Purpose: Next.js App Router page components and Server Actions
Contains: Page.tsx files (RSC), layout files, actions.ts for mutations
Key files: 
  - `page.tsx`: Unauthenticated landing + walkthrough list
  - `walkthroughs/[id]/page.tsx`: Walkthrough detail view
  - `actions.ts`: `createWalkthroughAction`, `updateWalkthroughDetailsAction`, `addFloorPlanAction`, `inviteViewerAction`, `uploadFloorPlan`

**apps/web/src/components/**

Purpose: Shared React components
Key files:
  - `app-header.tsx`: Navigation + user menu

**apps/web/src/lib/**

Purpose: Business logic utilities
  - `auth.ts`: Supabase JWT extraction + auth guards
  - `walkthroughs.ts`: Parallel Supabase queries for walkthrough data with type-safe interfaces
  - `floor-assets.ts`: Asset format detection + storage path generation

**apps/web/src/utils/supabase/**

Purpose: Supabase client configuration (SSR-aware)
  - `server.ts`: Server client (used in Server Actions + RSCs)
  - `client.ts`: Browser client
  - `middleware.ts`: Session cookie sync (Next.js 16 proxy pattern)

**apps/mobile/src/features/**

Purpose: Screen-level components organized by feature
Breakdown:
  - `auth/`: Login, signup
  - `dashboard/`: Walkthrough list + pull-to-refresh sync
  - `capture/`: Canvas + recording + nodes + notes + camera modal

**apps/mobile/src/storage/**

Purpose: Data persistence (SQLite + file system)
  - `localDatabase.ts`: SQLite schema, CRUD ops (walkthroughs, nodes, notes, media_assets, outbox)
  - `walkthroughFiles.ts`: Expo FileSystem operations (folder creation, file copy)

**apps/mobile/src/sync/**

Purpose: Network operations + offline queue
  - `syncQueue.ts`: Outbox iteration + upsert loop + offline detection via `NetInfo`
  - `resumableUpload.ts`: (Reserved) Planned for chunked media uploads

**packages/shared/src/**

Purpose: Cross-platform domain logic and types
Core modules:
  - `types.ts`: 20+ entity types (Walkthrough, Floor, Node, MediaAsset, AudioRange, etc.)
  - `audio.ts`: Audio timeline utilities (ms precision)
  - `sync.ts`: Last-write-wins + conflict detection algorithm
  - `storage.ts`: URI + filesystem path generation
  - `naming.ts`: Auto-name walkthroughs from filename

## Key File Locations

**Entry Points:**

- `apps/web/src/proxy.ts` — Next.js middleware entry (session refresh intercept)
- `apps/web/src/app/page.tsx` — Web home page (/ route)
- `apps/mobile/src/App.tsx` — React Native root component

**Configuration:**

- `apps/web/tsconfig.json` — Path alias `@/*` maps to `src/`
- `apps/web/src/utils/supabase/middleware.ts` — Session cookie handling
- `apps/mobile/src/lib/env.ts` — Environment variable loading

**Core Logic:**

- `apps/web/src/app/actions.ts` — All mutations (floor plan upload, details update, sharing)
- `apps/mobile/src/storage/localDatabase.ts` — SQLite initialization + CRUD + outbox
- `packages/shared/src/types.ts` — Canonical entity definitions
- `packages/shared/src/sync.ts` — Conflict resolution (affects future sync implementations)

**Testing:**

- `packages/shared/src/*.test.ts` — Vitest unit tests (audio, sync, storage path, naming)
- No tests yet in web or mobile

## Naming Conventions

**Files:**

- Page components: `Page.tsx` (capitalized, Next.js convention)
- Server Actions: `actions.ts` (lowercase, per app/actions structure)
- Components: PascalCase (e.g., `AssetPreview.tsx`, `CaptureScreen.tsx`)
- Utilities: camelCase (e.g., `localDatabase.ts`, `syncQueue.ts`)
- Types: PascalCase for type names (e.g., `WalkthroughDetails`, `LocalNode`)

**Directories:**

- Feature folders: lowercase plural (e.g., `features/`, `components/`, `apps/`)
- Config/Utility folders: lowercase singular (e.g., `lib/`, `utils/`, `storage/`, `sync/`)

**Exports:**

- Barrel files: `index.ts` in shared package re-exports all modules
- Server utilities: Import from specific files (`@/lib/auth`, `@/lib/walkthroughs`)
- Types: Imported alongside functions (e.g., `import type { WalkthroughDetails } from "@/lib/walkthroughs"`)

## Where to Add New Code

**New Feature (e.g., "Add annotation tool"):**

- Web UI: `apps/web/src/app/walkthroughs/[id]/page.tsx` (or new nested route)
- Mobile UI: `apps/mobile/src/features/annotations/` (new feature folder)
- Web server action: `apps/web/src/app/actions.ts` (add function)
- Mobile storage: `apps/mobile/src/storage/localDatabase.ts` (add table + CRUD + outbox operation)
- Shared types: `packages/shared/src/types.ts` (e.g., `AnnotationStroke` type)
- Shared logic: `packages/shared/src/` (new file, e.g., `annotations.ts`)

**New Utility (e.g., "Storage quota checker"):**

- Web: `apps/web/src/lib/storage-quota.ts`
- Mobile: `apps/mobile/src/lib/storage-quota.ts` (or shared if logic is identical)
- Shared: `packages/shared/src/storage-quota.ts` (preferred if logic doesn't depend on platform)

**New Component (e.g., "Floor selector"):**

- Web: `apps/web/src/components/floor-selector.tsx`
- Mobile: `apps/mobile/src/features/common/FloorSelector.tsx` (if reused across features)

**Tests:**

- Shared: `packages/shared/src/[module].test.ts` (co-locate with source)
- Web: `apps/web/src/**/__tests__/` (create folder if needed)
- Mobile: `apps/mobile/src/**/__tests__/` (create folder if needed)

## Special Directories

**supabase/migrations/**

Purpose: SQL schema definitions and RLS policies
Generated: By Supabase CLI
Committed: Yes
Notes: Do NOT edit schema directly in console; always create migration files for reproducibility

**apps/*/node_modules/**

Purpose: Installed dependencies per workspace
Generated: Yes (by npm install)
Committed: No (.gitignore)

**.planning/codebase/**

Purpose: GSD codebase analysis documents
Generated: By Claude agents
Committed: Yes (for team reference)

## Import Boundaries

**Web can import from:**

- `@walkthrough/shared` — Shared types and utils
- Next.js built-ins (next/image, next/link, etc.)
- Third-party npm packages (supabase, etc.)
- Relative imports within `apps/web/src/`

**Mobile can import from:**

- `@walkthrough/shared` — Shared types and utils
- Expo and React Native built-ins
- Third-party npm packages (supabase, @react-native-community/netinfo, etc.)
- Relative imports within `apps/mobile/src/`

**Shared can import from:**

- Nothing outside `packages/shared/src/`
- Only third-party packages that have no platform dependencies
- No React, Next.js, Expo, or React Native

## Path Aliases

**Web:** `@/` → `apps/web/src/`
Usage: `import { getWalkthroughs } from "@/lib/walkthroughs"`

**Mobile:** `@/` → `apps/mobile/src/`
Usage: `import { localDatabase } from "@/storage/localDatabase"`

**Shared:** `@walkthrough/shared` → `packages/shared/src/`
Usage: `import { deriveWalkthroughName } from "@walkthrough/shared"`

---

*Structure analysis: 2026-04-25*

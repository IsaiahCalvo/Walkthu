# Architecture

**Analysis Date:** 2026-04-25

## Pattern Overview

**Overall:** Monorepo with offline-first mobile + web backend split. Web is server-driven (Next.js 16 SSR + server actions). Mobile operates disconnected-first with SQLite + outbox sync pattern.

**Key Characteristics:**
- Shared TypeScript types and utilities across apps (`@walkthrough/shared` package)
- Web acts as editor/preparation interface; mobile is capture interface
- Supabase as central source of truth (auth, storage, database)
- Offline-first mobile with eventual consistency through outbox operations
- Server Actions (Next.js 16) for mutations instead of separate API routes

## Layers

**Web — Next.js 16 App Router (SSR)**

Purpose: Desktop interface for preparing walkthroughs, uploading floor plans, reviewing synced data
Location: `apps/web/src/`
Contains: Server components, Server Actions, client components, utility functions
Depends on: Supabase client (server + browser), shared package
Used by: Web browsers at preparation time; feeds floor plans and metadata to mobile

**Mobile — Expo 55 React Native (Offline-First)**

Purpose: Field capture interface. Records audio, places nodes, captures photos/video, syncs when online
Location: `apps/mobile/src/`
Contains: React Native screens, local SQLite database, file system storage, sync queue logic
Depends on: Supabase client (auth only), SQLite, expo file system, shared package
Used by: Field workers; creates outbox operations that sync to Supabase

**Shared — TypeScript Utilities**

Purpose: Cross-platform types and business logic
Location: `packages/shared/src/`
Contains: Types, audio range building, naming, storage path conventions, sync conflict resolution
Depends on: Nothing (no platform dependencies)
Used by: Both web and mobile

## Data Flow

**Setup Flow (User + Walkthrough Creation):**

1. User signs up/in on web via Supabase email/password auth
2. Web creates `walkthroughs` row, `floors` rows, `floor_assets` in Supabase
3. Web uploads floor plan PDF/image to Supabase storage: `walkthrough-assets/owner-id/walkthrough-id/kind/asset-id/v1/filename`
4. Mobile pulls user's walkthroughs on `DashboardScreen` refresh: calls `cacheRemoteWalkthroughs()` (reads from `walkthroughs` table)
5. Mobile stores copy locally in SQLite `walkthroughs` table for offline list

**Capture Flow (Mobile Field Work):**

1. Mobile user opens walkthrough from cached list → `CaptureScreen` loads local SQLite data
2. Calls `ensureWalkthroughFolders()` to initialize local file system structure: `walkthroughs/{id}/audio/`, `media/photos/`, etc.
3. User starts recording → `startRecording()` uses Expo audio recorder, saves to `masterAudio` path
4. User places node → `createNode()` inserts to local SQLite + enqueues operation to outbox
5. User captures photo/video → `handleCameraCapture()` saves to local `photos/` or `videos/` folder + inserts to `media_assets` + enqueues
6. User adds notes → `createNote()` inserts to local SQLite + enqueues
7. Each operation creates `OutboxOperation` record: `{entity: "nodes", operation: "insert", payload: {...}}`
8. Manual "Sync" button or `DashboardScreen.refresh()` → calls `syncOutbox()` → checks network, iterates outbox, upsets to Supabase

**Review Flow (Web Post-Capture):**

1. Web loads `getWalkthroughDetails(walkthroughId)` → parallel queries for floors, nodes, media, notes, audio recordings
2. Floor assets get signed URLs via `signedAssetUrl()` (1-hour expiry)
3. Renders nodes overlaid on floor plan image/PDF
4. Shows counts of synced nodes, media, notes, audio

**State Management:**

- **Web:** Supabase as single source of truth. Server Actions handle mutations. No client-side state for walkthroughs.
- **Mobile:** Local SQLite = working copy. Outbox table = mutation queue. Sync reconciles local → remote.
- **Conflict resolution:** `resolveIncomingEntity()` in shared package implements last-write-wins + conflict detection for simultaneous edits
- **Auth state:** Supabase managed in both platforms; mobile caches via session restoration on app open

## Key Abstractions

**Outbox Pattern (Mobile):**

Purpose: Queue operations when offline, sync when online
Examples: `apps/mobile/src/storage/localDatabase.ts` (`enqueueOperation`, `markOutboxSynced`), `apps/mobile/src/sync/syncQueue.ts` (`syncOutbox()`)
Pattern: Each local mutation writes to `outbox` table with JSON payload. Sync loop reads batch of 25, attempts upsert, marks success or increments attempt counter

**Storage Path Convention:**

Purpose: Standardize Supabase storage URIs across web and mobile
Examples: `packages/shared/src/storage.ts` (`walkthroughStoragePath`)
Pattern: `{ownerId}/{walkthroughId}/{kind}/{fileId}/v{version}/{filename}`
Usage: Web uses in `apps/web/src/app/actions.ts` (`uploadFloorPlan`); mobile uses in floor-assets helpers

**Audio Timeline Utilities:**

Purpose: Link media captures to recording timeline
Examples: `packages/shared/src/audio.ts` (`buildAudioRange`, `captureWindowForTimestamp`)
Pattern: Stores audio range bounds (startMs, endMs) for each media capture. `captureWindowForTimestamp` computes 15s before/after a capture timestamp

**Local Layout:**

Purpose: Provide consistent file system path structure on mobile
Examples: `packages/shared/src/storage.ts` (`walkthroughLocalLayout`)
Pattern: Returns object mapping semantic names (`masterAudio`, `photos`, `videos`) to filesystem paths: `walkthroughs/{id}/audio/master.m4a`, etc.

**Type-Safe Supabase Queries:**

Purpose: Ensure consistency between web and mobile reads
Examples: `apps/web/src/lib/walkthroughs.ts` (WalkthroughSummary, WalkthroughDetails types)
Pattern: Export types matching table structure. Web uses in server queries; mobile uses in local DB schema

## Entry Points

**Web:**

- `apps/web/src/proxy.ts` — Middleware entry (Next.js proxy to intercept and update session)
- `apps/web/src/app/page.tsx` — Home: unauthenticated landing + walkthrough list for authenticated users
- `apps/web/src/app/walkthroughs/[id]/page.tsx` — Walkthrough detail: floors, nodes, media, sharing

**Mobile:**

- `apps/mobile/src/App.tsx` — Root component: auth state detection, screen routing (AuthScreen → DashboardScreen or CaptureScreen)
- `apps/mobile/src/features/dashboard/DashboardScreen.tsx` — List cached walkthroughs, trigger sync, open for capture
- `apps/mobile/src/features/capture/CaptureScreen.tsx` — Floor canvas, audio recording, node placement, photo/video capture, notes

## Error Handling

**Strategy:** Web server actions redirect with error query params. Mobile surfaces errors in toast-like text messages or alerts.

**Patterns:**

- Web: `redirect("/?error=...")` after validation fail or DB error
- Mobile: `Alert.alert()` for permission denials, try/catch with `setSyncMessage()` for sync failures
- Outbox: `markOutboxFailed(id, error)` increments attempts; no retry logic implemented yet (manual sync required)
- Database: Both use existence checks before operations (e.g., `getWalkthroughDetails()` returns null if not found, web renders `notFound()`)

## Cross-Cutting Concerns

**Logging:** Console-only currently. Web logs query errors in `getWalkthroughs()`, `getWalkthroughDetails()`. Mobile logs to console in sync loop.

**Validation:** 

- Web: Form input validation in Server Actions (file type checks via `accept` attribute + MIME validation, empty field checks)
- Mobile: Type checks at runtime (e.g., `input.file instanceof File`), SQLite schema enforces required fields
- Shared: Input validation in utilities (e.g., `assertTimeline()` in audio.ts)

**Authentication:**

- Web: Supabase JWT via `@supabase/ssr` middleware (proxy.ts), `requireUser()` check in actions
- Mobile: Supabase session restored on app launch, auth state listener triggers re-render
- Both: Share same Supabase project (configured via env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)

**File Storage Path Conventions:**

- Floor assets (web upload): `{ownerId}/{walkthroughId}/source|raster|overhead/{assetId}/v1/{filename}`
- Media (mobile upload on sync): Same pattern, kind = "photo" | "video" | "audio"
- Local (mobile): `DocumentDirectory/walkthroughs/{id}/audio/master.m4a`, `media/photos/{filename}`, etc.

---

*Architecture analysis: 2026-04-25*

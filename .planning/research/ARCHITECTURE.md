# Architecture Research

**Domain:** Mobile-first walkthrough capture (web companion + offline-first mobile, Supabase backend) — brownfield milestone integration
**Researched:** 2026-04-25
**Confidence:** HIGH (existing repo + Context7-verified library docs)

## Scope

This document focuses on **how the new milestone pieces fit into the existing monorepo**. It does not redesign Phase 1 layout — it answers:

1. Where do PDF rendering, pin overlays, and drawing primitives live (shared vs per-app)?
2. What is the single coordinate model for pins?
3. How does a pin lifecycle flow (tap → outbox → Supabase → other-device fetch → render)?
4. How does `tus-js-client` integrate into the existing outbox queue?
5. How do master audio recordings tie to nodes via `audio_ranges`?
6. What is the build-order dependency graph for the milestone?

## Standard Architecture (post-milestone)

### System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                       PRESENTATION (per-app)                          │
├──────────────────────────────────────────────────────────────────────┤
│  Web (apps/web)                       Mobile (apps/mobile)            │
│  ┌────────────────────────┐           ┌────────────────────────┐      │
│  │ WalkthroughViewer.tsx  │           │ CaptureScreen.tsx      │      │
│  │  ├ TopBar              │           │  ├ TopBar              │      │
│  │  ├ FloorRail           │           │  ├ FloorSelector       │      │
│  │  ├ FloatingToolbar     │           │  ├ FloatingToolbar     │      │
│  │  ├ ZoomControls        │           │  ├ ZoomControls        │      │
│  │  └ ScrollCanvas        │           │  └ PanZoomCanvas       │      │
│  │     └ PdfPageSurface[] │           │     └ PdfPageSurface   │      │
│  │        └ PinLayer ◄────┼─shared────┼──► PinLayer            │      │
│  │           └ Pin[] ◄────┼─shared────┼──► Pin[]               │      │
│  │     └ PopupLayer       │           │     └ PopupLayer       │      │
│  └────────────────────────┘           └────────────────────────┘      │
│           │ react-pdf (canvas)              │ react-native-pdf (native)│
├───────────┼──────────────────────────────────┼─────────────────────────┤
│           ▼                                  ▼                          │
│              CROSS-APP DOMAIN (packages/shared)                         │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ coords.ts        — page-percent ↔ pixel ↔ PDF-point converters  │   │
│  │ pins.ts          — Pin type, version bump, conflict detect      │   │
│  │ outbox.ts        — OutboxOperation type + entity registry       │   │
│  │ audio.ts         — buildAudioRange (existing)                   │   │
│  │ sync.ts          — resolveIncomingEntity (existing)             │   │
│  │ storage.ts       — walkthroughStoragePath (existing)            │   │
│  │ types.ts         — Walkthrough, Floor, Node, AudioRecording...  │   │
│  └─────────────────────────────────────────────────────────────────┘   │
├──────────────────────────────────────────────────────────────────────────
│                      SYNC + LOCAL PERSISTENCE                            │
│  Web: Server Actions     Mobile: outbox + SQLite + tus-js-client        │
│  ┌──────────────────┐    ┌──────────────────────────────────────────┐   │
│  │ actions.ts       │    │ syncQueue.ts (existing, upgraded)        │   │
│  │  upsertNode      │    │   ├ syncMetadata()   — upsert (existing) │   │
│  │  upsertAudioRec  │    │   ├ syncFiles()      — NEW: tus uploads  │   │
│  │  uploadFile      │    │   └ resolveConflict()— NEW: version-aware│   │
│  └────────┬─────────┘    └────────────────────┬─────────────────────┘   │
├───────────┼──────────────────────────────────┼─────────────────────────┤
│           ▼                                  ▼                          │
│                    BACKEND (Supabase, single source of truth)           │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │ Postgres + RLS                          Storage (tus + REST)    │   │
│  │  walkthroughs, floors, floor_assets     walkthrough-assets/     │   │
│  │  nodes (x,y are page-percent)             {ownerId}/{walkId}/   │   │
│  │  audio_recordings (master)                  source/...          │   │
│  │  audio_ranges (node ↔ time window)          photo/...           │   │
│  │  media_assets, notes, sync_conflicts        video/...           │   │
│  │                                             audio/...           │   │
│  └─────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────────
```

### Component Responsibilities

| Component | Lives In | Owns | Why There |
|-----------|----------|------|-----------|
| **PdfPageSurface (web)** | `apps/web/src/components/viewer/PdfPageSurface.tsx` | Wraps `react-pdf` `<Page>`; emits `pageWidth`, `pageHeight` (CSS px) and `pdfPoints` to children via context | Web-only because react-pdf is browser-only |
| **PdfPageSurface (mobile)** | `apps/mobile/src/features/capture/PdfPageSurface.tsx` | Wraps `react-native-pdf` `<Pdf>` (native renderer); emits `{width,height}` from `onLoadComplete` | Mobile-only because react-native-pdf wraps native libs |
| **PinLayer** | `packages/shared/src/pins/` (logic) + per-app rendering | Computes screen-space position from page-percent coords; renders pins; handles drag math | Math is shared; rendering primitives differ (HTML div vs RN View) |
| **Pin (visual)** | Per-app (`apps/web/src/components/viewer/Pin.tsx`, `apps/mobile/.../Pin.tsx`) | Just the dot + label JSX/RN view | Platform-specific styling, but shape and props identical |
| **PopupLayer** | Per-app | Anchored popup with editable title, media, audio, notes | Platform-specific (HTML overlay vs RN Modal/AbsoluteView) |
| **Coordinate converters** | `packages/shared/src/coords.ts` (NEW) | `pagePercentToPx`, `pxToPagePercent`, `pdfPointsToPagePercent`, `clamp01` | Must be byte-identical on web and mobile |
| **Drawing primitives (pen, highlighter)** | Per-app initially | Pen strokes / highlighter regions | Out-of-scope this milestone in PROJECT.md ("Active") — defer the shared abstraction until both platforms have a working implementation; premature shared layer = wrong abstraction |
| **Outbox** | `apps/mobile/src/storage/localDatabase.ts` (existing) + `packages/shared/src/outbox.ts` (NEW: typed registry) | Queue local mutations as JSON payloads | Mobile-only queue; shared types for safety |
| **Sync engine** | `apps/mobile/src/sync/syncQueue.ts` (upgraded) | Iterates outbox, version-aware upserts, file uploads via tus, conflict creation | Mobile-only; web mutates via Server Actions directly |
| **File uploader** | `apps/mobile/src/sync/resumableUpload.ts` (file exists, currently empty per CONCERNS.md) | tus-js-client wrapper hitting Supabase storage `/upload/resumable` | Mobile-only; web uses Supabase SDK direct upload (small files, single round-trip) |

**Key boundary rule:** `packages/shared` cannot import React, React Native, react-pdf, or react-native-pdf. It exports types, math, and pure functions. Anything that touches DOM or RN goes per-app.

## Coordinate Model (the load-bearing decision)

### Decision: **Page-percent (0..1 floats) on the source page geometry**

```typescript
// packages/shared/src/coords.ts
export interface PinCoord {
  pageIndex: number;     // 0-based page index within the floor's source asset
  xPct: number;          // 0..1, fraction of page width (left edge = 0)
  yPct: number;          // 0..1, fraction of page height (top edge = 0)
}
```

### Rationale

Three candidates were considered:

| Model | Pros | Cons | Verdict |
|-------|------|------|---------|
| **Pixels on source raster** | Easy mental model; matches HTMLImageElement | Requires fixed canonical raster size; PDFs have no inherent pixel size; high-DPI rasters bloat storage | ❌ Original Phase 1 attempt; rejected with native-PDF decision |
| **PDF points (1pt = 1/72 in)** | Native PDF unit; survives any zoom; round-trippable to source | Images (PNG/JPG/HEIC) have no PDF points → would need a faked coord system → bifurcated logic | ❌ Project accepts both PDFs and images per PROJECT.md; one model must serve both |
| **Page-percent (0..1)** | Same on PDF and image; same on web and mobile; survives any render scale; trivial to serialize and reason about; SQL-friendly (numeric(6,5)) | Loses sub-percent precision (~1px on a 10000px-wide page; not a real-world problem) | ✅ **Chosen** |

### Why this works for both renderers

- **react-pdf (web):** `<Page>` exposes the rendered viewport via `onLoadSuccess(page) → page.getViewport({scale}).width/height` (CSS pixels at the chosen scale). Convert tap clientX/clientY → relative to surface → divide by surface dims → page-percent. Same path inverse for rendering.
- **react-native-pdf (mobile):** `onLoadComplete(numberOfPages, path, {width, height})` exposes natural dimensions. The native renderer handles its own pinch/pan internally, but exposes `onPageSingleTap(page)` only — see "Mobile pan/zoom caveat" below.
- **Plain images (web):** `<img>` natural dims via `naturalWidth/naturalHeight`; tap relative to displayed `<img>` ÷ displayed dims = page-percent. (A 1-page PDF and a single image are interchangeable from the pin's point of view.)
- **Plain images (mobile):** RN `<Image>` with `onLayout` for measured dims and `react-native-gesture-handler` for tap detection (pre-existing pattern noted in CONCERNS.md).

### Storage shape

```sql
-- existing nodes table will gain:
--   page_index integer not null default 0
--   x numeric(7,6) not null check (x >= 0 and x <= 1)
--   y numeric(7,6) not null check (y >= 0 and y <= 1)
-- (current schema stores x,y as numbers; the milestone clarifies semantics)
```

Existing `nodes.x`, `nodes.y` columns in Phase 1 are already numeric — the migration rebrands their meaning (was "percent 0-100 unused"; becomes "fraction 0-1") and adds `page_index`. **A migration must zero-out or backfill existing fixed `(50,50)` placeholder rows** so they don't render at the bottom-right corner under the new convention.

### Mobile pan/zoom caveat

`react-native-pdf` has its own gesture handling and does **not** emit pixel-precise tap coordinates — only `onPageSingleTap(page)` (page number, no x/y). Two viable approaches:

1. **Overlay approach (recommended):** Render `<Pdf>` non-interactively (`enablePaging={true}`, gestures disabled or limited), and place a transparent `<Pressable>` + `react-native-gesture-handler` `GestureDetector` overlay sized to the same rect to catch taps and pan/zoom. Translate gesture coords through the same math as web. This is what the existing CONCERNS.md fix-approach for "Mobile Canvas is Placeholder Only" already pointed at (`react-native-gesture-handler`).
2. **Native gestures + bounding-box trick:** Let the PDF handle pan/zoom; use a hidden floating "place pin" mode that on tap re-renders the visible region screenshot and asks the user to confirm. Worse UX, abandoned.

Approach #1 dictates that `PdfPageSurface (mobile)` owns: the PDF render, the gesture handler, and the `pageRect` measurement — all three together. Pin layer sits absolutely positioned inside the gesture-handler View.

## Recommended Project Structure (delta from current)

```
packages/shared/src/
├── coords.ts          NEW  — pagePercentToPx, pxToPagePercent, clamp01, rectFromMeasure
├── coords.test.ts     NEW  — round-trip + edge cases (0, 1, negative clamp, NaN guard)
├── pins.ts            NEW  — Pin type, bumpPinVersion, pinChangedSince
├── pins.test.ts       NEW
├── outbox.ts          NEW  — OutboxEntity union ('nodes'|'audio_recordings'|'audio_ranges'
│                              |'media_assets'|'notes'|'pin_drag'); typed payload registry
├── outbox.test.ts     NEW
├── types.ts           UPDATE — add pageIndex to Node; add AudioRecording, AudioRange
├── audio.ts           (existing — keep)
├── sync.ts            UPDATE — strengthen resolveIncomingEntity for version-aware upsert
└── storage.ts         (existing — keep)

apps/web/src/
├── components/viewer/         NEW dir — the new viewer shell
│   ├── WalkthroughViewer.tsx     (top-level shell; replaces form layout)
│   ├── TopBar.tsx
│   ├── FloorRail.tsx
│   ├── FloatingToolbar.tsx
│   ├── ZoomControls.tsx
│   ├── ScrollCanvas.tsx          (continuous-scroll container)
│   ├── PdfPageSurface.tsx        (wraps react-pdf <Page>; one per floor/page)
│   ├── ImagePageSurface.tsx      (wraps <img>; one per image floor)
│   ├── PinLayer.tsx              (renders all pins for a page; absolute-positioned)
│   ├── Pin.tsx
│   ├── PopupLayer.tsx
│   ├── Popup.tsx
│   └── ExpandedSidebar.tsx
├── app/walkthroughs/[id]/page.tsx   UPDATE — render <WalkthroughViewer /> in place of form
└── app/actions.ts                   UPDATE — add upsertNodeAction, etc.

apps/mobile/src/
├── features/capture/
│   ├── CaptureScreen.tsx       UPDATE — replace placeholder canvas with the below
│   ├── PdfPageSurface.tsx         NEW — wraps react-native-pdf
│   ├── ImagePageSurface.tsx       NEW — wraps <Image>
│   ├── PanZoomCanvas.tsx          NEW — gesture-handler wrapper + measure
│   ├── PinLayer.tsx               NEW
│   ├── Pin.tsx                    NEW
│   └── Popup.tsx                  NEW
├── sync/
│   ├── syncQueue.ts            UPDATE — version-aware upsert + conflict creation
│   ├── resumableUpload.ts      UPDATE — implement tus-js-client (currently stub)
│   └── fileSync.ts             NEW — pulls media_assets/audio rows with pending storage_path
│                                       and uploads via resumableUpload
└── storage/
    └── localDatabase.ts        UPDATE — schema bump: nodes.page_index;
                                          audio_recordings, audio_ranges tables
                                          (mirroring Supabase shape)
```

### Structure rationale

- **`packages/shared/src/coords.ts` is the keystone.** Every pin tap, drag, render, and serialize on both platforms calls into this file. Its tests are the lock that says "the coordinate model is settled and pin sync may now be tested."
- **`PdfPageSurface` is per-app, not shared.** The two underlying libraries (`react-pdf` browser canvas vs `react-native-pdf` native bridge) cannot share an implementation. They share an **interface contract**: emit `{width, height, pageIndex}` to children, accept absolute-positioned children that consume the same surface coordinate space. Keep that contract narrow and explicit.
- **`PinLayer` is per-app rendering wrapping shared math.** Tap → `pxToPagePercent()` (shared) → enqueue (shared types) → render uses `pagePercentToPx()` (shared). The HTML `<div>` vs RN `<View>` divergence is unavoidable and small.
- **`fileSync.ts` is split out from `syncQueue.ts`** because metadata sync (small, fast, idempotent upserts) has very different retry/timeout characteristics than file upload (slow, chunkable, resumable). Mixing them was the existing implementation's fragility.

## Architectural Patterns

### Pattern 1: Outbox queue with typed entity registry

**What:** Every local mutation on mobile creates a typed `OutboxOperation` record persisted to SQLite before the UI updates. A background sync process drains the queue when connectivity allows.

**When to use:** Always, on mobile. The whole product premise is "field capture works without connectivity and syncs later" (PROJECT.md constraints).

**Trade-offs:** Adds an indirection between UI action and remote state; absolutely required for offline-first; the cost of NOT doing this (silent data loss when offline) dominates.

**Example:**
```typescript
// packages/shared/src/outbox.ts (NEW)
export type OutboxEntity =
  | 'nodes'
  | 'audio_recordings'
  | 'audio_ranges'
  | 'media_assets'
  | 'notes';

export type OutboxOperation =
  | { entity: 'nodes'; op: 'insert' | 'update' | 'delete'; payload: Node; version: number }
  | { entity: 'audio_recordings'; op: 'insert' | 'update'; payload: AudioRecording; version: number }
  | { entity: 'audio_ranges'; op: 'insert' | 'update'; payload: AudioRange; version: number }
  | { entity: 'media_assets'; op: 'insert' | 'update'; payload: MediaAsset; version: number; localFilePath?: string }
  | { entity: 'notes'; op: 'insert' | 'update' | 'delete'; payload: Note; version: number };
```

The `version: number` field on every operation is what makes Concerns.md's "Sync Engine: version-aware upsert" achievable — see Pattern 2.

### Pattern 2: Version-aware upsert with conflict creation

**What:** Each entity row has a monotonically increasing `version`. Local writes increment local version. On sync, the upsert is conditional: `WHERE id = ? AND version <= ?`. If 0 rows updated, the remote moved ahead — write a `sync_conflicts` row with both versions and stop.

**When to use:** For any entity that can be edited on multiple devices (nodes, notes, audio_ranges).

**Trade-offs:** Requires a `version` column on every synced table (Phase 1 already has this for nodes; needs adding to audio_recordings, audio_ranges if missing — verify in migration). More complex than blind upsert; necessary for honest conflict handling. The `sync_conflicts` table already exists per CONCERNS.md.

**Example:**
```typescript
// apps/mobile/src/sync/syncQueue.ts (upgrade)
async function upsertWithVersionCheck(op: OutboxOperation) {
  const { data, error } = await supabase
    .from(op.entity)
    .upsert(op.payload, { onConflict: 'id', ignoreDuplicates: false })
    .lte('version', op.version)  // only succeed if remote not ahead
    .select();

  if (error) throw error;

  if (!data || data.length === 0) {
    // remote is ahead — create conflict record
    const remote = await supabase.from(op.entity).select('*').eq('id', op.payload.id).single();
    await supabase.from('sync_conflicts').insert({
      entity: op.entity,
      entity_id: op.payload.id,
      local_payload: op.payload,
      remote_payload: remote.data,
    });
    return { status: 'conflict' };
  }
  return { status: 'ok' };
}
```

`packages/shared/src/sync.ts` already has `resolveIncomingEntity` — extend it to encapsulate the conflict-detection branch.

### Pattern 3: Two-phase file sync (metadata first, file second)

**What:** When the user captures a photo, audio recording, or video, **two** outbox entries are created:
1. The metadata row (e.g. `media_assets` with `storage_path` set to the eventual canonical path but `uploaded_at` null)
2. The file upload (tus job referencing the same canonical path)

The metadata row syncs first (cheap, instant). The file syncs second (slow, chunkable, resumable). This way the row exists on the server immediately and other devices can see "a media item is being uploaded" even before the bytes arrive.

**When to use:** For every capture that produces a file: photos, videos, master audio segments.

**Trade-offs:** Briefly produces rows pointing at not-yet-uploaded paths — viewer must handle "file not yet available" gracefully (loading skeleton, not error). Worth it because the alternative — wait for upload to commit metadata — means losing the row entirely if the user goes offline before upload completes.

**Example:**
```typescript
// apps/mobile/src/sync/fileSync.ts (NEW)
import * as tus from 'tus-js-client';

export async function uploadFile(localPath: string, storagePath: string, accessToken: string) {
  const fileBlob = await fetch(localPath).then(r => r.blob());

  return new Promise((resolve, reject) => {
    const upload = new tus.Upload(fileBlob, {
      endpoint: `https://${PROJECT_REF}.storage.supabase.co/storage/v1/upload/resumable`,
      headers: {
        authorization: `Bearer ${accessToken}`,
        'x-upsert': 'true',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: {
        bucketName: 'walkthrough-assets',
        objectName: storagePath,
        contentType: fileBlob.type,
        cacheControl: '3600',
      },
      chunkSize: 6 * 1024 * 1024,  // Supabase requires exactly 6MB
      retryDelays: [0, 3000, 5000, 10000, 20000],
      onError: reject,
      onSuccess: () => resolve(storagePath),
    });
    upload.findPreviousUploads().then(prev => {
      if (prev.length) upload.resumeFromPreviousUpload(prev[0]);
      upload.start();
    });
  });
}
```

**Verified facts** (Context7 + Supabase docs, HIGH confidence):
- Supabase's tus endpoint: `https://{projectRef}.storage.supabase.co/storage/v1/upload/resumable`
- Chunk size **must be 6MB**, non-negotiable per Supabase docs
- `bucketName` + `objectName` go in tus metadata, not the URL path
- `x-upsert: true` to allow re-uploads
- Authorization is the Supabase session access token

**React Native caveat:** Supabase's docs do not officially confirm React Native support for the resumable endpoint. Strategy:
- The package already exists in mobile dependencies (per PROJECT.md constraints)
- `tus-js-client` README explicitly lists React Native support
- A spike test (upload one ~10MB video from mobile) is needed before counting on it for production. **Flag this as a research milestone in Phase 0 of the roadmap.**

### Pattern 4: Continuous-scroll page rendering (web)

**What:** Render every floor/page as its own `PdfPageSurface` (or `ImagePageSurface`) stacked vertically inside a scrollable container. The left rail's "click to jump" smooth-scrolls to the matching surface's element via `scrollIntoView({ behavior: 'smooth' })`.

**When to use:** Per "App Description.txt" — Acrobat-like UX is the explicit mental model.

**Trade-offs:** Many pages = many `<Page>` instances = memory cost. Mitigation: virtualize with `react-window` or react-pdf's own page-by-page lazy mode if document has >20 pages. For internal-use Phase 2 demo, naive render is fine.

### Pattern 5: Overlay coordinate alignment (anti-misalignment)

**What:** From react-pdf docs: "do not resize the `<canvas>` with CSS — it desyncs the text/annotation/canvas layers." Same trap applies to the pin overlay. Solution: a `<PdfPageSurface>` containing the `<Page>` and the pin overlay both sized by the **same** prop (`width` or `scale` passed to `<Page>`, and the overlay's container set to `position: relative` with computed `width / height` from `onLoadSuccess`'s `page.getViewport()`).

**When to use:** Always, when overlaying interactive elements on a PDF page.

## Data Flow

### Pin lifecycle (the canonical end-to-end flow)

```
User taps canvas (mobile)
  │
  ▼
PanZoomCanvas captures gesture event { x, y } in container px
  │
  ▼  pxToPagePercent({ x, y }, pageRect)  -- packages/shared/src/coords.ts
  │
  ▼  newPin: { id: uuid(), pageIndex, xPct, yPct, version: 1, ownerId, walkthroughId, ... }
  │
  ├─► localDatabase.insertNode(newPin)             -- SQLite, instant local visibility
  ├─► enqueueOperation({ entity: 'nodes', op: 'insert', payload: newPin, version: 1 })
  └─► UI re-renders PinLayer with new pin

[user keeps working; queue drains in background or on Sync button]

syncOutbox()
  │
  ▼ pop operation from outbox
  ▼ upsertWithVersionCheck({ entity: 'nodes', payload, version: 1 })
  ▼ supabase.from('nodes').upsert(payload).lte('version', 1)
  ▼ on success: markOutboxSynced(opId)
  ▼ on conflict: insert sync_conflicts row, leave outbox row marked 'conflict'

[some time later, user opens web viewer]
  │
  ▼ WalkthroughViewer mounts -> getWalkthroughDetails(walkthroughId)
  ▼ supabase.from('nodes').select('*').eq('walkthrough_id', id)
  ▼ for each node: PinLayer renders <Pin/> at pagePercentToPx(node, pageRect)
  ▼ identical math to mobile -> same visual position

[user drags pin on web]
  │
  ▼ onDrag: clientX/Y -> relative -> pxToPagePercent
  ▼ optimistic UI update + Server Action upsertNode({...node, version: node.version + 1})
  ▼ Server Action: supabase.from('nodes').upsert(...).lte('version', node.version + 1)
  ▼ if mobile is offline with a conflicting older version, conflict will fire
     when mobile reconnects (mobile's old version <= remote new version FAILS check)
```

### File upload flow (capture → storage)

```
User taps "photo" tool, captures image
  │
  ▼ camera returns localUri
  ▼ copy to walkthroughs/{id}/media/photos/{filename}
  ▼ insert media_assets row: { id, storage_path: canonicalPath, uploaded_at: null, version: 1 }
  ▼
  ├─► enqueueOperation({ entity: 'media_assets', op: 'insert', payload: {...}, version: 1 })
  └─► enqueueFileUpload({ localPath, storagePath: canonicalPath })
                                  │
                                  ▼  (separate queue, runs after metadata syncs)
                                  ▼  fileSync.uploadFile(localPath, storagePath, token)
                                  ▼  tus chunks 6MB at a time, resumable across app restarts
                                  ▼  on success: update media_assets.uploaded_at = now()
                                  ▼  enqueueOperation update for that field
```

### Master audio + audio_ranges flow

```
User taps "Start Walkthrough"
  ▼ recorder.start()
  ▼ INSERT audio_recordings { id, walkthrough_id, started_at: now, ended_at: null, ... }
  ▼ enqueue audio_recordings insert

[time passes; user places nodes; each node captures elapsedMs]

User places node at t=12500ms
  ▼ existing buildAudioRange(captureWindowForTimestamp(elapsedMs, ...))
       -> { start_ms: max(0, 12500-15000), end_ms: 12500+15000, recording_id: <linked> }
  ▼ INSERT audio_ranges { id, recording_id, node_id, start_ms, end_ms, version: 1 }
  ▼ enqueue audio_ranges insert

User taps "Stop Walkthrough"
  ▼ recorder.stop() -> uri
  ▼ copy to walkthroughs/{id}/audio/master.m4a
  ▼ UPDATE audio_recordings SET ended_at = now(), duration_ms = ..., storage_path = <canonical>
  ▼ enqueue audio_recordings update
  ▼ enqueueFileUpload for the audio file
```

This addresses CONCERNS.md "Missing Audio Recording Persistence" cleanly:
- The `audio_recordings` row exists from `start`, not just at `stop` (so a crash mid-walk doesn't lose the metadata; the row will have `ended_at: null` which is a valid state)
- `audio_ranges` reference the recording_id by FK; they sync independently
- The audio FILE syncs separately on the file-upload queue
- All three pieces (recording row, range rows, audio file) can succeed independently and reconcile when all arrive

### State management

- **Web:** Server Components read from Supabase on every navigation; Server Actions mutate; client state is pure UI (open popups, current zoom, active tool). No global store needed.
- **Mobile:** SQLite is the working copy; React state is just a `useEffect`-driven cache of the current screen's slice. No Redux/Zustand needed; the existing pattern (`useEffect` -> setState from SQLite query) is sufficient.

## Build Order Implications (the dependency graph)

This is the answer to question #6 — **which pieces must lock before others can be built or tested**:

```
Phase A: FOUNDATIONS (must come first; nothing tests without these)
  A1. coords.ts in shared + tests pass
       └─► unblocks A2, B1, B2, C1
  A2. types.ts: add pageIndex on Node, AudioRecording, AudioRange
       └─► unblocks all entity work
  A3. outbox.ts typed registry in shared
       └─► unblocks B3, C3

Phase B: WEB VIEWER (highest visible value per "key decisions" — "Web viewer first")
  B1. PdfPageSurface (web) renders react-pdf, emits viewport dims
       └─► requires A1
  B2. ImagePageSurface (web)
       └─► requires A1
  B3. ScrollCanvas + FloorRail + TopBar (shell, no pins yet)
       └─► requires B1, B2
  B4. PinLayer + Pin + tap-to-place
       └─► requires B3, A1, A2
  B5. Pin drag (with popup follow)
       └─► requires B4
  B6. Popup + ExpandedSidebar + multi-popup behavior
       └─► requires B4
  B7. Server Actions: upsertNodeAction (with version check)
       └─► requires A2

Phase C: MOBILE PARITY
  C1. PdfPageSurface (mobile) + PanZoomCanvas (gesture-handler)
       └─► requires A1; SPIKE first to confirm gesture overlay strategy works with react-native-pdf
  C2. ImagePageSurface (mobile)
       └─► requires A1
  C3. Tap-to-place using same coords.ts math as web
       └─► requires C1, C2, A1, A3
       (this is when "Hardcoded Node Coordinates" CONCERN is resolved)
  C4. Drag pins on mobile
       └─► requires C3
  C5. Popup parity on mobile
       └─► requires C3

Phase D: SYNC ENGINE UPGRADES
  D1. Version-aware upsert in syncQueue.ts
       └─► requires A2, A3
  D2. Conflict record creation
       └─► requires D1
  D3. fileSync.ts via tus-js-client
       └─► SPIKE: confirm tus + Supabase + RN + 6MB chunks work end-to-end
       └─► requires A3
  D4. audio_recordings row created at start (not just stop)
       └─► requires A2, D1

Phase E: FILE UPLOAD INTEGRATION
  E1. media_assets two-phase enqueue
       └─► requires D1, D3
  E2. audio file two-phase enqueue
       └─► requires D4, D3
  E3. video file two-phase enqueue
       └─► requires D3
```

### Critical lock points

1. **A1 (coords.ts) must lock before any pin work.** Both apps depend on identical math. Any later change to the model is a data migration. Bake the round-trip tests first.
2. **A3 (outbox typed registry) must lock before sync upgrades.** D1 depends on operations carrying `version` and a known `entity`.
3. **C1 (mobile gesture overlay) is the highest-risk technical spike.** `react-native-pdf` does not give pixel-precise tap coords. If approach #1 (transparent gesture overlay) doesn't work on real devices, the whole mobile-pin story needs a redesign. Spike before committing to the rest of phase C.
4. **D3 (tus + RN + Supabase) is the second-highest-risk spike.** Spike with a 5MB photo before building E1/E2/E3 on top of it.

### Parallelizable

- B1–B6 (web viewer) can proceed in parallel with the C1 spike, because A1 + A2 unblock both.
- D1/D2 (sync upgrades) can proceed in parallel with B (web doesn't use the mobile sync path).
- Anything in A is sequential; it's the trunk.

## Scaling Considerations (this milestone is internal-use only)

| Scale | Adjustments |
|-------|-------------|
| 1 user (now, demo target) | Naive render of all PDF pages. No virtualization. SQLite outbox table can grow to a few hundred rows safely. |
| 10–100 walkthroughs | Add `react-window` page virtualization on web if any one walkthrough exceeds ~20 pages. Add periodic outbox compaction on mobile (purge synced ops older than 7 days). |
| Production multi-tenant (out of milestone scope per PROJECT.md) | Add the RLS performance work flagged in CONCERNS.md "RLS performance review for walkthroughs_shared_select"; consider dedicated rasterization pipeline for low-end mobile. |

The user is "non-technical" and the demo target is "I can demo this to one person without it being embarrassing" (PROJECT.md). **Do not pre-optimize.**

## Anti-Patterns (specific to this milestone)

### Anti-Pattern 1: Putting react-pdf or react-native-pdf in `packages/shared`

**What people do:** "Both apps need PDF rendering, so let's wrap it in shared and abstract."
**Why wrong:** `packages/shared` has zero platform dependencies (per existing CONVENTIONS — confirmed in STRUCTURE.md import boundaries). The two libraries cannot be unified — one is browser-only canvas, the other is a native bridge. A shared abstraction over them would just be an interface that both apps re-implement with the same shape, with no logic actually shared. Pure ceremony.
**Do this instead:** Per-app `PdfPageSurface.tsx` files that share an **interface** (props in, dimension events out) but not an implementation. Share the math (coords.ts), not the rendering.

### Anti-Pattern 2: Storing pin coords as pixels-on-render

**What people do:** Save `x: 432, y: 887` (the click position relative to the rendered surface).
**Why wrong:** Render size depends on viewport, zoom, and DPI. A pin saved at 432px on a 1500px-wide laptop render is at 145px on a 500px-wide phone render (or worse, totally off-screen). Plus, when the user changes zoom, every pin would visually jump.
**Do this instead:** Page-percent (0..1). Convert to pixels only at render time. See coordinate model section above.

### Anti-Pattern 3: Single combined sync loop for metadata + files

**What people do:** Iterate the outbox, and for each row either upsert (metadata) or upload (file) and move on.
**Why wrong:** A 50MB video upload in the middle of the loop will stall every cheap metadata op behind it. Network failure mid-upload abandons everything in line. Different retry semantics.
**Do this instead:** Two queues. Metadata queue drains fast; file queue drains slow with tus resumability. See Pattern 3 above.

### Anti-Pattern 4: `audio_recordings` row created only at stop

**What people do:** Capture metadata at end, insert one row with `started_at`, `ended_at`, `duration` populated.
**Why wrong:** App crash, OS audio interruption, or accidental kill mid-walk = no row, no FK target for audio_ranges captured during the walk. Data loss is silent.
**Do this instead:** Create the `audio_recordings` row at start with `ended_at: null`. Update at stop. The schema must allow nullable `ended_at`. See data flow + CONCERNS.md "Missing Audio Recording Persistence."

### Anti-Pattern 5: Skipping the gesture-handler overlay on mobile

**What people do:** "react-native-pdf has onPageSingleTap, just use that."
**Why wrong:** It only gives you the page number, not (x, y). You cannot place a pin at the tap position with that callback alone.
**Do this instead:** Wrap `<Pdf>` in a gesture-handler View at the same dimensions; let the overlay catch taps; use `pxToPagePercent` to convert. See "Mobile pan/zoom caveat" above. (Also documented in Phase 1 CONCERNS.md fix-approach.)

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Supabase Postgres (existing) | Direct SQL via `@supabase/supabase-js`; RLS-enforced | No change. New tables: `audio_recordings` row at start; bumped `nodes` schema. |
| Supabase Storage (existing, REST) | Web: SDK direct upload (small files); Mobile: tus-js-client at `/upload/resumable` | tus chunk size **must** be exactly 6MB. Mobile spike needed. |
| Supabase Auth (existing) | Web: cookie-based via proxy.ts; Mobile: SecureStore session | No change |
| react-pdf (NEW, web) | `<Document>` + `<Page>` with explicit `width` prop, `renderTextLayer={false}`, `renderAnnotationLayer={false}` for performance | Must `import 'react-pdf/dist/Page/AnnotationLayer.css'` only if annotations are kept; not needed for our use case. PDF.js worker must be configured (next/webpack quirk). |
| react-native-pdf (NEW, mobile) | `<Pdf source={{uri, cache: true}}>` + transparent gesture overlay | Native module — requires expo prebuild or dev client. Cannot run in Expo Go. |
| tus-js-client (existing dep, unused) | `new tus.Upload(blob, {endpoint, headers, metadata, chunkSize: 6*1024*1024})` | RN support claimed in tus README; verify on real device. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| `packages/shared` ↔ apps | Type imports + pure function calls | No DOM, no RN, no React. Enforced by ESLint or convention. |
| `apps/web` ↔ Supabase | Server Actions + Server Components | No client-side mutations. Existing pattern. |
| `apps/mobile` UI ↔ SQLite | Direct calls in event handlers | Existing pattern. |
| `apps/mobile` SQLite ↔ Outbox | Every UI mutation MUST also enqueue | Convention; tested via shared sync tests. |
| `apps/mobile` Outbox ↔ Supabase | `syncOutbox()` (metadata) + `syncFiles()` (binaries) | Two separate queues; do not merge. |
| `apps/mobile` PdfPageSurface ↔ PinLayer | Pass `pageRect: {width, height}` via React context or prop | Without this, pins float at random positions. |

## Sources

- **Existing repo:** `.planning/codebase/ARCHITECTURE.md`, `STRUCTURE.md`, `CONCERNS.md` (HIGH confidence — direct from authors)
- **Project goals:** `.planning/PROJECT.md`, `App Description.txt` (HIGH confidence — user-authored)
- **react-pdf:** Context7 `/wojtekmaj/react-pdf` — viewport, renderMode, layer alignment caveat (HIGH confidence)
- **react-native-pdf:** Context7 `/wonday/react-native-pdf` — confirmed `onPageSingleTap` only emits page number, no x/y (HIGH confidence — explains gesture-overlay necessity)
- **tus-js-client:** Context7 `/tus/tus-js-client` — resumable upload pattern, findPreviousUploads (HIGH confidence)
- **Supabase tus integration:** https://supabase.com/docs/guides/storage/uploads/resumable-uploads — endpoint URL, 6MB chunk requirement, header set (HIGH confidence; React Native compat = MEDIUM, needs spike)
- **Supabase storage SDK:** Context7 `/supabase/supabase-js` — direct upload + signed URL APIs for web path (HIGH confidence)

---
*Architecture research for: mobile-first walkthrough capture (brownfield milestone)*
*Researched: 2026-04-25*

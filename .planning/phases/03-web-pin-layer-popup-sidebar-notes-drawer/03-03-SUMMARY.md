---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "03"
subsystem: server-actions-data-layer
tags: [server-actions, supabase, walkthroughs, media, audio, notes, upload]
dependency_graph:
  requires:
    - "public.create_node_with_auto_name RPC (Plan 01)"
    - "nodes.page_index/x_pct/y_pct columns (Plan 01)"
    - "media_assets.kind CHECK extended to include 'audio' (Plan 01)"
  provides:
    - "10 Server Actions: createNodeAction, updateNodeAction, deleteNodeAction, upsertNodeNotesAction, upsertWalkthroughNotesAction, createSignedUploadUrlForPinMediaAction, attachMediaAction, deleteMediaAction, attachAudioAction, deleteAudioAction"
    - "getWalkthroughDetails: nodeMedia, nodeAudio, nodeNotes, walkthroughNotes derived views"
    - "uploadPinMedia() browser helper (4-step signed-URL pattern)"
    - "uploadPinAudio() browser helper (Blob/File, 4-step signed-URL pattern)"
  affects:
    - plans: [03-04, 03-05, 03-06, 03-07, 03-08]
      reason: "All Phase 3 UI plans (pin layer, popup, sidebar, notes drawer, media carousel) call these actions directly"
tech_stack:
  added: []
  patterns:
    - "Discriminated-union Server Action result {ok:true,...}|{ok:false,reason}"
    - "RLS belt-and-suspenders: requireUser() + .eq('owner_id', user.id) on every mutation"
    - "4-step signed-URL upload: prep-action + XHR PUT + finalize-action (Phase 2 pattern)"
    - "Soft-delete convention matching Phase 1 SyncableEntity (deleted_at timestamp)"
    - "Storage cleanup best-effort (log on error, don't block the soft-delete)"
    - "Promise.all parallel data fetch with per-query error capture (Phase 2 pattern)"
key_files:
  created:
    - apps/web/src/lib/pin-media.ts
    - apps/web/src/lib/pin-audio.ts
  modified:
    - apps/web/src/app/actions.ts
    - apps/web/src/lib/walkthroughs.ts
decisions:
  - "Soft-delete used for node/notes/media_assets rows (not hard-delete) to match Phase 1 SyncableEntity convention and preserve audit trail for Phase 5 sync"
  - "Storage cleanup is best-effort in deleteNodeAction/deleteMediaAction — logs on error, never rolls back the soft-delete (orphaned storage objects are recoverable by a later sweeper)"
  - "attachAudioAction and deleteAudioAction add audio-kind guards and delegate to attachMediaAction/deleteMediaAction rather than duplicating logic"
  - "getWalkthroughDetails notes query: belt-and-suspenders .eq('owner_id', walkthrough.owner_id) using the already-fetched walkthrough row (avoids extra auth.getUser() call inside Promise.all)"
  - "media_assets order changed from descending to ascending captured_at_ms so carousel index 0 = first-added (matches slide-deck UX)"
  - "NodeRecord drops raw x/y from TS type (columns still in SELECT for Phase 6 CONC-04 cleanup); TODO Plan 04 comment left at select site"
metrics:
  duration_seconds: 378
  completed_date: "2026-04-28"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 2
status: DONE
---

# Phase 3 Plan 03: Server Actions & Data Layer Summary

**One-liner:** 10 new Server Actions covering node/notes/media/audio CRUD (all discriminated-union, no redirect(), RLS-belted), walkthroughs.ts extended with per-node coords + nodeMedia/nodeAudio/nodeNotes/walkthroughNotes derived views, and two browser-side upload helpers (pin-media.ts, pin-audio.ts) wiring the Phase 2 signed-URL pattern to per-pin media and audio.

## Objective

Build the server-side data contract Phase 3's UI plans depend on: Server Actions for node CRUD + per-pin/per-walkthrough notes + per-pin media + per-pin audio, plus a walkthroughs.ts data layer extension that surfaces the new coordinates, and two thin upload helpers so Plans 04–08 can focus on UI without re-deriving the data shape.

## Status

**DONE.** Both tasks complete. All 4 plan files compile and lint clean (`tsc --noEmit` and `eslint` both exit 0). 10 new Server Actions exported, walkthroughs.ts extended, pin-media.ts and pin-audio.ts created.

## What Shipped

### Task 1 — `apps/web/src/app/actions.ts` (10 new Server Actions)

All appended under the `// PHASE 3` section marker after the existing Client-Orchestrator-Driven Actions:

| Action | Purpose |
|--------|---------|
| `createNodeAction` | Calls `create_node_with_auto_name` RPC for walkthrough-wide "Node N" numbering (D-05) |
| `updateNodeAction` | Partial update: title, pageIndex, xPct, yPct, floorId |
| `deleteNodeAction` | Soft-deletes node + notes + media_assets; Storage cleanup under `walkthroughs/{wId}/nodes/{nId}/` (D-49) |
| `upsertNodeNotesAction` | Insert-or-update per-pin notes row (TipTap JSON, D-32) |
| `upsertWalkthroughNotesAction` | Insert-or-update walkthrough-level notes (nodeId=null, floorId=null, D-33) |
| `createSignedUploadUrlForPinMediaAction` | Pre-insert media_assets row + issue signed PUT URL (D-49 path) |
| `attachMediaAction` | Bump captured_at_ms to mark upload visible |
| `deleteMediaAction` | Soft-delete row + Storage object removal (best-effort) |
| `attachAudioAction` | Audio-kind guard → delegates to attachMediaAction |
| `deleteAudioAction` | Audio-kind guard → delegates to deleteMediaAction |

Private helper `mimeToExt()` added (not exported) alongside Action 6.

### Task 2 — `apps/web/src/lib/walkthroughs.ts` (extended data layer)

- **`NodeRecord` type**: `pageIndex`, `xPct`, `yPct` added; raw `x`/`y` dropped from TS type (columns remain in SELECT for Phase 6 CONC-04 cleanup — `TODO Plan 04` comment left at the select site)
- **`NoteRecord` type**: `floor_id`, `walkthrough_id`, `updated_at` added for scope partitioning
- **`MediaRecord` type**: `kind` narrowed to `"photo" | "video" | "audio"` (Plan 01 extension); `signedUrl` field added
- **`WalkthroughDetails` type**: four new fields: `nodeMedia`, `nodeAudio`, `nodeNotes`, `walkthroughNotes`
- **Promise.all queries**: nodes select includes `page_index,x_pct,y_pct,x,y`; notes select includes `floor_id,walkthrough_id,updated_at` with owner_id belt-and-suspenders; media order changed to ascending `captured_at_ms`
- **Post-processing**: raw node rows mapped to `NodeRecord` with camelCase coords; all media assets resolved to signed URLs via new `signedMediaUrl()` helper; media partitioned into `nodeMedia` / `nodeAudio` maps; notes partitioned into `nodeNotes` Record and `walkthroughNotes` singleton
- **`signedMediaUrl()` helper**: same 24h TTL as `signedAssetUrl()`

### Task 2 — `apps/web/src/lib/pin-media.ts` (new)

`uploadPinMedia({ nodeId, file, onProgress? })` — 4-step Phase 2 signed-URL pattern:
1. Pre-validate extension/MIME (image or video) + 100 MB cap
2. `createSignedUploadUrlForPinMediaAction` → signed PUT URL + mediaAssetId
3. XHR PUT with progress callback
4. `attachMediaAction` → marks row visible

### Task 2 — `apps/web/src/lib/pin-audio.ts` (new)

`uploadPinAudio({ nodeId, blob, fileName, fileType, onProgress? })` — same 4-step pattern:
- Accepts `Blob` (MediaRecorder live recordings) or `File` (mp3 upload) — caller supplies `fileName`/`fileType` explicitly since Blobs have no `.name`
- Audio MIME validation: mp3, mp4/m4a, wav, webm
- Calls `createSignedUploadUrlForPinMediaAction` (kind='audio') + `attachAudioAction`

## Tasks Completed

| # | Name | Commit | Files |
|---|------|--------|-------|
| 1 | Add 10 Phase 3 Server Actions | `0489aea` | `apps/web/src/app/actions.ts` |
| 2 | Extend walkthroughs.ts + create pin-media.ts + pin-audio.ts | `0e98947` | `apps/web/src/lib/walkthroughs.ts`, `apps/web/src/lib/pin-media.ts`, `apps/web/src/lib/pin-audio.ts` |

## Deviations from Plan

None — plan executed exactly as written, with one minor internal implementation note:

The plan suggested using `supabase.auth.getUser()` inside the Promise.all for the notes owner filter. Instead, `walkthrough.owner_id` (already available from the walkthrough row fetched before the Promise.all) was used. This avoids an async call inside an array literal and is semantically equivalent — the walkthrough was already fetched with the RLS-enforced query that confirms ownership.

## Known Stubs

None. All 10 Server Actions are fully implemented (no placeholder bodies). The upload helpers follow the complete 4-step pattern. `getWalkthroughDetails` returns real data from Supabase — no hardcoded empty arrays in the new fields.

## Threat Flags

All new network surface is covered by the plan's `<threat_model>` (T-03-03-01 through T-03-03-10). No additional unplanned surface was introduced.

## Self-Check: PASSED

- File `apps/web/src/app/actions.ts` exists and exports 10 new functions.
- File `apps/web/src/lib/walkthroughs.ts` exists with `page_index`, `x_pct`, `nodeMedia`, `nodeAudio`, `nodeNotes`, `walkthroughNotes`.
- File `apps/web/src/lib/pin-media.ts` exists and exports `uploadPinMedia`.
- File `apps/web/src/lib/pin-audio.ts` exists and exports `uploadPinAudio`.
- Commit `0489aea` exists in `git log`.
- Commit `0e98947` exists in `git log`.
- `npx tsc --noEmit` exits 0.
- `npx eslint src/app/actions.ts src/lib/walkthroughs.ts src/lib/pin-media.ts src/lib/pin-audio.ts` exits 0.

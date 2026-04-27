---
id: 02-06
title: Smoke fixes — auto-upload + bulk delete + empty viewer state + loading skeleton
phase: 02
plan: 06
type: execute
wave: 5
depends_on: [02-01, 02-02, 02-03, 02-04, 02-05]
autonomous: true
files_modified:
  - apps/web/src/components/upload/home-tab-content.tsx
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/app/actions.ts
  - apps/web/src/app/actions.test.ts
  - apps/web/src/app/walkthroughs/[id]/loading.tsx
requirements: []
must_haves:
  truths:
    - "Picking a file on the Home dropzone starts the upload immediately — no separate Open-walkthrough button click required."
    - "User can multi-select walkthrough cards on Home and bulk-delete them; deletion cascades to floors, floor_assets, nodes, walkthrough_shares, and Storage objects."
    - "Opening a walkthrough with zero floors renders a centered empty-state card inside the canvas (not a blank dark area), with an Add-floor button that re-uses the existing addFloorPlanAction."
    - "Navigating to /walkthroughs/<id> shows an instant route-segment loading skeleton via Next 16 loading.tsx convention while the RSC fetches data."
  artifacts:
    - path: ".planning/phases/02-web-viewer-shell-format-support/02-06-SUMMARY.md"
      provides: "Per-fix diff + evidence + commit list. Re-flags AC #2 from CONTEXT.md as PASS."
      contains: "## Issues fixed"
user_setup: []
---

<objective>
Fix three smoke-pass regressions reported by the user during Plan 05's manual verification (Wave 4 Task 2):

1. Picking a file should start the upload immediately. Today the user has to click an extra "Open walkthrough" button.
2. There is no way to delete walkthroughs from the Home tab. Brownfield orphans (Phase 1 CONC-01 victims with 0 floors) accumulate and clutter the list.
3. Opening a 0-floor walkthrough shows an empty dark canvas. The user said this "looks very bad". Also, the tab opens instantly while the RSC is still fetching — needs a route-segment loading skeleton.

Output: three atomic commits + a slim 02-06-SUMMARY.md.
</objective>

<context>
@apps/web/src/components/upload/home-tab-content.tsx
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/app/actions.ts
@supabase/migrations/20260425153252_phase1_capture_schema.sql
@.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Auto-upload after file is picked</name>
  <files>apps/web/src/components/upload/home-tab-content.tsx</files>
  <action>
    - Replace the Dropzone `onFilePicked={(f) => setSelected(f)}` handler with a handler that sets `selected` and immediately calls `handleUpload(f)`.
    - Refactor `handleUpload` to accept the file as an argument so the closure over `selected` doesn't lag a render.
    - Remove the explicit "Open walkthrough" button entirely.
    - Keep the Retry path: on error, the UploadBanner Retry button re-calls `handleUpload(selected)` against the previously-picked file.
    - Update the UploadProgressOverlay rendering condition appropriately (it just needs `selected` to still be set, which it will be).
    - The Plan 05 testid REQUIRED_MARKERS list does NOT include `open-walkthrough-button`, so removing it is a no-op for verification.
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint`
    - `cd apps/web && npx vitest run` — all pre-existing 14 tests still pass.
    - `grep -n 'Open walkthrough' apps/web/src/components/upload/home-tab-content.tsx` returns no matches.
  </verification>
  <commit>feat(02-06): auto-upload on file pick — drop "Open walkthrough" button</commit>
</task>

<task type="auto">
  <name>Task 2: Bulk delete UI on Home + cascade delete Server Action</name>
  <files>
    - apps/web/src/app/actions.ts
    - apps/web/src/app/actions.test.ts
    - apps/web/src/components/upload/home-tab-content.tsx
  </files>
  <action>
    - Add `deleteWalkthroughsAction(ids: string[]): Promise<{ ok: true; deleted: number } | { ok: false; reason: string }>` to actions.ts.
    - Schema review (20260425153252_phase1_capture_schema.sql): `floors`, `walkthrough_shares`, and `floor_assets` ALL have `walkthrough_id ... on delete cascade`. `nodes`, `notes`, `node_links`, `media_assets`, `audio_recordings`, `audio_ranges`, `transcripts`, `action_items`, `movement_paths` also cascade off `walkthrough_id`. `node_types.walkthrough_id` cascades. So a single `delete from walkthroughs where id = any(ids) and owner_id = auth.uid()` cleans up all DB rows. Storage objects are OUTSIDE the SQL graph and need explicit deletion.
    - Action sequence per id:
      1. Verify ownership (filter by `owner_id`).
      2. Collect all `floor_assets.storage_path` for these walkthroughs.
      3. `supabase.storage.from("walkthrough-assets").remove(paths)` — log on failure, do not abort.
      4. `delete from walkthroughs where id in (...) and owner_id = auth.uid()` — DB cascade does the rest.
      5. `revalidatePath('/')`.
      6. Return `{ ok: true, deleted: <count> }`.
    - Tests in actions.test.ts: at least 3 cases — empty array returns `{ ok: true, deleted: 0 }`; non-owner is rejected (mock select returns empty); successful delete returns the count. Follow the existing mock pattern (deep `vi.fn` chain).
    - home-tab-content.tsx select-mode UI:
      - Header: a "Select" button right of `<h1>`. In select mode it becomes "Cancel"; a red "Delete (N)" button appears next to it (disabled when N=0).
      - Each card: in select mode, the entire card click toggles selection (instead of opening the tab). Show a checkbox indicator in the top-left.
      - Delete: confirm via `window.confirm("Delete N walkthrough(s)? This cannot be undone.")`. On success, clear selection, exit select mode, `router.refresh()` from `next/navigation`.
      - data-testids: `select-mode-toggle`, `delete-selected-button`, `walkthrough-card-checkbox`.
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint`
    - `cd apps/web && npx vitest run` — new tests pass; existing 14 still pass.
    - Re-grep all 24 Plan 05 REQUIRED_MARKERS — none missing.
  </verification>
  <commit>feat(02-06): bulk delete walkthroughs from home tab + cascade Server Action</commit>
</task>

<task type="auto">
  <name>Task 3: Empty viewer state for 0-floor walkthroughs + route loading skeleton</name>
  <files>
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/app/walkthroughs/[id]/loading.tsx
  </files>
  <action>
    - In WalkthroughViewer, when `initialData.floors.length === 0`, render a centered empty-state card inside the canvas area (replacing the empty floor-rail/scroll area):
      - "This walkthrough is empty"
      - Subtitle: "Add a floor plan to get started, or delete this walkthrough from Home."
      - "Add floor" button — opens a `<form action={addFloorPlanAction} encType="multipart/form-data">` with hidden `walkthroughId` and `levelIndex=0`, plus a hidden file input that the button click triggers (re-use the dropzone click→file-picker pattern).
      - data-testid="viewer-empty-state".
    - Keep ViewerToolbar / ZoomControls visible (they don't hurt; rendering them makes the toolbar still display the title and meta).
    - Create `apps/web/src/app/walkthroughs/[id]/loading.tsx` — a Next 16 route-segment loading file. Per node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md, the file exports a default function that returns the fallback UI; Next wraps `page.tsx` in `<Suspense>` automatically. Skeleton structure: top-bar shimmer (title + meta line), floor-rail shimmer (3 placeholder rows), canvas shimmer (one large rectangle). Use `<div className="animate-pulse bg-[var(--bg-elev-1)]">` style placeholders.
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint && build` — all exit 0.
    - `grep -rq 'data-testid="viewer-empty-state"' apps/web/src/components/viewer/walkthrough-viewer.tsx`.
    - `[ -f apps/web/src/app/walkthroughs/\[id\]/loading.tsx ]`.
  </verification>
  <commit>feat(02-06): empty viewer state for 0-floor walkthroughs + route loading skeleton</commit>
</task>

</tasks>

<success_criteria>
- All three commits land cleanly on master.
- typecheck + lint + test + build all exit 0 after the last commit.
- Plan 05 REQUIRED_MARKERS list still passes (24/24).
- 02-06-SUMMARY.md committed under .planning/phases/02-web-viewer-shell-format-support/.
- VERIFICATION.md is NOT touched (user owns that file during the manual smoke pass).
</success_criteria>

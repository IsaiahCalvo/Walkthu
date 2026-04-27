---
phase: 02
plan: 06
subsystem: web
tags: [smoke-fixes, ux, brownfield-cleanup]
dependency-graph:
  requires: [02-01, 02-02, 02-03, 02-04, 02-05]
  provides: [home-bulk-delete, viewer-empty-state, route-loading-skeleton, auto-upload-on-pick]
  affects: [home-tab-content, walkthrough-viewer, actions]
tech-stack:
  added: []
  patterns:
    - "Single window.confirm guard before destructive bulk actions"
    - "DB-cascade-first delete: rely on schema FK ON DELETE CASCADE; clean Storage explicitly because it lives outside the SQL graph"
    - "Form-driven Server Action for empty-state Add-floor (re-uses existing addFloorPlanAction; no orchestrator needed for this surface)"
    - "Next 16 loading.tsx route-segment skeleton (auto-Suspense-wrapped per docs)"
key-files:
  created:
    - "apps/web/src/app/walkthroughs/[id]/loading.tsx — Next 16 route-segment skeleton"
  modified:
    - "apps/web/src/components/upload/home-tab-content.tsx — auto-upload + select mode + delete UI"
    - "apps/web/src/components/viewer/walkthrough-viewer.tsx — empty-state branch when floors=0"
    - "apps/web/src/app/actions.ts — deleteWalkthroughsAction with cascade + Storage cleanup"
    - "apps/web/src/app/actions.test.ts — 5 new vitest cases for deleteWalkthroughsAction"
decisions:
  - "Storage cleanup before DB cascade — partial Storage failure is logged + tolerated, not blocking. Rationale: Storage orphans are recoverable later via janitor sweep; lost DB rows are not."
  - "Empty-state Add-floor uses form-driven addFloorPlanAction (legacy path) instead of the new signed-URL orchestrator. Rationale: simplest surface for a rare edge case; the orchestrator was built specifically to avoid mid-flow redirects on the create-walkthrough path, and adding-a-floor-to-existing already returns to the same URL via the existing redirect."
  - "Confirmation = native window.confirm rather than a custom modal. Rationale: cheapest possible guard for an admin action that's always user-initiated; if usage shows misclicks, swap for a real modal in Phase 6."
metrics:
  duration: "~70 minutes wall-clock"
  completed_date: "2026-04-27"
---

# Phase 2 Plan 06: Smoke fixes — auto-upload + bulk delete + empty viewer state + loading skeleton — Summary

Three concrete UX fixes from the user's manual smoke pass on Plan 05 Wave 4 Task 2. All applied as atomic commits with no architectural changes.

## Issues fixed (verbatim from user report)

1. **"Why does the user have to click Open walkthrough after picking a file?"** Drop or pick should start the upload immediately.
2. **"There's no way to delete walkthroughs from Home."** Brownfield orphans (Phase 1 CONC-01 victims with 0 floors) accumulate and clutter the list — no admin UI to nuke them.
3. **"This empty walkthrough viewer looks very bad."** Opening a 0-floor walkthrough renders an empty dark canvas. Also: the tab opens instantly while the RSC is still fetching, which feels broken.

## Fix-by-fix diff

### FIX 1 — Auto-upload after file pick (`d133d0e`)

**File:** `apps/web/src/components/upload/home-tab-content.tsx`

**What changed:**
- `handleUpload` now takes the picked `File` as an argument (rather than reading the closure-captured `selected` state, which lags one render).
- The Dropzone `onFilePicked` handler wraps `handleUpload(f)` in `startTransition`.
- Removed the explicit `<button>Open walkthrough</button>` and the `selected`-only opening overlay condition.
- Retry path preserved: `UploadBanner` Retry still calls `handleUpload(selected)` because we set `selected` at the top of `handleUpload`, before the result of the upload comes back.

**Why it works:** The previous flow had two state checkpoints (pick → click → upload); now it's one (pick → upload). The Plan 05 `REQUIRED_MARKERS` list does not include `open-walkthrough-button`, so removing it does NOT regress verification.

**Evidence:**
- `grep -n 'Open walkthrough' apps/web/src/components/upload/home-tab-content.tsx` returns 1 line — the comment explaining the change. No JSX button.
- typecheck + lint + 14/14 vitest cases all pass after the fix.

### FIX 2 — Bulk delete UI on Home + cascade delete Server Action (`f0a4b2a`)

**Files:**
- `apps/web/src/app/actions.ts` (added `deleteWalkthroughsAction`)
- `apps/web/src/app/actions.test.ts` (5 new cases)
- `apps/web/src/components/upload/home-tab-content.tsx` (select-mode UI)

**Schema review** (`supabase/migrations/20260425153252_phase1_capture_schema.sql`): the schema declares `ON DELETE CASCADE` from `walkthroughs.id` to every child table that matters (`floors`, `walkthrough_shares`, `floor_assets`, `nodes`, `notes`, `node_links`, `node_types`, `media_assets`, `audio_recordings`, `audio_ranges`, `transcripts`, `action_items`, `movement_paths`). So a single `DELETE FROM walkthroughs WHERE id IN (...) AND owner_id = auth.uid()` cleans up the entire DB graph. Storage objects live outside the SQL FK graph and need explicit `storage.remove()`.

**Action sequence:**
1. Empty-array short-circuit → `{ ok: true, deleted: 0 }`.
2. Ownership filter — re-query `walkthroughs` for the caller's id; non-owners silently drop out.
3. Collect `floor_assets.storage_path` for owned ids.
4. `storage.from("walkthrough-assets").remove(paths)` — best-effort log on failure, do NOT block.
5. `delete from walkthroughs where id in (ownedIds) and owner_id = user.id` — DB cascade does the rest.
6. `revalidatePath('/')`.

**Test coverage** (5 new cases, total now 19/19):
- Empty array → `{ ok: true, deleted: 0 }` without touching DB.
- Non-owner ids → `{ ok: true, deleted: 0 }`, ownership query happens, delete does NOT.
- Happy-path end-to-end: ownership, asset paths, storage remove, DB delete all called in order.
- Storage partial failure: DB delete still runs, returns `{ ok: true, deleted: 1 }`.
- DB delete failure: surfaces as `{ ok: false, reason: ... }`.

**UI:**
- Header: "Select" button next to `<h1>`. In select mode it becomes "Cancel" + a red "Delete (N)" button (disabled when N=0).
- Each card: in select mode, click toggles selection rather than opening the tab; checkbox indicator (✓ when checked) appears top-left.
- `window.confirm("Delete N walkthrough(s)? This cannot be undone.")` guard before the action call.
- On success: clear selection, exit select mode, `router.refresh()`.

**New testids:** `select-mode-toggle`, `delete-selected-button`, `walkthrough-card-checkbox`.

**Plan 05 marker check:** all 24 REQUIRED_MARKERS still present (re-grepped; none removed).

### FIX 3 — Empty viewer state + route loading skeleton (`a8bf430`)

**Files:**
- `apps/web/src/components/viewer/walkthrough-viewer.tsx`
- `apps/web/src/app/walkthroughs/[id]/loading.tsx` (NEW)

**Empty state:** When `initialData.floors.length === 0`, render a centered card inside the canvas area:
- Title: "This walkthrough is empty"
- Subtitle: "Add a floor plan to get started, or delete this walkthrough from Home."
- "Add floor" button: triggers a hidden `<input type=file>` whose `onChange` calls `form.requestSubmit()`. The form's `action` is the existing `addFloorPlanAction` — we re-use the legacy form-driven path because adding a floor to an existing walkthrough doesn't have CONC-01's mid-flow-redirect problem (it always redirects back to `/walkthroughs/<id>`, the same URL, so any error surfacing fits the existing pattern).
- New testid: `viewer-empty-state`.

**FloorRail / ViewerToolbar / ZoomControls** still render — they don't visually clash because the empty-state card occupies the canvas column and the rail collapses to its empty header.

**Loading skeleton** (`apps/web/src/app/walkthroughs/[id]/loading.tsx`): Per Next 16 docs (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md` line 78: "loading.js will be nested inside layout.js. It will automatically wrap the page.js file and any children below in a <Suspense> boundary"), exporting a default function from this file is sufficient — Next handles Suspense wiring. Skeleton mirrors the viewer structure (top-bar shimmer, 3-row floor-rail shimmer, big canvas shimmer) using `animate-pulse bg-[var(--bg-elev-1)]` placeholders. This eliminates the "tab opens but content blank" lag the user described.

## Commit list

| # | Hash      | Type      | Message                                                                       |
|---|-----------|-----------|-------------------------------------------------------------------------------|
| 1 | `d736e81` | docs      | docs(02-06): smoke-fixes plan                                                 |
| 2 | `d133d0e` | feat      | feat(02-06): auto-upload on file pick — drop "Open walkthrough" button        |
| 3 | `f0a4b2a` | feat      | feat(02-06): bulk delete walkthroughs from home tab + cascade Server Action   |
| 4 | `a8bf430` | feat      | feat(02-06): empty viewer state for 0-floor walkthroughs + route loading skeleton |

## Verification

- `npm --workspace=@walkthrough/web run typecheck` → exit 0.
- `npm --workspace=@walkthrough/web run lint` → exit 0 (2 pre-existing `<img>` warnings only, both from Phase 2 Plan 04, none introduced here).
- `cd apps/web && npx vitest run` → 19/19 tests pass (was 14; added 5 for `deleteWalkthroughsAction`).
- `npm --workspace=@walkthrough/web run build` → success; route table shows `/walkthroughs/[id]` (loading.tsx is a fallback, not a route).
- Plan 05 `REQUIRED_MARKERS` (24 testids): all present after this plan.

## Acceptance Criteria re-flag

CONTEXT.md AC #2 — "drop a file → walkthrough opens automatically within 3s" — was already structurally PASS (the orchestrator opens the tab on success), but the explicit "Open walkthrough" button click violated the SPIRIT of "automatically". With FIX 1, this AC is now PASS in both letter and spirit. **The user owns 02-VERIFICATION.md during the manual smoke pass — this summary does not modify that file. The user should re-test AC #2 and update VERIFICATION.md themselves.**

## Brownfield orphan resolution

The Phase 1 CONC-01 bug (mid-flow redirects + early row commits) created walkthroughs with 0 floors that the Phase 2 viewer couldn't render meaningfully. Two complementary fixes here address those orphans:

- **FIX 2 (bulk delete)** lets the user nuke the entire backlog in one action.
- **FIX 3 (empty viewer state)** makes the orphans tolerable until the user gets around to deleting them — instead of a blank dark canvas, they see a clear empty-state card with delete + add-floor affordances.

Together these convert the brownfield from "permanent embarrassment" to "manageable cleanup task".

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Tightened mock types in `actions.test.ts`**
- **Found during:** FIX 2 typecheck after first attempt.
- **Issue:** `vi.fn(async () => ({ data: ..., error: null }))` narrowed `error` to literal `null`, so `mockResolvedValueOnce({ error: { message: ... } })` triggered `TS2322: Type '{...}' is not assignable to type 'null'`.
- **Fix:** Introduced `type SbResult<T> = { data: T | null; error: { message: string } | null }` and gave each terminal mock an explicit return type. Also dropped a stray `as Error` cast.
- **Files modified:** `apps/web/src/app/actions.test.ts`
- **Commit:** Folded into `f0a4b2a` (FIX 2 atomic commit — fix surfaced and was resolved within the same task).

**2. [Rule 1 - Bug] Removed unused eslint-disable in `actions.ts`**
- **Found during:** FIX 2 lint.
- **Issue:** `// eslint-disable-next-line no-console` on the storage-cleanup warn was flagged as unused (project's eslint config doesn't enable `no-console`).
- **Fix:** Replaced the directive with a plain explanatory comment.
- **Files modified:** `apps/web/src/app/actions.ts`
- **Commit:** Folded into `f0a4b2a`.

No Rule 4 (architectural) deviations.

## Self-Check: PASSED

- [x] `apps/web/src/components/upload/home-tab-content.tsx` exists and contains `data-testid="select-mode-toggle"`, `delete-selected-button`, `walkthrough-card-checkbox` — verified via grep.
- [x] `apps/web/src/app/actions.ts` exports `deleteWalkthroughsAction` — verified by typecheck and import in test file.
- [x] `apps/web/src/app/actions.test.ts` has 11 cases (was 6) — verified by `vitest run` output (19 total tests across 2 files).
- [x] `apps/web/src/components/viewer/walkthrough-viewer.tsx` contains `data-testid="viewer-empty-state"` — verified via grep at line 175.
- [x] `apps/web/src/app/walkthroughs/[id]/loading.tsx` exists — verified via `ls -la`.
- [x] Commits `d736e81`, `d133d0e`, `f0a4b2a`, `a8bf430` all present in `git log` — verified.

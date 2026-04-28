---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "02"
subsystem: web-viewer
tags: [dependencies, css-tokens, phase2-sweeps, tiptap, floating-ui]
dependency_graph:
  requires: [03-01]
  provides: [tiptap-deps, floating-ui-dep, light-surface-tokens, sheets-rename, pandrag-widening, banner-removal]
  affects: [03-03, 03-04, 03-05, 03-06, 03-07, 03-08]
tech_stack:
  added:
    - "@tiptap/react ^3.16 (resolved 3.22.5)"
    - "@tiptap/pm ^3.16 (resolved 3.22.5)"
    - "@tiptap/starter-kit ^3.16 (resolved 3.22.5)"
    - "@tiptap/extension-text-align ^3.16 (resolved 3.22.5)"
    - "@tiptap/extension-placeholder ^3.16 (resolved 3.22.5)"
    - "@floating-ui/react ^0.27 (resolved 0.27.19)"
  patterns:
    - "CSS custom property tokens in :root for light-surface popup/sidebar/drawer interiors"
    - "usePanDrag gated on activeTool !== 'place-node' — pan works on all tools except place-node"
key_files:
  created: []
  modified:
    - apps/web/package.json
    - package-lock.json
    - apps/web/src/app/globals.css
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/floor-rail.tsx
decisions:
  - "Installed TipTap at resolved 3.22.5 (floor ^3.16 per RESEARCH.md) — React 19 peer-deps confirmed clean"
  - "Installed @floating-ui/react at resolved 0.27.19 (floor ^0.27 per RESEARCH.md)"
  - "usePanDrag widened from activeTool === 'pan' to activeTool !== 'place-node' (D-45)"
  - "place-node banner removed entirely (D-11) — crosshair cursor is sole mode signal"
  - "Sheets rename is UI-only — floor-rail.tsx h2 text changed, Floor type / floors table untouched (D-40)"
metrics:
  duration: "~8 minutes"
  completed: "2026-04-28T10:28:52Z"
  tasks_completed: 2
  tasks_total: 2
  files_modified: 5
---

# Phase 3 Plan 02: Foundations Install + Phase 2 Sweeps Summary

TipTap 3.22.5 and Floating UI 0.27.19 installed in apps/web; 9 light-surface CSS tokens added to :root; floor rail heading renamed "SHEETS"; place-node banner removed; usePanDrag gate widened to `activeTool !== "place-node"`; typecheck exits 0 throughout.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | Install TipTap + Floating UI dependencies | dfe3d2e | apps/web/package.json, package-lock.json |
| 2 | Phase 2 sweeps (tokens, rename, banner, pan-drag, typecheck) | 8759c8d | apps/web/src/app/globals.css, walkthrough-viewer.tsx, floor-rail.tsx |

## What Was Built

### Task 1: Dependency install
Six new packages added to `apps/web/package.json` under `dependencies`:
- `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-text-align`, `@tiptap/extension-placeholder` — all resolved to 3.22.5 (floor `^3.16`)
- `@floating-ui/react` — resolved to 0.27.19 (floor `^0.27`)

All packages hoist to root `node_modules` (monorepo hoisting). `npx tsc --noEmit` exits 0 after install. No application code imports them — that is Plans 05/07/08's work.

### Task 2: Phase 2 sweeps (five edits across three files)

**Edit 1 — `apps/web/src/app/globals.css`**: 9 light-surface tokens appended inside the `:root` block with a Phase 3 attribution comment. Tokens: `--surface-card`, `--surface-section`, `--text-on-surface`, `--text-on-surface-muted`, `--text-on-surface-quiet`, `--divider-on-surface`, `--divider-on-surface-quiet`, `--surface-hover`, `--surface-hover-strong`. No existing tokens touched.

**Edit 2 — `walkthrough-viewer.tsx` line 857**: `usePanDrag(viewportRef, activeTool === "pan", onPan)` → `usePanDrag(viewportRef, activeTool !== "place-node", onPan)`. Pan now attaches for every tool except `place-node`, enabling pin taps to reach the (future) overlay.

**Edit 3 — `walkthrough-viewer.tsx` ~line 905**: Removed the `{activeTool === "place-node" ? <div data-testid="place-node-banner"> ... </div> : null}` conditional block entirely. Replaced with a single comment line: `{/* Phase 3 D-11: place-node banner removed. Crosshair cursor is the only mode signal. */}`

**Edit 4 — ZoomControls typecheck**: `zoom-controls.tsx` already declares `onZoomPercentChange` as a prop and the call-site at line 1017 already uses that exact name — `npx tsc --noEmit` confirmed zero errors before and after this plan. No source change needed; D-46 was already resolved.

**Edit 5 — `floor-rail.tsx` line 89**: `Floors` → `Sheets` in the `<h2>` heading. CSS classes `uppercase tracking-[0.5px]` render it as `SHEETS` in the UI. `Floor` type, `floors` table references, and the `floor-rail.tsx` filename are all untouched.

## Verification Results

```
cd apps/web && npx tsc --noEmit     # Exit 0
grep -c "^\s*--surface-card:" src/app/globals.css    # 1
grep -F 'activeTool !== "place-node"' walkthrough-viewer.tsx    # found
! grep -F 'data-testid="place-node-banner"' walkthrough-viewer.tsx    # true (not found)
grep -F '        Sheets' floor-rail.tsx    # found
npx eslint walkthrough-viewer.tsx floor-rail.tsx globals.css    # Exit 0 (CSS warning is pre-existing)
```

## Deviations from Plan

None — plan executed exactly as written.

The typecheck fix (D-46) required no code change: `zoom-controls.tsx` already declares `onZoomPercentChange` and the call-site at walkthrough-viewer.tsx:1017 already uses that name. `npx tsc --noEmit` was clean before Plan 03-02 touched anything. This is consistent with the STATE.md blocker note ("doesn't block runtime") — the reported error at line 1004 was likely resolved in a prior Phase 2 fix-plan addendum.

## Known Stubs

None. This plan installs infrastructure only — no UI components, no data wiring, no placeholder values.

## Threat Flags

None. This plan adds dependency entries and CSS literals with no new network endpoints, auth paths, file access patterns, or schema changes at trust boundaries. Supply-chain risk for TipTap + Floating UI accepted per T-03-02-01 (threat register in PLAN.md).

## Self-Check: PASSED

- `apps/web/package.json` — exists, contains all 6 new deps
- `apps/web/src/app/globals.css` — exists, contains `--surface-card`
- `apps/web/src/components/viewer/floor-rail.tsx` — exists, contains `Sheets`
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — exists, contains `activeTool !== "place-node"`, no `place-node-banner`
- Commit `dfe3d2e` — found in git log
- Commit `8759c8d` — found in git log

---
phase: 02
plan: 11
subsystem: web/viewer + web/dev-tooling
tags: [viewer-ux, scroll-containment, layout, dev-logger, retention]
dependency_graph:
  requires: [02-10]
  provides:
    - "ViewerToolbar + ZoomControls now pinned to the canvas viewport corners; they no longer scroll with floor content."
    - "Logs/ retains exactly 20 newest per-press subfolders; older ones are recursively deleted on each Ctrl+Shift+L press. dev-server.log + pre-Plan-02-09 orphan files are preserved."
  affects: [walkthrough-viewer, viewer-toolbar, zoom-controls, save-logs route]
tech_stack:
  patterns:
    - "Two-layer scroll containment: outer wrapper is `relative ... overflow-hidden` (the positioned ancestor), inner wrapper is `absolute inset-0 overflow-auto` (the scroll surface). Chrome overlays sit in the outer wrapper as siblings of the inner; their `absolute` positioning resolves against the non-scrolling parent and stays pinned while the inner layer scrolls underneath."
    - "Best-effort retention: prune step wrapped in try/catch at two levels (per-folder rm + outer call) so any FS failure logs `console.warn` and lets the route still return `ok: true`."
key_files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/viewer-toolbar.tsx
    - apps/web/src/components/viewer/zoom-controls.tsx
    - apps/web/src/app/api/dev/save-logs/route.ts
decisions:
  - "Split the canvas region into a non-scroll outer + scroll inner instead of moving the chrome to position: fixed. Fixed would pin to the window, not the viewer-local viewport — wrong frame of reference once the tab strip / left rail / top bar resize. The two-layer pattern is local to the canvas and forward-compatible with Phase 3 pin overlays (which can also live in the outer wrapper)."
  - "Hide ZoomControls in the empty state (`floors.length === 0`) — there's nothing to zoom. Toolbar stays visible (harmless and keeps the layout consistent across states)."
  - "Bumped chrome z-index from z-10 to z-20 to sit above the place-node banner if their layouts ever overlap. The banner is sticky inside the scroll layer so they can't currently collide visually, but z-20 is the right forward-compat default."
  - "20 retention threshold for per-press log folders — covers a full debugging session without explosion. Lexicographic sort works because the folder names are ISO-8601 timestamps (`2026-04-27T16-38-55-394`)."
  - "Skipped the optional `_legacy/` cleanup pass for pre-Plan-02-09 top-level orphan files — the strict regex + .isDirectory() filter already excludes them from prune candidates, so they're harmless and the diff stays tight."
  - "No vitest test for the layout split — DOM scroll/positioning behavior depends on real layout engine math (offsetHeight, scrollIntoView, etc.) that jsdom only stubs. Visual + manual verification is the right gate here."
metrics:
  completed: 2026-04-27
---

# Phase 02 Plan 11: Pin Chrome + Log Retention Summary

Two scoped fixes after the user reported that the viewer toolbar and zoom controls were still scrolling with content despite the Plan 02-10 scroll-containment work, plus a retention policy for the per-press log folders that Plan 02-09 introduced.

## FIX 1 — Toolbar + ZoomControls pinned to the canvas viewport

### The bug

`apps/web/src/components/viewer/walkthrough-viewer.tsx` had a single canvas container marked `overflow-auto` (the previous `cursor-grab overflow-auto` div at line ~199). `ViewerToolbar` (`absolute left-4 top-4`) and `ZoomControls` (`absolute right-4 bottom-4`) were rendered inside that container.

Absolute-positioned children resolve against the nearest positioned ancestor. The scroll container was the nearest positioned ancestor — so the chrome's "absolute" coordinates were relative to the SCROLL surface, not the viewport. As the user scrolled, the chrome translated with the floor content and moved offscreen.

### The fix

Refactored the canvas region into a two-layer structure (`apps/web/src/components/viewer/walkthrough-viewer.tsx:201-313`):

- **Outer wrapper:** `relative flex-1 min-w-0 min-h-0 overflow-hidden` (line ~201). Non-scrolling, positioned ancestor for the chrome overlays.
- **Inner wrapper:** `absolute inset-0 cursor-grab overflow-auto` (lines 211-213). Fills the outer, owns scroll, holds the floor list + place-node banner.
- `<ViewerToolbar />` and `<ZoomControls />` rendered as siblings of the inner wrapper inside the outer wrapper (lines 301-313). Their existing `absolute` classes now resolve against the non-scrolling outer — they stay pinned.

Other adjustments:

- `canvasScrollRef` now points at the new inner scroll layer (line 212). `usePanDrag(canvasScrollRef, true)` (line 166) and the ctrl+wheel zoom listener (lines 138-155) attach to the inner ref, so both interactions still work.
- Place-node banner stays inside the inner scroll layer with `sticky top-0 z-20` (line 218) — it's content-level, not chrome.
- `<ZoomControls />` hidden in empty state via `isEmpty ? null : ...` (lines 302-313) — nothing to zoom.
- `viewer-toolbar.tsx:36` and `zoom-controls.tsx:27` z-index bumped from `z-10` to `z-20`.

Plan 05 REQUIRED_MARKERS confirmed present after the refactor: `data-testid="viewer-toolbar"` and `data-testid="zoom-controls"` both still resolve.

### No vitest

Skipped — DOM scroll + absolute-positioning behavior depends on real layout-engine offsets that jsdom only stubs. Visual + manual verification is the right gate.

## FIX 2 — Auto-prune log folders, keep 20 newest

### The bug

`apps/web/src/app/api/dev/save-logs/route.ts` writes a new `Logs/<timestamp>/` subfolder on every Ctrl+Shift+L press (Plan 02-09 FIX 3). No upper bound — the folder grows indefinitely.

### The fix

Added retention pruning to the route (`apps/web/src/app/api/dev/save-logs/route.ts`):

- New constants `PER_PRESS_DIR_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d{3})?$/` and `KEEP_NEWEST = 20` (lines 68-69).
- New `prunePerPressFolders(logsRoot)` helper (lines 71-94): `readdir({ withFileTypes: true })`, filter to directories matching the timestamp regex, sort lexicographic-descending (ISO-8601 strings sort correctly as wall-clock newest-first), slice off the first 20, recursively `rm` the rest with `{ recursive: true, force: true }`. Each `rm` is wrapped in try/catch — failures `console.warn` and continue.
- Called from the POST handler after writing the new folder (lines 168-176), wrapped in another try/catch so any throw inside prune is logged and swallowed; the route still returns `ok: true`.
- Response shape now includes `pruned: <count>` (line 182).

Safety guarantees:

- `dev-server.log` (a regular file at `Logs/dev-server.log`) is excluded by `.isDirectory()`.
- Pre-Plan-02-09 orphan top-level files like `2026-04-27T15-47-46-169-console.json` are excluded both by `.isDirectory()` and by the strict regex (the regex requires the name to be JUST the timestamp, no `-console.json` suffix).
- DevLogger toast text unchanged — `Logs saved → /Logs/<timestamp>/` (`apps/web/src/components/dev/dev-logger.tsx:321`).

## User verification

Reload the viewer in the running dev server. Scroll the floor content with the mousewheel — the toolbar (top-left) and zoom controls (bottom-right) should stay pinned to the canvas corners while the floors translate underneath. Pan-drag (left-mouse drag on empty canvas area) and Ctrl+wheel zoom should still work.

## Commits

- `cdb4a04` docs(02-11): pin chrome + log retention plan
- `fa17222` fix(02-11): pin viewer toolbar and zoom controls to canvas viewport
- `cab40d7` feat(02-11): auto-prune log folders beyond 20 newest

## Self-Check: PASSED

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — modified (two-layer canvas split)
- `apps/web/src/components/viewer/viewer-toolbar.tsx` — modified (z-10 → z-20)
- `apps/web/src/components/viewer/zoom-controls.tsx` — modified (z-10 → z-20)
- `apps/web/src/app/api/dev/save-logs/route.ts` — modified (prune helper + response shape)
- typecheck / lint / build / tests all green
- Plan 05 REQUIRED_MARKERS scan: 0 missing
- Commits cdb4a04, fa17222, cab40d7 all present in `git log`

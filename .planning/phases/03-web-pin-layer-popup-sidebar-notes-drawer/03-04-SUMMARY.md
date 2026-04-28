---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "04"
subsystem: web-viewer-pin-layer
tags: [pin-layer, reducer, pointer-events, portals, tdd, coords]
dependency_graph:
  requires:
    - "03-01 (schema: nodes.page_index/x_pct/y_pct, create_node_with_auto_name RPC)"
    - "03-02 (usePanDrag widened, banner removed, CSS tokens)"
    - "03-03 (createNodeAction, updateNodeAction Server Actions; NodeRecord with xPct/yPct)"
  provides:
    - "pin-layer/ module: 9 files covering pin math, state machine, drag, render, portal overlay"
    - "PinLayer mounted in walkthrough-viewer.tsx zoom layer — tap-to-place and drag functional"
    - "pinReducer: pure fn with all 13 action types for Plans 05-08 (no later plan extends the union)"
  affects:
    - plans: [03-05, 03-06, 03-07, 03-08]
      reason: "All subsequent Phase 3 plans dispatch into pinReducer or render into PinLayer's portal targets"
tech_stack:
  added:
    - "jsdom devDependency (root workspace) — required for @vitest-environment jsdom in pin-layer.test.ts"
  patterns:
    - "Pointer Events + setPointerCapture for pin drag (RESEARCH.md Pattern 3)"
    - "Percent-of-page pin render: left/top = xPct*100% / yPct*100% inside position:absolute overlay (RESEARCH.md Pattern 1 'cleaner alternative')"
    - "createPortal into [data-page-key] wrappers with rAF retry for async-mounted PDF pages"
    - "useReducer (pinReducer) single source of truth for all pin/popup/sidebar/drawer state"
    - "Inline style mutation during drag (no React re-render per frame); cleared on DRAG_ENDED so prop-driven style re-takes over"
    - "Object.defineProperty stub for document.elementFromPoint in jsdom (spyOn not available — property not defined on jsdom document)"
key_files:
  created:
    - apps/web/src/components/viewer/pin-layer/index.ts
    - apps/web/src/components/viewer/pin-layer/pin-layer-styles.ts
    - apps/web/src/components/viewer/pin-layer/pin-coords.ts
    - apps/web/src/components/viewer/pin-layer/pin-state.ts
    - apps/web/src/components/viewer/pin-layer/pin-drag.ts
    - apps/web/src/components/viewer/pin-layer/pin.tsx
    - apps/web/src/components/viewer/pin-layer/pin-overlay.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.test.ts
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
decisions:
  - "jsdom installed at root workspace level as devDependency (Rule 3 — missing dep blocked @vitest-environment jsdom); added to package.json"
  - "Test assertions for PIN_HALO_*_CLASS use regex /0.0.0.4px/ instead of literal spaces because Tailwind arbitrary values encode spaces as underscores in class strings"
  - "Object.defineProperty used to stub document.elementFromPoint in jsdom environment (vi.spyOn fails — property is not defined on jsdom document prototype)"
  - "Pin label positioned via separate pinScreenStyle call (same xPct/yPct as circle); mt-[14px] from PIN_LABEL_CLASS offsets it 14px below the pin centre"
  - "PinLayer uses createPortal + PortalToPageWrapper (rAF retry) rather than rendering overlays as direct children of zoomLayerRef — portals ensure each overlay is positioned relative to its page wrapper, not the zoom layer"
  - "viewer-toolbar.tsx requires no changes — onToolChange(tool.id) already wires all tools including place-node (verified grep)"
metrics:
  duration: "~7 minutes"
  completed: "2026-04-28T10:51:00Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 9
  files_modified: 1
status: DONE
---

# Phase 3 Plan 04: Pin Layer Module Summary

**One-liner:** Complete `pin-layer/` module (9 files) delivering tap-to-place, percent-of-page render, single-click select, double-click popup-dispatch, and Pointer Events drag with optimistic UI — reducer pre-declares all Plans 05–08 actions so no later plan extends the union.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | Pure-fn modules: pin-coords, pin-state, pin-drag, pin-layer-styles, index, stub pin-layer + tests | `94b34f2` | 9 files (6 new + 2 modified pkg) |
| 2 | UI components: pin.tsx, pin-overlay.tsx, full pin-layer.tsx; wire walkthrough-viewer | `b07b66f` | 4 files (3 new + 1 modified) |

## What Was Built

### Task 1: Pure-fn modules + TDD tests

**`pin-layer-styles.ts`** — 8 exported Tailwind class constants:
- `PIN_CIRCLE_CLASS`: 22px circle, 3px accent border, white fill, 0 2px 8px shadow, cursor-pointer
- `PIN_LABEL_CLASS`: 12px text, rgba(255,255,255,0.85) bg, 14px below pin
- `PIN_HALO_SELECTED_CLASS` / `PIN_HALO_POPUP_CLASS`: blue glow halos (0.35 / 0.45 alpha)
- `PIN_DRAG_CLASS`, `PIN_HOVER_CLASS`, `PIN_OVERLAY_CLASS`, `PIN_OVERLAY_PLACE_CURSOR_CLASS`

**`pin-coords.ts`** — pure coordinate utilities (no React, no DOM mutation):
- `parsePageKey(raw)`: parses `"${floorId}:${pageIndex}"` from data-page-key attributes
- `tapToCanonical(clientX, clientY)`: DOM hit-test → xPct/yPct via getBoundingClientRect + clamp01 (RESEARCH.md Pattern 1)
- `pinScreenStyle({ xPct, yPct })`: returns `{ left: "X%", top: "Y%" }` for percent-of-page render

**`pin-state.ts`** — `pinReducer` pure function with 13 action types:
- Plan 04 actions: PIN_SELECTED, PIN_DESELECTED, DRAG_STARTED, DRAG_ENDED, TOOL_CHANGED
- Plan 05 actions (pre-declared): POPUP_OPENED, POPUP_CLOSED, POPUPS_ALL_CLOSED, PIN_CREATED_OPEN_POPUP, FRESH_NODE_CONSUMED
- Plan 07 actions (pre-declared): SIDEBAR_OPENED, SIDEBAR_CLOSED, DRAWER_TOGGLED
- D-35 mutex enforced in reducer: SIDEBAR_OPENED closes drawer; DRAWER_TOGGLED closes sidebar
- `usePinReducer()` hook exported; `INITIAL_PIN_STATE` exported for tests

**`pin-drag.ts`** — `usePinDrag(pinRef, pinId, enabled, handlers)`:
- Pointer Events: `pointerdown` / `pointermove` / `pointerup` / `pointercancel`
- `setPointerCapture(e.pointerId)` after pointerdown — keeps move firing off-element during fast drag
- `e.stopPropagation()` in pointerdown — prevents `usePanDrag` (Phase 2 hook on viewport) from firing
- 3px squared-distance threshold before `onDragStart` fires (debounces click vs drag)

**`pin-layer.test.ts`** — 15 vitest tests, all passing:
- `@vitest-environment jsdom` pragma + `Object.defineProperty` stub for `document.elementFromPoint`
- parsePageKey: valid key, invalid format, null/undefined
- tapToCanonical: null on miss, canonical coords on hit
- pinScreenStyle: percent CSS values
- pinReducer: initial state, PIN_SELECTED, PIN_DESELECTED (openPopupIds unchanged), DRAG_STARTED/ENDED, TOOL_CHANGED
- pin-layer-styles: substring/regex assertions on all 4 main class constants

### Task 2: UI components + viewer wire-up

**`pin.tsx`** — `<Pin>` component:
- `data-pin-id={pinId}` + `data-no-pan` on the circle div
- `usePinDrag` wired: onDragStart dispatches DRAG_STARTED; onDragMove mutates `style.left/top` inline (no re-render per frame); onDragEnd clears inline styles + calls `updateNodeAction`
- onClick: stopPropagation + POPUP_CLOSED (if popup open) or PIN_SELECTED
- onDoubleClick: stopPropagation + POPUP_OPENED with `multi: e.shiftKey` (D-16)
- Halo class derived from `isPopupOpen` > `isSelected` priority

**`pin-overlay.tsx`** — `<PinOverlay>` per-page overlay:
- `onPointerUp` handler: button-0 check → drag-in-progress guard → pin-hit guard (D-07) → eraser early-return (D-13) → empty-canvas PIN_DESELECTED+POPUPS_ALL_CLOSED → place-mode createNodeAction via startTransition
- Renders `<Pin>` for each NodeRecord filtered to (floorId, pageIndex)
- `dragEnabled` = activeTool ∈ {select, pan, place-node} (D-08)

**`pin-layer.tsx`** — `<PinLayer>` top-level container:
- `usePinReducer()` owns all pin/popup/sidebar/drawer state
- `useEffect` syncs `activeTool` prop into reducer via TOOL_CHANGED
- `useMemo` enumerates (floorId, pageIndex) pairs from floors + pageCount
- `PortalToPageWrapper`: finds `[data-page-key]` wrapper via `querySelector` + `CSS.escape`; retries via rAF until found (handles async PDF page mount); `createPortal` renders `<PinOverlay>` into each wrapper

**`walkthrough-viewer.tsx`** — wired:
- Import `PinLayer` from `./pin-layer`
- `<PinLayer>` mounted after floors-rendering block inside the zoom layer div, receiving `walkthroughId`, `floors`, `nodes`, `pageCount={pdfPageCounts}`, `activeTool`

**`viewer-toolbar.tsx`** — verified no changes needed:
- `onToolChange(tool.id)` already wires all tools including `place-node` (Phase 2 Phase 03-02)

## Verification Results

```
cd apps/web && npx tsc --noEmit          # Exit 0
cd apps/web && npx vitest run src/components/viewer/pin-layer/pin-layer.test.ts
#   Tests  15 passed (15)
ls src/components/viewer/pin-layer/      # 9 files ✓
grep -F 'data-pin-id' pin.tsx            # found ✓
grep -F 'data-page-key' pin-layer.tsx    # found ✓
grep -F 'createPortal' pin-layer.tsx     # found ✓
grep -F 'PinLayer' walkthrough-viewer.tsx # found ✓
grep -F 'createNodeAction' pin-overlay.tsx # found ✓
grep -F 'updateNodeAction' pin.tsx       # found ✓
grep -F 'activeTool === "eraser"' pin-overlay.tsx # found ✓
git diff -- packages/shared/src/coords.ts use-pan-drag.ts pdf-renderer.tsx asset-canvas.tsx # empty ✓
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Missing Dependency] jsdom not installed**
- **Found during:** Task 1 RED phase — `@vitest-environment jsdom` pragma caused vitest to fail with `Cannot find package 'jsdom'`
- **Fix:** Installed `jsdom` as a devDependency at the root workspace `package.json` via `npm install --save-dev jsdom`
- **Files modified:** `package.json`, `package-lock.json`
- **Commit:** `94b34f2`

**2. [Rule 1 - Bug] vi.spyOn fails for document.elementFromPoint in jsdom**
- **Found during:** Task 1 GREEN phase — jsdom doesn't define `elementFromPoint` on `document`, so `vi.spyOn` throws "property is not defined on the object"
- **Fix:** Replaced `vi.spyOn(document, "elementFromPoint")` with `Object.defineProperty(document, "elementFromPoint", { value: mockFn, writable: true, configurable: true })`; afterEach restores the original value
- **Files modified:** `pin-layer.test.ts`
- **Commit:** `94b34f2`

**3. [Rule 1 - Bug] Test assertions for halo classes used literal spaces (Tailwind uses underscores)**
- **Found during:** Task 1 GREEN phase — `PIN_HALO_SELECTED_CLASS` contains `0_0_0_4px_rgba(...)` (Tailwind encodes spaces as underscores in arbitrary values); tests asserted `"0 0 0 4px rgba(...)"` with spaces
- **Fix:** Changed test assertions to use regex `/0.0.0.4px.rgba\(...\)/` which matches either spaces or underscores
- **Files modified:** `pin-layer.test.ts`
- **Commit:** `94b34f2`

## Known Stubs

None. All 9 files are fully implemented. `PinLayer` is wired and functional:
- Tap-to-place: `onPointerUp` in `PinOverlay` calls `createNodeAction`
- Pin render: `<Pin>` renders at `xPct/yPct` percent-of-page inside portalled overlay
- Drag: `usePinDrag` + `updateNodeAction` commit
- Selection: `PIN_SELECTED` / `PIN_DESELECTED` dispatched correctly
- Popup dispatch: reducer handles `POPUP_OPENED` / `POPUP_CLOSED` — popup component mounts in Plan 05

## Threat Flags

None. All new surface is covered by the plan's `<threat_model>` (T-03-04-01 through T-03-04-06). No additional unplanned endpoints, auth paths, or schema changes introduced.

## Self-Check: PASSED

- `apps/web/src/components/viewer/pin-layer/index.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-layer-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-coords.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-state.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-drag.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-layer.test.ts` — FOUND
- Commit `94b34f2` — FOUND in git log
- Commit `b07b66f` — FOUND in git log
- `npx tsc --noEmit` — exits 0
- `npx vitest run src/components/viewer/pin-layer/pin-layer.test.ts` — 15 passed
- `coords.ts` / `use-pan-drag.ts` / `pdf-renderer.tsx` / `asset-canvas.tsx` — git diff empty (untouched)

---
phase: 02
plan: 10
id: 02-10
type: fix-addendum
autonomous: true
depends_on: [02-09]
requirements: []
---

# Phase 02 Plan 10: Viewer Interactions (scroll containment + ctrl+wheel zoom + click-drag pan)

Fifth fix-plan addendum to Phase 02. User report after dropping a PDF and trying to navigate it:

> "when I scroll the whole page is scrolling as opposed to just the pdf or image. I need to be able to zoom, pan, and scroll on just the pdf or image and the side and top bar stay still."

The data path is now working (Plan 02-09 closed it out — the floor renders). This plan is purely UX layout + interactions: contain the scroll to the canvas, add ctrl/cmd+wheel zoom, add click-drag pan.

## Objective

1. Bound the viewport height chain so only the canvas scrolls (top bar + tab strip + floor rail stay fixed).
2. Ctrl/Cmd + wheel on the canvas zooms in 0.1 steps, clamped to [0.25, 4].
3. Mouse-down + drag on the canvas pans the scroll position (Drawboard / Adobe-style grab).

## Context

@apps/web/src/app/layout.tsx
@apps/web/src/app/globals.css
@apps/web/src/app/page.tsx
@apps/web/src/components/upload/home-tab-content.tsx
@apps/web/src/components/tab-shell/tab-shell.tsx
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/floor-rail.tsx
@apps/web/src/components/viewer/zoom-controls.tsx

## Tasks

### Task 1 — FIX 1: bound viewport height so only the canvas scrolls (`type=auto`)

**Behavior:** Top bar (viewer-top-bar) + tab strip (tab-shell) + floor rail (floor-rail) stay fixed; only the canvas scroll region scrolls vertically AND horizontally (when zoomed past viewport width).

**Implementation:**

- `apps/web/src/app/globals.css`: add `html, body { height: 100%; }` and `body { overflow: hidden; }` after the `:root` block.
- `apps/web/src/app/layout.tsx`: change body class from `min-h-screen` to `h-full overflow-hidden` (keeps colors).
- `apps/web/src/components/tab-shell/tab-shell.tsx`: change root `flex min-h-screen flex-col` → `flex h-screen flex-col min-h-0`. Tab strip is implicitly `shrink-0` (pure layout). Content slot already has `flex-1 min-h-0`.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx`: root changes from `flex h-full flex-1 flex-col` → `flex h-full min-h-0 flex-col`. The row containing FloorRail + canvas already has `flex flex-1 min-h-0 overflow-hidden`. Canvas div changes from `relative flex-1 min-w-0 overflow-y-auto` → `relative flex-1 min-w-0 min-h-0 overflow-auto` (note: `overflow-auto` not `overflow-y-auto` — horizontal scroll matters when zoomed).
- `apps/web/src/app/page.tsx` (signed-out branch) + `apps/web/src/components/upload/home-tab-content.tsx`: replace outer `min-h-screen` with `h-full overflow-y-auto` so Home keeps scrolling its own content under the new fixed body.

**Verification:**
- `npm run -w @walkthrough/web typecheck` clean.
- Read each file post-edit; confirm class chain unbroken: html h-full → body h-full overflow-hidden → tab-shell h-screen → content slot flex-1 min-h-0 → viewer h-full min-h-0 → row flex-1 min-h-0 → canvas overflow-auto min-h-0.
- Empty-state branch in WalkthroughViewer still centers its card.

**Done when:** typecheck green; chain bounded; horizontal scrollbar appears when canvas content is wider than viewport.

**Commit:** `fix(02-10): bound viewport height so only the canvas scrolls`

### Task 2 — FIX 2: ctrl+wheel zoom on the canvas (`type=auto`)

**Behavior:** With pointer over the canvas, holding Ctrl (or Cmd on Mac) + scrolling the wheel zooms in/out by 0.1 per tick, clamped to [0.25, 4]. Sets `zoomMode` to `"custom"`. Plain wheel scrolls normally (no preventDefault).

**Implementation:** in `walkthrough-viewer.tsx` add a `canvasScrollRef` (`useRef<HTMLDivElement>(null)`) bound to the canvas div. `useEffect` registers `wheel` listener with `{ passive: false }` so `preventDefault()` works. Handler:
- if `!(e.ctrlKey || e.metaKey)` → return (let normal scroll happen).
- else `e.preventDefault()`, then `setScale((s) => clamp(s + (e.deltaY < 0 ? 0.1 : -0.1), 0.25, 4))` and `setZoomMode("custom")`.
- Round to 2 decimals to match existing buttons (`+(value).toFixed(2)`).

**Verification:** typecheck green; wheel handler attached inside `useEffect` (not module top-level — SSR safety per AGENTS.md).

**Done when:** typecheck + lint pass; ref attached to canvas div; effect cleans up listener on unmount.

**Commit:** `feat(02-10): ctrl+wheel zoom on the canvas`

### Task 3 — FIX 3: click-and-drag pan on the canvas (`type=auto`)

**Behavior:** When the canvas content overflows the viewport, mouse-down + drag inside the canvas (NOT on a button/input/anchor) pans the scroll position. Cursor switches `cursor-grab` → `cursor-grabbing` while dragging. Clicks on interactive children fall through normally.

**Implementation:**

- New file `apps/web/src/components/viewer/use-pan-drag.ts` exporting `usePanDrag(ref: RefObject<HTMLElement | null>, enabled?: boolean)`. Inside `useEffect`:
  - On `mousedown` (left button only, target NOT matching `closest("button, input, a, textarea, select, [data-no-pan]")`): stash `{ startX, startY, startScrollLeft, startScrollTop }`, attach `mousemove` + `mouseup` to `window`, set body cursor to `grabbing` via inline style.
  - On `mousemove`: `el.scrollLeft = startScrollLeft - (e.clientX - startX); el.scrollTop = startScrollTop - (e.clientY - startY)`.
  - On `mouseup`: detach listeners, restore body cursor.
  - Do NOT call `preventDefault` on the mousedown — React click handlers must still fire if no actual drag occurred.
  - Cleanup on unmount detaches all listeners.
- In `walkthrough-viewer.tsx`: import + apply `usePanDrag(canvasScrollRef, true)`. Add `cursor-grab` class to the canvas div.

**Verification:** typecheck + lint green. Interactive children (banner, share button, zoom controls) still receive their clicks because the `closest()` check exits early.

**Done when:** typecheck + lint pass; hook is the only `mousedown` listener on the canvas; clean unmount.

**Commit:** `feat(02-10): click-and-drag pan on the canvas`

### Task 4 — full verification sweep (`type=auto`)

- `npm run -w @walkthrough/web typecheck`
- `npm run -w @walkthrough/web lint`
- `npm run -w @walkthrough/web build`
- `npm run -w @walkthrough/web test --silent` (if a test script exists; skip if absent)
- Re-grep Plan 05 REQUIRED_MARKERS — every `data-testid` from the master list still appears in `apps/web/src/**/*.tsx`.

**Done when:** all four checks green and marker grep returns zero misses.

**Commit:** none (verification only — write summary in Task 5).

### Task 5 — write SUMMARY (`type=auto`)

`.planning/phases/02-web-viewer-shell-format-support/02-10-SUMMARY.md`. Include file:line citations for every change, the Plan 03 awareness note (the canvas div is the future pin-overlay host; `usePanDrag` skip-on-interactive-target plus an `activeTool === "place-node"` gate keeps it composable), and a one-line user instruction for the next manual test ("Reload the walkthrough page; scroll inside the canvas; ctrl+wheel zooms; click-drag pans.").

**Commit:** `docs(02-10): plan summary`

## Success Criteria

- Body no longer scrolls; only the canvas region scrolls.
- Tab strip + viewer top bar + floor rail stay visually fixed during canvas scroll.
- Ctrl/Cmd + wheel zooms; clamped [0.25, 4]; sets `zoomMode="custom"`.
- Click-drag pans when content overflows; `cursor-grab` default, `cursor-grabbing` while dragging.
- Clicks on interactive elements (banner, zoom buttons, share button) still work.
- typecheck + lint + build all green.
- All Plan 05 REQUIRED_MARKERS still present.

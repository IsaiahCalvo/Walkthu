---
phase: 02
plan: 19
subsystem: viewer-zoom
tags: [zoom, transform, gpu-compositor, drawboard]
requires: [02-18]
provides: [transform-only-interactive-zoom, two-scale-zoom-architecture]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/pdf-renderer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-19-transform-only-zoom.md
    - .planning/phases/02-web-viewer-shell-format-support/02-19-SUMMARY.md
decisions:
  - Two-scale architecture (committedScale drives layout; displayScale drives transform)
  - 200 ms idle debounce to commit transform back into layout
  - Buttons (+, −, fit) use flushSync immediate-commit path; only wheel uses transform stage
  - Drop pendingAnchorRef + useLayoutEffect anchor restore from Plan 02-13/16/17
  - Drop useDeferredValue(scale) — re-rasterize back-pressure now handled by settle event
metrics:
  completed: 2026-04-27
  duration: ~25 min
---

# Phase 02 Plan 19: Drawboard-grade smooth zoom — transform-only during interaction Summary

Replaced per-frame layout reflow with a single GPU-composited transform on
a "zoom layer," matching how Drawboard PDF / Adobe Acrobat / Figma / Miro
keep interactive zoom buttery on every machine.

## Why Plan 02-18's rAF coalesce wasn't enough

Plan 02-18 capped wheel-driven re-renders at the display refresh rate (60-
120 Hz) with `requestAnimationFrame` and exponential delta stepping. But
each rAF callback STILL did synchronous layout work inside React commit:

1. `setScale(newScale)` → React commit.
2. Every `BaseScalePage` re-rendered with new `userScale` so each
   pageWrapper's inline `style={{ width: naturalW * userScale, height:
   naturalH * userScale }}` (`pdf-renderer.tsx:208-212` pre-19) became a
   new value.
3. The browser invalidated layout for every pageWrapper, recomputed the
   floor column's height, recomputed the scroll container's content size,
   and re-flowed scrollbar geometry.
4. The Plan 02-13/16/17 `useLayoutEffect([scale])` read
   `pageEl.getBoundingClientRect()` (force-flushed pending layout) and
   wrote `el.scrollLeft / scrollTop` (another invalidation).
5. Composite the frame.

Steps 2-4 are CPU layout work that **cannot be GPU-accelerated**. On a
fast desktop the browser caps out around 60 layout passes per second; on
slower machines, far less. That is the cap Plan 02-18 hit, and what the
user perceived as "still choppy" after Plan 02-18 shipped.

## Architecture

### Two scales (`walkthrough-viewer.tsx:90-93`)

```ts
const [committedScale, setCommittedScale] = useState(1);
const [displayScale, setDisplayScale] = useState(1);
const [translate, setTranslate] = useState({ x: 0, y: 0 });
```

- **`committedScale`** drives layout dimensions. Each pageWrapper's
  `width = naturalW * committedScale` (`pdf-renderer.tsx:174-175`).
  Updates ONCE per "zoom session," 200 ms after the last wheel event.
- **`displayScale`** is the live user-visible scale. Updates per rAF on
  wheel. The visible difference vs. `committedScale` is applied as ONE
  CSS transform on the zoom layer.

Refs `committedScaleRef` / `translateRef` (`walkthrough-viewer.tsx:97-98`)
mirror the latest values so the rAF wheel callback reads fresh values
without stale-closure drift. `lastAnchorRef` (`walkthrough-viewer.tsx:102`)
caches the latest cursor position for the settle effect to re-use.

### Zoom layer (`walkthrough-viewer.tsx:373-393`)

```tsx
<div
  ref={zoomLayerRef}
  style={{
    transform: `translate(${translate.x}px, ${translate.y}px) scale(${displayScale / committedScale})`,
    transformOrigin: "0 0",
    willChange: "transform",
  }}
>
  <div className="min-w-max mx-auto py-6">
    <div className="flex flex-col items-center gap-6">
      {floors.map(...)}
    </div>
  </div>
</div>
```

The Plan 02-17 `min-w-max mx-auto py-6` sizing wrapper lives **inside**
the zoom layer so it scales with the transform. `willChange: transform`
hints the browser to keep the layer on its own GPU compositor layer —
interactive zoom becomes a compositor-only operation: no layout, no paint,
no scroll write.

### Cursor anchor math via transform translate (`walkthrough-viewer.tsx:241-263`)

The wheel rAF callback computes a new `(tx, ty)` that anchors the cursor
through the scale change. The math is purely in scroll-container content
coords because the zoom layer is the only direct child:

```ts
const ax = cx - scrollRect.left + scrollEl.scrollLeft;
const ay = cy - scrollRect.top + scrollEl.scrollTop;
const docX = (ax - oldTranslate.x) / s0;   // s0 = oldDisplay / committed
const docY = (ay - oldTranslate.y) / s0;
const tx1 = ax - docX * s1;                 // s1 = newDisplay / committed
const ty1 = ay - docY * s1;
```

No layout, no scroll write — only `transform` style mutates per frame.

### Settle / commit effect (`walkthrough-viewer.tsx:288-326`)

`useEffect` with 200 ms `setTimeout` debounce, depending on
`displayScale, committedScale, translate.x, translate.y`. Each new wheel
update resets the timer. When it finally fires:

1. Read the last cursor anchor.
2. Compute the doc-coord under that anchor in pre-transform coords.
3. `flushSync` the commit: `committedScale := displayScale`, `translate :=
   {0, 0}`. The pageWrappers reflow ONCE.
4. Write `el.scrollLeft / scrollTop` so the visual frame is unchanged
   across the commit.

This is the SOLE layout reflow per zoom session — vs. one per frame in
Plan 02-18.

### Buttons (`walkthrough-viewer.tsx:184-225`)

`applyZoom` is the +/-/fit path. Buttons aren't a perf bottleneck (one
click = one zoom), so they take the immediate-commit path: `flushSync`
sets `committedScale` and `displayScale` to the new value, resets
translate, then writes scroll to keep the viewport center anchored.

### Removed (was Plan 02-13 / 16 / 17 / 18 scaffolding)

- `useDeferredValue(scale)` — replaced by `committedScale`. The
  re-rasterize back-pressure intent is now structural: the renderer chain
  only sees `committedScale`, which only changes on settle.
- `pendingAnchorRef` (Plan 02-12 / 13 / 16) — the wheel handler now
  synchronously updates the transform state, so no anchor needs to
  survive across React commits.
- `useLayoutEffect([scale])` scroll-restore (Plan 02-13 / 16 / 17) —
  scroll restore now lives only in the settle effect (and the
  applyZoom button path), each running ONCE per session.

## Files modified

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:90-102` two-scale state + refs.
- `:184-225` `applyZoom` — button immediate-commit path with viewport-
  center anchor.
- `:241-285` wheel rAF `applyPending` — transform-only update with
  cursor-anchor math.
- `:288-326` settle effect — 200 ms debounce, `flushSync` commit, scroll
  restore.
- `:373-393` zoom-layer JSX wrapping the floors column.
- `:407-410` `ZoomControls scale={displayScale}` so the percentage
  readout stays current during interactive zoom (it is the user-visible
  scale).

### `apps/web/src/components/viewer/pdf-renderer.tsx`

- `:14-26` JSDoc on `scale` prop documenting the new "committed scale,
  NOT live display scale" semantic.
- `:30-32` Updated `floorId` comment to acknowledge Plan 02-19 still
  uses `data-page-key` for future page-aware features.
- `:225-231` `willChange: "transform"` on the inner BASE_SCALE ratio
  wrapper. With the parent zoom layer already on a compositor layer, this
  lets the inner ratio transform compose without forcing a paint on each
  settle commit.

### `apps/web/src/components/viewer/use-pan-drag.ts`

No code changes. Verified compatible: pan-drag attaches to
`canvasScrollRef.current`, the new zoom layer is a CHILD of that ref,
so `el.scrollLeft / scrollTop` writes still pan content correctly.
Transform translate (zoom anchor) is orthogonal to scroll geometry.

### `apps/web/src/components/viewer/asset-canvas.tsx`

No code changes. The `scale` prop now receives `committedScale` from the
parent — same prop API.

## Mental walkthrough

- **Spin wheel fast.** Wheel events fire at 60-120 Hz. rAF coalesces them
  into one `applyPending` per frame. `applyPending` updates
  `displayScale` + `translate`. The zoom layer's `transform` style
  changes; the GPU compositor draws the new frame. **No layout reflow.
  No scroll write.**
- **Stop spinning.** 200 ms after the last wheel event the settle effect
  fires. `flushSync` bumps `committedScale := displayScale`, resets
  `translate`. The pageWrappers reflow ONCE (one layout pass). Scroll
  adjusts so the cursor anchor is at the same viewport coords as before
  the commit — user sees no jump.
- **Click +/-/fit.** `applyZoom` immediate-commits via `flushSync`,
  resets translate, writes scroll. Equivalent to "settle on each click."

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (image-renderer / heic-renderer, pre-existing); 0 errors |
| build | PASS — `next build` 2.5s, all routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) compile |
| shared tests | PASS — 7/7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — all 24 testid markers still present (grep across `apps/web/src` finds 22 files / 27 occurrences; deferred-items.md still tracks the 10 Phase-3-owned markers) |
| pan-drag | PASS — read `use-pan-drag.ts:38-78`; ref still points at `canvasScrollRef`; zoom layer is a child of that ref; transform translate does not interact with scroll mutation |

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-19-transform-only-zoom.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓
- `apps/web/src/components/viewer/pdf-renderer.tsx` ✓

Commits exist (`git log --oneline`):
- `6b8fb2f docs(02-19): transform-only zoom plan` ✓
- `15922ba feat(02-19): two-scale zoom layer for layout-free interactive zoom` ✓

## One-line user instruction

Hold ctrl and spin the mouse wheel hard over the floor plan — the zoom
should feel as smooth as Drawboard PDF; the percentage readout updates
live, and the page settles into a final crisp render ~200 ms after you
stop spinning.

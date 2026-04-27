---
id: 02-13
phase: 02
plan: 13
title: Zoom anchor + post-zoom flicker (Plan 02-12 rollback)
type: fix
autonomous: true
depends_on: [02-12]
requirements: []
---

# Plan 02-13 — Zoom anchor + post-zoom flicker

## Objective

Plan 02-12 added a CSS-transform zoom layer (dual-scale + transform-ratio
wrapper + width compensation) on top of react-pdf to make ctrl+wheel feel
GPU-smooth, plus cursor-anchor math, plus shimmer skeletons. The user reports
all three core deliverables are still broken or partial after Plan 02-12:

- **BUG A** — ctrl+wheel zoom doesn't anchor under the cursor; content drifts
  off-cursor as the gesture proceeds.
- **BUG B** — `+` / `−` and fit buttons zoom toward the upper-left corner
  instead of viewport center.
- **BUG C** — visible blank-flash flicker when react-pdf re-rasterizes at the
  committed scale (after the 250ms debounce).

User quote:

> "Cursor-centric zoom doesn't work. After zoom I still see that flicker. The
> plus and minus buttons should just zoom, keeping whatever is in the center
> of your viewport in the center. Currently when you zoom, everything zooms
> into the left, and it has a left-centric zoom."

This plan **rolls back Plan 02-12's transform-wrapper architecture** and
replaces it with a single-scale model where the user's `scale` flows directly
to react-pdf and the image renderers — same as pre-Plan-02-12. The cursor /
center anchor math then operates on the actual unwrapped layout, where the
doc width really is `naturalWidth * scale` and the four-line scroll-restore
formula works without ratio fudge.

The shimmer skeletons from Plan 02-12 FIX 3 stay — those are still useful and
unrelated to the wrapper.

Out of scope: toolbar tool wiring (Phase 3), the perf gate (Phase 6), wider
zoom range than [0.25, 4].

## Context

@.planning/phases/02-web-viewer-shell-format-support/02-12-SUMMARY.md
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/asset-canvas.tsx
@apps/web/src/components/viewer/pdf-renderer.tsx

## Diagnosis

### Why cursor + center anchor are wrong

The transform wrapper in `asset-canvas.tsx` uses
`transform-origin: top left` plus a `width: ratio*100%` compensation, sitting
inside a column-flex layout that may stack multiple floors. With
`displayScale > committedScale`, the wrapper visually grows from the top-left
of each floor's box; the parent scroll container's `scrollWidth/scrollHeight`
grows accordingly, but only after a layout pass.

`applyZoom` in `walkthrough-viewer.tsx` computes `docX = (scrollLeft + cx) / oldScale`
using `scale` (= `displayScale`) as `oldScale`. Then on the new render it tries
to write `scrollLeft = docX * newScale - cx`, again using `scale` (= the new
`displayScale`). But the scroll container's actual content width during the
debounce window is `committedNaturalWidth * (displayScale / committedScale)`
because the wrapper is a transform-ratio layer on top of a `committedScale`
rasterization. Different "scales" are getting conflated; the math doesn't
match the rendered geometry. Net visible effect: the user sees zoom that
looks top-left-anchored, with cursor drifting away from its starting doc point.

### Why post-debounce flicker persists

When the debounce fires, `committedScale` jumps to match `scale`. Three things
happen:

1. The wrapper's `displayScale / committedScale` ratio resets from `>1` to
   exactly `1`, so the wrapper drops its `transform: scale(...)` style.
2. `<PdfRenderer scale={committedScale} />` re-rasterizes every visible page
   at the new scale.
3. While step 2 is in flight, react-pdf's per-`<Page>` `loading` prop renders
   the Plan 02-12 shimmer.

Sequence the user perceives: crisp-old (transformed) → shimmer (rasterizing) →
crisp-new. The shimmer IS the flicker. The wrapper traded one flicker (the
old scale-prop-change rasterize blank) for another (the debounce-fire shimmer
flash).

### Why the simpler model wins

react-pdf re-rasterizes per-page on `scale` prop change in tens of ms in
practice. The browser composites scroll-position changes per frame. If we
commit `scale` and the new `scrollLeft/scrollTop` in the same React render,
the user sees one frame at the new state — no double-paint, no transform
layer, no ratio math. For ctrl+wheel: a short debounce (~80–120ms) on the
scale state keeps wheel ticks from thrashing react-pdf without the hard-stop
feel of 02-12's 250ms.

The simpler model is also strictly easier to reason about: one scale, one
layout, one anchor formula.

## Fix strategy

### FIX 1 — Drop the transform wrapper; single-scale model

`apps/web/src/components/viewer/asset-canvas.tsx`:

- Remove the `displayScale` prop.
- Remove the `ratio` math, `wrapperStyle`, and the `data-testid="zoom-transform-layer"`
  div. Replace with a plain pass-through:

  ```tsx
  <div data-testid="asset-canvas" data-floor-id={floorId} data-format={format} ...>
    {format === "pdf" ? <PdfRenderer scale={scale} ... /> : <ImageRenderer ... />}
  </div>
  ```

`apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Remove the `committedScale` state and the 250ms debounce `useEffect`.
- Pass `scale` directly to `<AssetCanvas scale={scale} ... />` (no
  `displayScale`).

`zoom-transform-layer` is removed. It's not in Plan 05's REQUIRED_MARKERS
list, so the marker scan stays green.

### FIX 2 — Anchor math against the actual scrolled doc

In `walkthrough-viewer.tsx`, refactor `applyZoom` to capture both the doc
coords and the target scale. The scroll restore runs in `useLayoutEffect`
watching `scale`, gated by `pendingAnchorRef.current.targetScale === scale`
so we don't accidentally double-restore on unrelated re-renders:

```ts
function applyZoom(computeNext, anchor) {
  const el = canvasScrollRef.current;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const { cx, cy } = anchor === "viewport-center"
    ? { cx: rect.width / 2, cy: rect.height / 2 }
    : anchor;
  setScale((oldScale) => {
    const newScale = clamp(computeNext(oldScale), MIN_SCALE, MAX_SCALE);
    if (newScale === oldScale) return oldScale;
    const docX = (el.scrollLeft + cx) / oldScale;
    const docY = (el.scrollTop + cy) / oldScale;
    pendingAnchorRef.current = { docX, docY, cx, cy, targetScale: newScale };
    return newScale;
  });
}
```

Scroll restore (`useLayoutEffect` watching `scale`):

```ts
useLayoutEffect(() => {
  const anchor = pendingAnchorRef.current;
  if (!anchor || anchor.targetScale !== scale) return;
  const el = canvasScrollRef.current;
  if (!el) return;
  el.scrollLeft = anchor.docX * scale - anchor.cx;
  el.scrollTop  = anchor.docY * scale - anchor.cy;
  pendingAnchorRef.current = null;
}, [scale]);
```

Without the transform-wrapper layer, the doc width really is
`naturalWidth * scale` — no ratio fudge needed. `useLayoutEffect` runs after
React commits and after layout, before paint. Since `<Page scale={...} />`
sizes the page synchronously (the rasterized bitmap may arrive later, but
react-pdf reserves the new layout box immediately because we render through
its `<Page>` which sets its outer div's width/height from
`page.getViewport({ scale })`), the new scrollWidth is in place when
`useLayoutEffect` runs. The scroll-restore writes land at the values we
computed.

This component is `"use client"`, so React's `useLayoutEffect` SSR warning
doesn't apply at runtime. AGENTS.md flags React 19's stricter handling — we
keep the file `"use client"` (already is) so the layout effect is a runtime-
only concern.

Wheel handler keeps its current shape (multiplicative `0.9` / `1.1`, anchor
at cursor offset relative to `canvasScrollRef.current.getBoundingClientRect()`).

Buttons keep their current shape (anchor at `"viewport-center"`, the helper
computes `cx = rect.width/2, cy = rect.height/2`).

### FIX 3 — Verify shimmer behavior on debounce

After the rollback, the per-`<Page loading>` shimmer fires whenever react-pdf
re-rasterizes a page that's currently being measured for layout. With no
transform wrapper, scale changes flow directly to `<Page scale={...} />`, so
the shimmer pattern is the same as before Plan 02-12 — but the *frequency*
is the question.

Without the 250ms debounce, every wheel notch could trigger react-pdf
re-rasterize. We add a much shorter debounce (~100ms) on the scale committed
to `<AssetCanvas>` for ctrl+wheel cases. Approach: keep `scale` for UI badge
+ anchor math, derive a `renderScale` via `useDeferredValue(scale)` (React
19 native; no setTimeout dance) that flows to `<AssetCanvas>`. On a single
button click, `useDeferredValue` returns the new value on the next paint;
during a wheel burst it coalesces back-pressure naturally. This keeps the
react-pdf re-rasterize frequency low without re-introducing a stale wrapper
layer.

If `useDeferredValue` produces user-visible lag on button zoom (defer cycles
on synthetic events), fall back to passing `scale` directly and accept per-
notch react-pdf rasterize on wheel — react-pdf's per-page rasterize is fast
enough in practice that the shimmer is brief.

The shimmer itself stays untouched (Plan 02-12 FIX 3 components are fine).

## Tasks

### Task 1 — FIX 1 + FIX 2 + FIX 3: rollback wrapper, correct anchor math

**Type:** auto

Implement all three fixes in a single commit. They're tightly coupled: the
anchor math is only correct against the unwrapped layout, and the
`useDeferredValue` decision depends on the wrapper being gone.

Specifically:

1. Edit `asset-canvas.tsx`: remove `displayScale` prop, remove `ratio` /
   `wrapperStyle` / `zoom-transform-layer` div. Replace inner content with
   the renderer dispatch directly.
2. Edit `walkthrough-viewer.tsx`:
   - Remove `committedScale` state.
   - Remove the 250ms debounce `useEffect`.
   - Add `targetScale` to `pendingAnchorRef` shape.
   - Switch the scroll-restore from `useEffect` + `requestAnimationFrame`
     back to `useLayoutEffect`, gated on `pendingAnchorRef.current.targetScale === scale`.
   - Add `const renderScale = useDeferredValue(scale);` and pass
     `<AssetCanvas scale={renderScale} ... />`.
   - Keep dev-only debug logs in `applyZoom` and the layout-effect restore.
   - Keep multiplicative wheel step (already in 02-12).
   - Keep all four button handlers funneling through `applyZoom` with
     `"viewport-center"`.

**Verification:**

- typecheck + lint + build + test all green.
- Plan 05 marker scan (24 testids) all present in `apps/web/src/**/*.tsx`.
- Manual reasoning walk-through of ctrl+wheel + button zoom on the new
  unwrapped layout — cursor anchor stays under cursor, button zoom holds
  viewport center.
- Pan-drag still works (unchanged hook; same ref).

**Commit:** `fix(02-13): drop transform-wrapper, single-scale model + correct anchor math`

### Task 2 — Wrap-up + summary

**Type:** auto

Run typecheck + lint + build + test. Confirm all 24 Plan 05 REQUIRED_MARKERS
are present.

Write `.planning/phases/02-web-viewer-shell-format-support/02-13-SUMMARY.md`.
Document:

- The Plan 02-12 architecture rollback (transform-wrapper removed) and the
  trade-off: 02-12 traded one flicker (rasterize-blank) for another
  (debounce-shimmer) and the simpler model wins.
- The cursor / center anchor math (the four-line formula) now operates on
  unwrapped layout — `naturalWidth * scale`, no ratio fudge.
- `useDeferredValue(scale)` chosen over setTimeout debounce + the rationale.
- `useLayoutEffect` retained over `requestAnimationFrame` because, without
  the wrapper, the new layout box is in place at layout-effect time.
- File:line citations.
- One-line user instruction for the next manual test.

**Commit:** `docs(02-13): plan summary`

## Success criteria

- `committedScale` state, the 250ms debounce, the transform-wrapper, and
  the `displayScale` prop are all removed.
- `<AssetCanvas>` is a plain pass-through; `<PdfRenderer scale={...}>` and
  `<ImageRenderer>` receive the user's live (deferred) scale directly.
- `applyZoom` captures `targetScale` on the anchor ref; `useLayoutEffect`
  restores scroll on matching scale.
- Ctrl+wheel anchor math demonstrably correct on reasoning walk-through.
- `+` / `−` / fit-page / fit-width buttons all funnel through `applyZoom`
  with `"viewport-center"`.
- Shimmer skeletons (Plan 02-12 FIX 3) still render via per-`<Page loading>`
  fallback during react-pdf rasterize.
- typecheck + lint + build + test green.
- Plan 05 REQUIRED_MARKERS scan passes (24/24).

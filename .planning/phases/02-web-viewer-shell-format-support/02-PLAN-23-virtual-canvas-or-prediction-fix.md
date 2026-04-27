---
id: 02-23
phase: 02
plan: 23
title: Virtual canvas — single transform for pan + zoom, no native scroll
type: refactor
autonomous: true
depends_on: [02-22]
requirements: []
---

# Plan 02-23 — Two-stage prediction-fix-or-virtual-canvas

## Objective

Plan 02-22 added a viewport-center anchor fallback and switched the
`maxScrollLeftPost` prediction from the zoom layer's scrollWidth to the
scroll container's scrollWidth, but the user reports the settle jump
is STILL visible:

> "there is still a jump on the settle of both zoom in and out. If you
> are still not able to figure this out then you should be improving
> your logs and maybe doing research to see if you are doing something
> wrong or if this is a limitation with our rendering engine."

Plan 02-22 telemetry confirms the prediction is still wildly off. One
captured `[zoom:settle:end]` payload:

```
predicted maxScrollLeftPost: 1267
actual scrollLeftNew:        0
clipDx:                      435.76
```

At this `committedScale`, the page wrapper was NARROWER than the
viewport — there was NO horizontal scroll possible post-commit. The
formula said 1267 px of scroll capacity. The cursor-anchor `tx` was
allowed to grow into nonsense, the settle clamped to 0, and the user
saw the jump.

## Why all our prediction attempts have failed

Plans 02-21 / 02-22 tried to predict
`scrollContainer.scrollWidth-post-commit` from
`scrollContainer.scrollWidth-pre-commit * (newDisplay / committedScale)`.
That ratio is wrong because:

1. The sizing wrapper (`min-w-max mx-auto py-6`, Plan 02-17) — `min-w-max`
   keeps the wrapper at LEAST as wide as its content but `mx-auto`
   centers when narrower than the parent. Layout interaction with
   parent width is non-linear in the page's scaled width.
2. `py-6` padding and `gap-6` inter-page gaps are CSS pixel constants —
   they DO NOT scale with `committedScale`.
3. The `flex flex-col items-center` chain centers each pageWrapper
   inside the column. When a single page is narrower than the viewport,
   the column is exactly viewport-wide and `scrollWidth ===
   clientWidth` (zero scroll). Once any page exceeds viewport, the
   column flips to the page's width. This is a STEP function, not a
   linear scale.
4. The minimum-width-equal-viewport floor (the scroll container's own
   `clientWidth` is a hard lower bound on `scrollWidth`).

Multiplying everything uniformly by a ratio leaks all four
non-linearities into the prediction. The user has shipped 23 plans
working around scroll-clamp pathology; there is no version of this
formula that gets close enough to be jump-free in the worst case.

## Two-stage approach

### Stage 1 — Tighten the prediction (cheap try first, NOT shipping)

The fundamental error: predicting `scrollContainer.scrollWidth * ratio`
assumes ALL of `scrollWidth` scales linearly with `committedScale`. It
doesn't. Predict only the PAGE-WIDTH portion, which DOES scale
perfectly linearly with `committedScale`:

```ts
const pageWrappers = el.querySelectorAll<HTMLElement>("[data-page-key]");
let maxPageWidthAtCurrentCommitted = 0;
for (const pw of pageWrappers) {
  maxPageWidthAtCurrentCommitted = Math.max(
    maxPageWidthAtCurrentCommitted,
    pw.offsetWidth,
  );
}
const naturalPageWidth = maxPageWidthAtCurrentCommitted / committedScale;
const predictedPageWidthAtNewCommit = naturalPageWidth * newDisplayScale;
const predictedScrollWidth = Math.max(predictedPageWidthAtNewCommit, el.clientWidth);
const maxScrollLeftPost = Math.max(0, predictedScrollWidth - el.clientWidth);
```

This is incrementally correct: page widths DO scale linearly, and
`max(pageWidth, clientWidth)` correctly captures the
"narrower-than-viewport ⇒ no horizontal scroll" floor that was missing
from Plans 02-21/22. Vertical math gets harder because page heights
sum + non-page padding/gaps make a non-trivial portion of the total —
acceptable imprecision OR similarly use page-height-only.

### Why we are SKIPPING Stage 1

Even if Stage 1 nails the math for the page-width case, it still
sidesteps the architectural problem:

- `mx-auto` margin-collapse on the sizing wrapper still affects the
  scroll container's `scrollWidth`.
- Vertical-stack gap-6 between pages is CSS-constant — scaling
  `naturalH * newDisplay` then summing UNDERESTIMATES the post-commit
  height (because gaps remain at 24 px while pages grow). For multi-
  page PDFs this drifts.
- The cursor-anchor formula AT EXTREME ZOOM produces tx values whose
  magnitude exceeds the viewport. Any clamp at all = visible cursor
  slip on settle. Any prediction error that lets tx exceed the actual
  reachable bound = visible jump on settle.

The user has been clear: 23 plans of incremental fixes have not
solved this. **Stage 1 is documented for the record but NOT shipping.**

### Stage 2 (THIS PLAN) — Virtual canvas

This is what Figma, Miro, Drawboard PDF, Acrobat web all use:

1. **No native scroll.** The scroll container becomes a fixed-size
   viewport with `overflow: hidden`. No browser scrollbars.
2. **One transform on the canvas.** All pan AND zoom encoded as
   `translate(tx, ty) scale(s)` on a single zoom-layer wrapping all
   content. There is only `s` — no `committedScale` / `displayScale`
   split.
3. **Pan-drag updates `tx`, `ty` directly.** No native scroll
   manipulation.
4. **Wheel zoom updates `s` and adjusts `tx`, `ty` for cursor anchor.**
   No clamp on `tx` / `ty` against scroll bounds — there ARE no scroll
   bounds. The user can pan anywhere.
5. **No scrollbars.** Pan-drag is the navigation mechanism. Acceptable
   for the v1 demo. Future polish: custom scrollbar overlay reflecting
   `(tx, ty, s)` against content bounds.
6. **PDF rasterizes at BASE_SCALE forever.** Plan 02-15's architecture
   stays — `<Page scale={BASE_SCALE}>` rasterizes ONCE on mount, the
   transform CSS-scales it. No re-rasterize on settle (no settle).

### Why this eliminates the jump entirely

The visible "jump on settle" is browser scroll clamping. With native
scroll removed and replaced by a transform, there is nothing to clamp
against. The transform `tx, ty` can take ANY value. Cursor anchor is
mathematically perfect because there are no scroll bounds.

## Architecture

```tsx
<div ref={viewportRef} style={{ position: 'relative', overflow: 'hidden' }}>
  <div
    ref={zoomLayerRef}
    style={{
      transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
      transformOrigin: '0 0',
      position: 'absolute',
      top: 0,
      left: 0,
      willChange: 'transform',
    }}
  >
    {/* Floors / page wrappers at naturalW * BASE_SCALE,
         CSS-scaled to natural by inner per-page transform.
         The OUTER zoom layer transform is the single source
         of truth for user-visible scale. */}
  </div>
</div>
```

State: `{ tx, ty, scale }` — that's it.

Cursor-anchor wheel formula:

```
oldDocX = (cx - tx) / scale
newScale = scale * factor
newTx   = cx - oldDocX * newScale
        = cx - (cx - tx) * (newScale / scale)
```

Same for `ty`. No clamping needed. No prediction needed.

Pan drag: update `tx`, `ty` by the mouse delta.

Buttons (+/-, fit-page, fit-width): set `scale` and adjust `(tx, ty)`
to keep the viewport center anchored to the same doc point.

## Tasks

### Task 1 — Plan doc

This file. Commit: `docs(02-23): two-stage prediction-fix-or-virtual-canvas plan`

### Task 2 — Implement virtual canvas

Skip Stage 1. Ship Stage 2 directly.

Files:

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — major
  rewrite of the viewer. Replace the scroll container with a fixed-
  overflow viewport. State becomes `{ tx, ty, scale }`. Wheel handler
  updates all three atomically with cursor anchor. No settle, no
  commit, no clamp.
- `apps/web/src/components/viewer/use-pan-drag.ts` — rewrite to drive
  a transform-state setter instead of `scrollLeft / scrollTop`. Keep
  the `enabled` flag (Phase 3 reuses for pin-placement gating).
- `apps/web/src/components/viewer/pdf-renderer.tsx` — no functional
  change. The Plan 02-15 `<Page scale={BASE_SCALE}>` architecture
  stays exactly as is. The new outer zoom layer transforms it
  uniformly.
- `apps/web/src/components/viewer/asset-canvas.tsx` — no change to
  contract; receives the same `scale` (now mapped to a constant 1
  since the OUTER zoom layer owns the scale).

The Plan 02-17 sizing wrapper (`min-w-max mx-auto py-6`) goes away.
Centering happens via the initial transform (`tx = (viewportWidth -
naturalPageWidth) / 2`) instead of via CSS layout. Plan 02-19's
committedScale/displayScale split goes away. Plan 02-20's settle math
goes away. Plan 02-21's session-scroll-anchor ref goes away. Plan
02-22's clamp prediction + center-anchor fallback go away. The whole
clamp/predict/settle machinery dissolves because there is no scroll
to clamp against.

Telemetry:
- `[zoom:wheel]`, `[zoom:apply]` continue to fire.
- Drop `[zoom:settle:start/end]` (no settle exists).
- Add `[zoom:state]` log on every state change with `{ tx, ty, scale }`
  for debugging.

Commit: `feat(02-23): virtual canvas — single transform for pan + zoom, no native scroll`

### Task 3 — Wrap-up

1. typecheck + lint + build + test all green.
2. Plan 05 REQUIRED_MARKERS — all 24 testid markers still present.
3. Mental verification:
   - Open viewer → page appears centered at scale=1.
   - ctrl+wheel → page zooms toward cursor, no clip (no scroll bounds).
   - Click +/- → page zooms toward viewport center.
   - Click-drag pan → page slides under cursor.
   - At extreme zoom (s=4), pan-drag still works smoothly.
   - Cursor anchor is mathematically perfect.
4. Write `02-23-SUMMARY.md`:
   - Architectural shift: native-scroll → virtual canvas.
   - Why it eliminates the jump entirely (no scroll bounds → no clip
     → no jump).
   - File:line citations.
   - One-line user instruction.
5. Commit summary as `docs(02-23): plan summary`.

## Constraints

- Zoom range stays `[0.25, 4]`.
- Pan-drag `enabled` flag stays in the hook signature so Phase 3 can
  disable it during pin-placement.
- PDF stays rasterized at `BASE_SCALE = 2.0` (Plan 02-15). The outer
  zoom layer transform is independent of `<Page scale>`.
- `data-page-key` markers stay on each pageWrapper (Phase 3
  IntersectionObserver wires onto these).

## Acceptance criteria

- **Given** the user wheel-zooms anywhere in the viewer, **when** the
  zoom session ends, **then** there is NO settle jump (the canonical
  pre-commit and post-commit visual frames are identical because
  there is no commit — the transform is the source of truth).
- **Given** the user wheel-zooms with the cursor over an arbitrary
  doc point, **when** zoom is applied, **then** the doc point under
  the cursor is mathematically pinned through the entire zoom
  trajectory.
- **Given** the user click-drag pans, **when** the cursor moves N
  pixels, **then** the visible content shifts exactly N pixels
  (1:1 transform translate update).
- **Given** the user clicks +/- buttons, **when** scale changes,
  **then** the viewport center is the anchor point (not the cursor,
  consistent with prior plans).
- **Given** dev mode, **when** any state change occurs, **then**
  `[zoom:state]` logs `{ tx, ty, scale }`.

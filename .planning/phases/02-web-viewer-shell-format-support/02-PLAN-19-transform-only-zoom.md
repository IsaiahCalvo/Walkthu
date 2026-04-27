---
id: 02-19
phase: 02
plan: 19
title: Drawboard-grade smooth zoom — transform-only during interaction, layout on settle
type: fix
autonomous: true
depends_on: [02-18]
requirements: []
---

# Plan 02-19 — Transform-only interactive zoom

## Objective

Make ctrl+wheel zoom feel **as smooth as Drawboard PDF / Adobe / Figma**.
After Plan 02-18 the wheel events are already coalesced to display refresh
rate (~60–120 Hz) with rAF and stepped exponentially, but the user still
reports:

> "better but still choppy. drawboard pdf is much better see how they do
> it so smooth"

The remaining choppiness is **not** wheel cadence — it is **layout reflow
per frame**. Fix it by transforming-only during interactive zoom and only
reflowing layout when the user settles.

## Why Plan 02-18's rAF coalesce wasn't enough

Plan 02-18 capped React-driven re-renders at the display refresh rate, but
each commit STILL did this work synchronously inside the rAF callback:

1. `setScale(newScale)` → React commits.
2. Every `BaseScalePage` re-renders with new `userScale`. Each pageWrapper's
   inline `style={{ width: naturalW * userScale, height: naturalH * userScale }}`
   becomes a NEW value (`pdf-renderer.tsx:208-212`).
3. The browser **invalidates layout for every pageWrapper**, recomputes
   the floor column's height (sum of all pages), recomputes the scroll
   container's content size, and adjusts scrollbar geometry.
4. The Plan 02-13/16/17 `useLayoutEffect` reads
   `pageEl.getBoundingClientRect()` (force-flushes pending layout) and
   writes `el.scrollLeft / scrollTop` (another invalidation).
5. Composite the frame.

Steps 2–4 are CPU layout work that **cannot be GPU-accelerated**. On a fast
desktop the browser can do this maybe 60 times per second; on slower
machines, far less. That layout cost is the cap on smoothness regardless
of how perfectly we coalesce wheel events.

Drawboard PDF (and Adobe Acrobat, Figma, Miro) avoid this by **never
changing widths/heights during interactive zoom**. They use ONE GPU
transform on a "zoom layer" wrapping all content; the transform is
GPU-composited — no layout, no reflow. When the user STOPS scrolling
(idle ~200 ms), they "commit" the transform: update the zoom layer's
underlying width/height to match the new scale, reset transform to
identity, and adjust scroll position so the visual frame is unchanged.
**One** layout reflow at the end of an interactive zoom session, not 60+
during it.

## The architecture

### Two scales

- `committedScale` — drives **layout dimensions**. Each pageWrapper's
  `width = naturalW * committedScale`. Updates **once** per "zoom session"
  (debounced, ~200 ms after last wheel event).
- `displayScale` — the **live user-visible scale**. Updates per rAF on
  wheel events. The visible difference is applied via a CSS transform on
  a zoom layer wrapping all content.

### One zoom layer

A new `<div>` wraps the entire `floors.map(...)` output (the
`min-w-max mx-auto py-6` sizing wrapper from Plan 02-17 lives **inside**
the zoom layer):

```tsx
<div ref={zoomLayerRef} style={{
  transform: `translate(${tx}px, ${ty}px) scale(${displayScale / committedScale})`,
  transformOrigin: '0 0',
  willChange: 'transform',
}}>
  <div className="min-w-max mx-auto py-6">
    {floors.map(...)}
  </div>
</div>
```

The browser composites this layer on the GPU. Only the `transform` style
changes per frame — no layout, no paint, just compositor work.

`tx, ty` are the translate offsets that anchor the cursor through the zoom
without touching `el.scrollLeft / scrollTop` during interaction.

### Cursor anchor math (single layer, transform-only)

When user zooms with cursor at viewport coords `(cx, cy)`:

1. Current transform state: `(tx0, ty0, s0)` where `s0 = displayScale / committedScale`.
2. Compute the doc-coord of the cursor in the zoom-layer's pre-transform
   coordinate system (i.e. coordinates inside the inner `min-w-max` wrapper):
   ```
   docX = (cx - scrollRect.left + el.scrollLeft - layerOffsetX - tx0) / s0
   docY = (cy - scrollRect.top  + el.scrollTop  - layerOffsetY - ty0) / s0
   ```
   where `layerOffsetX/Y` is the zoom-layer's static offset within the scroll
   container (0 if it's the only child, which it is in our layout).
3. After applying new `displayScale` (and so new `s1 = newDisplayScale / committedScale`),
   solve for new `tx, ty` so the cursor stays anchored:
   ```
   tx1 = cx - scrollRect.left + el.scrollLeft - layerOffsetX - docX * s1
   ty1 = cy - scrollRect.top  + el.scrollTop  - layerOffsetY - docY * s1
   ```
4. Apply: `setTransformState({ tx: tx1, ty: ty1, scale: newDisplayScale })`.

No layout work. Only the transform style changes. GPU composites the new
frame.

### Settle / commit

A `setTimeout(200ms)` debounce in `useEffect([displayScale])`. When it
fires:

1. Set `committedScale = displayScale`.
2. The pageWrappers reflow once: `width = naturalW * committedScale`. The
   browser does ONE layout pass.
3. Reset transform: `tx = 0, ty = 0`. Because `committedScale` and
   `displayScale` now match, ratio is `1` so the visual frame is unchanged
   in terms of zoom factor.
4. Adjust `el.scrollLeft / Top` so the user's view doesn't jump. The
   visual cursor anchor was at `(cx, cy)` before commit. After commit the
   anchor should still be at `(cx, cy)`. Solve:
   ```
   el.scrollLeft = docX * committedScale + layerOffsetX - (cx - scrollRect.left)
   el.scrollTop  = docY * committedScale + layerOffsetY - (cy - scrollRect.top)
   ```

Cancel previous timeout on each new wheel event so the timer always
reflects "200 ms since last wheel."

### Buttons (+, −, Fit)

Buttons aren't a perf bottleneck (one click = one zoom). Simplest path:
when a button fires, set both `committedScale` and `displayScale` to the
new value atomically and reset `tx, ty` to `0`. The pageWrappers reflow
once. Use the same anchor math (viewport center) to adjust scroll.

Equivalent to "settle on each click" — no transform stage needed.

## Files

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

**New state:**

```ts
const [committedScale, setCommittedScale] = useState(1);
const [displayScale, setDisplayScale] = useState(1);
const [translate, setTranslate] = useState({ x: 0, y: 0 });
```

**Removed state / refs:**

- `useDeferredValue(scale)` — replaced by `committedScale` (intent-equivalent;
  re-rasterize gate is now the settle event, not React deferred value).
- `pendingAnchorRef` (Plan 02-12/13/16) — replaced by direct math inside
  the wheel handler and settle effect. No anchor needs to survive across
  React commits anymore because the wheel handler synchronously updates
  the transform state.
- `useLayoutEffect([scale])` scroll restore (Plan 02-13/16/17) — gone.
  Restore math now lives in the settle/commit step.

**New zoom layer ref:**

```ts
const zoomLayerRef = useRef<HTMLDivElement | null>(null);
```

**New wheel handler logic (replaces Plan 02-18 `applyPending`):**

```ts
const applyPending = () => {
  rafId = null;
  if (pendingDeltaY === 0) return;
  const delta = pendingDeltaY;
  pendingDeltaY = 0;

  const el = canvasScrollRef.current;
  if (!el) return;
  const scrollRect = el.getBoundingClientRect();
  const cx = pendingClientX;
  const cy = pendingClientY;
  const factor = Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY);

  // Layer offset within scroll container (0 in our layout).
  const layerOffsetX = 0;
  const layerOffsetY = 0;

  setDisplayScale((oldDisplay) => {
    const newDisplay = clamp(oldDisplay * factor, MIN_SCALE, MAX_SCALE);
    if (newDisplay === oldDisplay) return oldDisplay;
    const s0 = oldDisplay / committedScale;
    const s1 = newDisplay / committedScale;
    const ax = cx - scrollRect.left + el.scrollLeft - layerOffsetX;
    const ay = cy - scrollRect.top  + el.scrollTop  - layerOffsetY;
    const docX = (ax - translate.x) / s0;
    const docY = (ay - translate.y) / s0;
    const tx1 = ax - docX * s1;
    const ty1 = ay - docY * s1;
    setTranslate({ x: tx1, y: ty1 });
    return newDisplay;
  });
  setZoomMode("custom");
};
```

(In implementation we read `committedScale` / `translate` from refs
mirroring state to avoid stale-closure issues; keep the closure simple by
using `useRef` mirrors updated alongside the setState calls.)

**Settle effect:**

```ts
useEffect(() => {
  if (displayScale === committedScale) return;
  const t = setTimeout(() => {
    const el = canvasScrollRef.current;
    if (!el) return;
    const scrollRect = el.getBoundingClientRect();
    // Same cx/cy reference point as the LAST wheel anchor — stash it in a ref.
    const cx = lastAnchorRef.current.cx;
    const cy = lastAnchorRef.current.cy;
    const ax = cx - scrollRect.left + el.scrollLeft;
    const ay = cy - scrollRect.top  + el.scrollTop;
    const s0 = displayScale / committedScale;
    const docX = (ax - translate.x) / s0;
    const docY = (ay - translate.y) / s0;
    // Commit: layout flips to displayScale, transform resets to identity.
    flushSync(() => {
      setCommittedScale(displayScale);
      setTranslate({ x: 0, y: 0 });
    });
    // Now scroll so the visual cursor anchor is at the same viewport pos.
    el.scrollLeft = docX * displayScale - (cx - scrollRect.left);
    el.scrollTop  = docY * displayScale - (cy - scrollRect.top);
  }, 200);
  return () => clearTimeout(t);
}, [displayScale, committedScale, translate.x, translate.y]);
```

**JSX — zoom layer wraps the floors column:**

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
    {/* existing floors.map(...) — unchanged */}
  </div>
</div>
```

**`AssetCanvas scale` prop** is `committedScale` (NOT `displayScale`).
Renderers continue to size their content based on the COMMITTED scale —
they reflow once at settle, never during interactive zoom.

### `apps/web/src/components/viewer/pdf-renderer.tsx`

No structural change. The `scale` prop is renamed-in-comment-only to
emphasize it is now `committedScale` — pageWrappers' `width` /
`height` continue to use `naturalW * scale`. Add `willChange: "transform"`
to the inner-scale wrapper so the GPU compositor keeps it on its own
layer (helps both interactive transform on the parent zoom layer AND the
existing inner BASE_SCALE ratio transform).

(No prop rename to avoid a wide refactor — the prop name is still `scale`
but documented as "committed scale, NOT display scale" in JSDoc.)

### `apps/web/src/components/viewer/use-pan-drag.ts`

No changes. `usePanDrag` mutates `el.scrollLeft / scrollTop` on the scroll
container; the new zoom layer is **inside** that container so its
transform doesn't interfere with scroll. Pan-drag continues to work
identically.

## Tasks

### Task 1 — Plan doc

This file. Document the architecture and why Plan 02-18 wasn't enough.

Commit: `docs(02-19): transform-only zoom plan`

### Task 2 — Implement zoom layer

`walkthrough-viewer.tsx`:

- Add `committedScale`, `displayScale`, `translate` state.
- Add `zoomLayerRef`.
- Mirror `committedScale` / `translate` into refs so the wheel rAF
  callback can read them without stale-closure issues.
- Stash last cursor anchor in a ref for the settle effect.
- Replace `useDeferredValue(scale)` with `committedScale`.
- Remove `pendingAnchorRef` and the Plan 02-13/16/17 `useLayoutEffect`
  scroll-restore.
- Rewrite the wheel rAF `applyPending` to update `displayScale` +
  `translate` per the cursor-anchor formula above.
- Add settle effect (`useEffect([displayScale, committedScale])`) with
  200 ms debounce that commits the transform.
- Rewire `applyZoom` for buttons (+, −, fit) to set both
  `committedScale` and `displayScale` together and reset `translate`,
  with viewport-center anchor scroll restore (no transform stage —
  buttons commit immediately).
- Add the zoom-layer `<div>` wrapping the floors column.
- Pass `committedScale` (NOT `displayScale`) to `AssetCanvas`.

`pdf-renderer.tsx`:

- Add `willChange: "transform"` to the inner-scale wrapper style.
- Update prop comment to reflect the new "committed scale" semantics.

Commit: `feat(02-19): two-scale zoom layer for layout-free interactive zoom`

### Task 3 — Verify pan-drag still works

Read `use-pan-drag.ts` and confirm no changes are needed. The hook
attaches to `canvasScrollRef.current`; the new zoom layer is a CHILD of
that ref, so `el.scrollLeft / scrollTop` writes still pan content
correctly (pan moves the scroll viewport over the layer; transform-
translate does not interact with scroll geometry).

No code changes. Document the verification in the summary.

### Task 4 — Wrap-up

1. typecheck + lint + build + test all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present (no markers added
   or removed in this plan; we only add a wrapper div without
   `data-testid`).
3. Mental walkthrough:
   - Spin wheel fast → only `transform` changes per rAF, GPU composites
     the new frame, **no layout reflow**, **no scroll write**.
   - Stop spinning → 200 ms later, layout reflows ONCE: pageWrappers'
     widths/heights update to the new committed scale, transform resets
     to identity, scroll adjusts so the visual frame is unchanged.
   - User sees no jump because the math kept the cursor anchor at the
     same viewport coords across the commit.
4. Write `02-19-SUMMARY.md` with file:line citations.
5. Commit summary as `docs(02-19): plan summary`.

## Commits

- `docs(02-19): transform-only zoom plan`
- `feat(02-19): two-scale zoom layer for layout-free interactive zoom`
- `docs(02-19): plan summary`

## Acceptance Criteria

- **Given** the user spins the mouse wheel rapidly with ctrl held,
  **when** the wheel events fire faster than the display refresh rate,
  **then** ONLY transform style changes per rAF — no pageWrapper
  width/height invalidation, no scroll write, no layout reflow during
  the spin.
- **Given** the user stops spinning the wheel, **when** 200 ms passes
  with no new wheel event, **then** the layout reflows ONCE: pageWrappers
  resize to the new committed scale, transform resets to identity,
  scroll adjusts so the visual frame is unchanged.
- **Given** any zoom path (wheel, +, −, fit), **when** the user releases,
  **then** the cursor (or viewport center for buttons) is over the same
  doc point it was before the zoom.
- **Given** the new zoom layer wraps the floors column, **when** the
  user click-and-drag pans, **then** pan-drag continues to work via
  scroll mutation (no regression from Plan 02-10).

## DO NOT CHANGE

- `apps/web/src/components/viewer/use-pan-drag.ts` — load-bearing for
  Plan 02-10 pan-drag; no zoom-layer change should require touching it.
- `apps/web/src/components/viewer/floor-rail.tsx` — orthogonal to
  zoom; out of scope.
- `apps/web/src/components/viewer/zoom-controls.tsx` — UI buttons only;
  the `scale` prop continues to be the committed scale, no API change.
- `apps/web/src/components/viewer/asset-canvas.tsx` — only the prop
  source changes upstream (committedScale instead of renderScale); no
  internal code edits.
- `02-VERIFICATION.md` — Plan 05 verification report, do not touch.

---
phase: 02
plan: 24
id: 02-24
title: Re-rasterize PDF on settle + wheel-pan the virtual canvas
type: standard
autonomous: true
depends_on: [02-23]
subsystem: viewer-zoom
tags: [pdf, fidelity, rasterize, settle, wheel, pan, virtual-canvas]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-24-fidelity-and-virtual-scroll.md
    - .planning/phases/02-web-viewer-shell-format-support/02-24-SUMMARY.md
---

# Phase 02 Plan 24 — Fidelity and Virtual Scroll

User report after Plan 02-23:

> "the zoom is perfect now but i'm seeing two issues. the pdf doesn't
> have high fidelity on zoom but in drawboard pdf it does also scroll
> is broken."

Two regressions left after the Plan 02-23 virtual-canvas rewrite:

1. **Blurry PDF at high zoom.** `BASE_SCALE = 2.0` is a module constant
   in `pdf-renderer.tsx` (`:48`). The bitmap rasterizes ONCE at 2× the
   natural page size; the outer zoom layer's `transform: scale(s)` then
   CSS-upscales that bitmap. At `s = 4` the user sees a 2× bitmap blown
   up 4× = effective 2× upscale, so it goes blurry. Drawboard re-
   rasterizes on settle.
2. **Wheel-without-ctrl does nothing.** Plan 02-23 made the viewport
   `overflow: hidden` (no native scroll). The wheel handler in
   `walkthrough-viewer.tsx` (`:380-396`) only acts on `ctrl/meta + wheel`
   (zoom). Without ctrl the event is silently ignored.

## Architecture recap (post Plan 02-23)

`apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Single `transform: { tx, ty, scale }` state on a zoom layer.
- Viewport: `overflow: hidden` (`:461`).
- Zoom layer: `position: absolute; transform: translate(tx, ty)
  scale(scale)` (`:528-537`).
- `PAGE_LAYOUT_SCALE = 1` passed to `AssetCanvas` → `PdfRenderer` →
  `BaseScalePage`. So inside `pdf-renderer.tsx`:
  - `userScale = 1`
  - `outerWidth = naturalW * userScale = naturalW`
  - `renderWidth = naturalW * BASE_SCALE = naturalW * 2` (bitmap dims)
  - `ratio = userScale / BASE_SCALE = 0.5` (CSS scale on inner wrapper)
  - Visible CSS box per page = `naturalW × naturalH`.
- The outer zoom layer's `transform: scale(s)` then scales the entire
  layer (and every page CSS box) by `s` for the user-visible size.

So if we change `BASE_SCALE` from `2.0` to dynamic `committedBaseScale =
B`:

- `renderWidth = naturalW * B` (bitmap rasterized at B×).
- `ratio = 1 / B` (CSS scale brings the bitmap back to `naturalW × natH`
  CSS box).
- Visible CSS box stays `naturalW × naturalH` regardless of `B`. ✓
- Outer zoom layer transform applies `s` on top — visible size still
  `naturalW * s`. ✓

Bumping `B` changes ONLY the rasterized bitmap resolution, not the
visible layout. Exactly what Drawboard does.

## FIX 1 — Re-rasterize on settle

State in `walkthrough-viewer.tsx`:

```ts
const [committedBaseScale, setCommittedBaseScale] = useState(2);
```

Pass `committedBaseScale` as a prop to `AssetCanvas` → `PdfRenderer`.
Rename `PdfRenderer`'s scale prop to `baseScale` (or add a separate
prop). `BaseScalePage` uses `baseScale` instead of the module constant
`BASE_SCALE`.

Settle effect: 300 ms debounce. After the user stops zooming for 300 ms,
if `transform.scale > committedBaseScale`, set `committedBaseScale =
transform.scale`. We never DECREASE it (ratchet up only) — going from
high zoom back to low zoom keeps the high-fidelity bitmap; CSS will
just downscale it, which is sharp by definition.

Why ratchet up: re-rasterizing at `B = 0.5` to "save GPU memory" is a
premature optimization for v1. We just need to look sharp at high zoom.

```ts
useEffect(() => {
  if (transform.scale <= committedBaseScale) return;
  const t = setTimeout(() => {
    setCommittedBaseScale(transform.scale);
    if (process.env.NODE_ENV !== "production") {
      console.log("[zoom:rasterize]", {
        oldBase: committedBaseScale,
        newBase: transform.scale,
        scale: transform.scale,
        ts: Date.now(),
      });
    }
  }, 300);
  return () => clearTimeout(t);
}, [transform.scale, committedBaseScale]);
```

Cap at MAX_SCALE (4) to prevent runaway memory. (At `B = 4` and a US
Letter page that's `2448 × 3168 ≈ 7.7 MP × 4 bytes = 31 MB` — fine for
modern browsers.)

`pdf-renderer.tsx` changes:

- Drop `BASE_SCALE = 2.0` module constant (or keep for the initial
  `useState(2)` default).
- Add `baseScale: number` prop on `PdfRenderer`. Thread through to
  `BaseScalePage`.
- `BaseScalePage` uses `baseScale` instead of `BASE_SCALE`.
- `<Page scale={baseScale}>` — react-pdf re-keys its canvas when scale
  changes (per Plan 02-15 comments) → re-rasterizes at the new
  resolution.

Add a comment explaining the geometry:

```
// Plan 02-24 — committedBaseScale (B) is dynamic. PdfRenderer rasterizes
// each page at B× natural; the inner wrapper's `transform: scale(1/B)`
// CSS-shrinks the bitmap back to the natural CSS box. The OUTER zoom
// layer's transform then handles all user-visible scale. Bumping B on
// settle (when display scale s > current B) gives Drawboard-style high-
// fidelity zoom: bitmap resolution tracks display zoom, but visible
// layout never changes.
```

`AssetCanvas` change: add `baseScale` prop, thread through to
`PdfRenderer`.

## FIX 2 — Wheel pans the virtual canvas

`walkthrough-viewer.tsx` wheel handler. Add the non-ctrl branch.

Pan is cheap (just a transform translate). No rasterize. So we can
update the transform synchronously per-event without a separate
accumulator — but we'll match the existing rAF pattern for consistency
and to avoid spamming `setTransform` on high-DPI trackpads.

```ts
let pendingPanDx = 0;
let pendingPanDy = 0;
let panRafId: number | null = null;

const applyPan = () => {
  panRafId = null;
  if (pendingPanDx === 0 && pendingPanDy === 0) return;
  const dx = pendingPanDx;
  const dy = pendingPanDy;
  pendingPanDx = 0;
  pendingPanDy = 0;
  setTransform((prev) => {
    const next = { tx: prev.tx + dx, ty: prev.ty + dy, scale: prev.scale };
    transformRef.current = next;
    userMovedRef.current = true;
    return next;
  });
};

const onWheel = (e: WheelEvent) => {
  if (e.ctrlKey || e.metaKey) {
    // existing zoom path
    ...
    return;
  }
  e.preventDefault();
  // Pan. Wheel deltas point in scroll direction; canvas should move
  // in the OPPOSITE direction (scrolling down should make content move
  // up under the viewport).
  if (e.shiftKey) {
    pendingPanDx -= e.deltaY;        // shift+wheel → horizontal pan
  } else {
    pendingPanDy -= e.deltaY;
    pendingPanDx -= e.deltaX;        // trackpad horizontal swipe
  }
  if (process.env.NODE_ENV !== "production") {
    console.log("[zoom:wheel]", {
      mode: "pan",
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      shiftKey: e.shiftKey,
    });
  }
  if (panRafId === null) panRafId = requestAnimationFrame(applyPan);
};
```

Sign convention: `tx` grows when content moves right. The wheel's
`deltaY` is positive when the user scrolls DOWN. To make the doc
scroll UP under the cursor (canonical text-editor scroll feel), `ty`
should DECREASE when `deltaY` is positive → `ty -= deltaY`. Same for
horizontal.

Cleanup: `cancelAnimationFrame(panRafId)` in the effect's teardown
alongside the existing zoom rAF cleanup.

Telemetry: extend `[zoom:wheel]` with `mode: "pan" | "zoom"`. Existing
zoom log gets `mode: "zoom"` added.

Pan-drag (Plan 02-23 `usePanDrag`) keeps working unchanged — wheel-pan
runs in parallel.

Pan bounds: skip for v1 (purely polish). User can pan far off-screen
and back; not a blocker.

## Tasks

- **Task 1 — Plan doc** (this file).
  Commit: `docs(02-24): fidelity + virtual scroll plan`
- **Task 2 — FIX 1: settle re-rasterize.** Add `committedBaseScale` state
  in `walkthrough-viewer.tsx`. Add `baseScale` prop on `AssetCanvas` →
  `PdfRenderer` → `BaseScalePage`. Use it instead of `BASE_SCALE`.
  Settle effect ratchets `B` up to `transform.scale` after 300 ms idle.
  Telemetry `[zoom:rasterize]`.
  Commit: `feat(02-24): re-rasterize PDF at current zoom on settle for high-fidelity zoom`
- **Task 3 — FIX 2: wheel pan.** Extend wheel handler in
  `walkthrough-viewer.tsx`. Non-ctrl wheel pans tx/ty (vertical default,
  shift for horizontal, trackpad deltaX as horizontal). rAF coalesce.
  Telemetry `[zoom:wheel] mode: "pan"`.
  Commit: `feat(02-24): wheel pans the virtual canvas (vertical default, shift for horizontal)`
- **Task 4 — Wrap-up.** typecheck, lint, build, tests. Plan 05 markers.
  Mental walkthrough. Write `02-24-SUMMARY.md`. Commit `docs(02-24):
  plan summary`.

## Verification (mental walkthrough)

- Open multi-page PDF, scroll wheel WITHOUT ctrl → page pans up/down.
- Shift+scroll → horizontal pan.
- Ctrl+wheel → zoom (unchanged from Plan 02-23, doc point pinned).
- Zoom past 2× → after 300 ms settle, page bitmap re-rasterizes at the
  new zoom, sharp.
- Zoom back to 1× → bitmap stays at high B; CSS downscales (sharp).
- Pan-drag (mouse drag) still works.

## Acceptance criteria

- **Given** the user wheel-zooms past 2× and stops, **when** 300 ms
  pass, **then** the PDF bitmap re-rasterizes at the new zoom level
  (visible immediately as crisp text/lines instead of blurry pixels).
- **Given** the user spins the mouse wheel without ctrl, **when** the
  wheel fires, **then** the canvas pans vertically (or horizontally
  with shift held; or both axes for trackpad swipe).
- **Given** the user holds ctrl and spins the wheel, **when** the wheel
  fires, **then** zoom behavior is identical to Plan 02-23 (no
  regression).

## DO NOT CHANGE

- `apps/web/src/components/viewer/use-pan-drag.ts` — Plan 02-23's
  callback signature is correct; pan-drag and wheel-pan run in
  parallel.
- The cursor-anchor zoom math (Plan 02-23 `:341-376`) — only adding the
  pan branch above it.
- `apps/web/src/components/viewer/asset-canvas.tsx` `data-page-key`
  contract.
- `apps/web/src/components/viewer/image-renderer.tsx` and
  `heic-renderer.tsx` — image fidelity is fine at zoom (browsers
  bilinear-resample raster images and the natural-resolution image is
  already in memory).
- `02-VERIFICATION.md`.

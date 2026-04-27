---
phase: 02
plan: 24
subsystem: viewer-zoom
tags: [pdf, fidelity, rasterize, settle, wheel, pan, virtual-canvas, drawboard]
requires: [02-23]
provides: [dynamic-base-scale-rasterize, wheel-pan-virtual-canvas]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/pdf-renderer.tsx
  - apps/web/src/components/viewer/asset-canvas.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/asset-canvas.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-24-fidelity-and-virtual-scroll.md
    - .planning/phases/02-web-viewer-shell-format-support/02-24-SUMMARY.md
decisions:
  - PDF rasterization fidelity is now a stateful, ratchet-up `committedBaseScale` rather than the Plan 02-15 module constant `BASE_SCALE = 2.0`. After 300 ms idle past a wheel-zoom session, if the live display scale exceeds the current base, walkthrough-viewer bumps the base to match (capped at MAX_SCALE = 4). PdfRenderer's `<Page scale={baseScale}>` re-keys → react-pdf rasterizes the bitmap at the new resolution. The inner-wrapper `transform: scale(1 / baseScale)` keeps the visible CSS box identical, so layout never moves. Drawboard pattern.
  - Ratchet up only — never decrease `committedBaseScale`. Once a high-resolution bitmap exists, going back to low display zoom keeps it; CSS-downscaling a high-res bitmap is sharp by definition. Avoids re-rasterizing on every zoom-out for no UX win.
  - Wheel-without-modifier pans the virtual canvas (vertical default, shift = horizontal, trackpad deltaX → horizontal). Plan 02-23 made the viewport `overflow: hidden`, which silently broke wheel scrolling. Pan and zoom each have their own rAF coalesce accumulator so a mid-stream modifier flip routes cleanly.
  - Sign convention: positive `deltaY` (wheel scrolled down) decreases `ty` so content moves UP under the viewport — canonical text-editor scroll feel. Same for horizontal: positive `deltaX` decreases `tx`.
  - Pan via wheel coexists with `usePanDrag` (Plan 02-23 click-and-drag pan). Both write to the same `transform.{tx, ty}` state.
metrics:
  completed: 2026-04-27
  duration: ~30 min
---

# Phase 02 Plan 24: Fidelity + Virtual Scroll Summary

User report after Plan 02-23:

> "the zoom is perfect now but i'm seeing two issues. the pdf doesn't
> have high fidelity on zoom but in drawboard pdf it does also scroll
> is broken."

Two regressions left after the Plan 02-23 virtual-canvas rewrite:

1. **Blurry PDF at high zoom.** `BASE_SCALE = 2.0` was a module constant
   in `pdf-renderer.tsx`. The bitmap rasterized once at 2× the natural
   page size; the outer zoom layer's `transform: scale(s)` then
   CSS-upscaled it. At `s = 4` the bitmap (2× natural) was being blown
   up 4× = effective 2× upscale, hence blur.
2. **Wheel-without-ctrl did nothing.** Plan 02-23 made the viewport
   `overflow: hidden`, eliminating native scroll. The wheel handler
   only acted on `ctrl/meta + wheel`, so without modifiers the event
   was silently swallowed.

## FIX 1 — Re-rasterize PDF on settle (Drawboard pattern)

`BASE_SCALE` removed from pdf-renderer.tsx. Replaced with a `baseScale`
prop threaded down from `WalkthroughViewer` → `AssetCanvas` →
`PdfRenderer` → `BaseScalePage`. Each PDF page rasterizes its bitmap at
`naturalW × naturalH × baseScale` pixels; the inner wrapper applies
`transform: scale(1 / baseScale)` to bring the bitmap back to a natural-
size CSS box. The OUTER zoom layer's transform `scale(s)` then handles
all user-visible zoom. **Bumping `baseScale` changes ONLY the rasterized
bitmap resolution, not the visible layout** — that's the whole point.

State + settle effect in `walkthrough-viewer.tsx`:

```ts
const [committedBaseScale, setCommittedBaseScale] = useState(INITIAL_BASE_SCALE);

useEffect(() => {
  if (transform.scale <= committedBaseScale) return;
  const target = Math.min(transform.scale, MAX_SCALE);
  if (target <= committedBaseScale) return;
  const timer = setTimeout(() => {
    console.log("[zoom:rasterize]", { oldBase: committedBaseScale, newBase: target, scale: transform.scale, ts: Date.now() });
    setCommittedBaseScale(target);
  }, RASTERIZE_SETTLE_MS);
  return () => clearTimeout(timer);
}, [transform.scale, committedBaseScale]);
```

react-pdf re-keys its canvas when `<Page scale>` changes (per Plan 02-15
comments: `node_modules/react-pdf/dist/Page.js:189-200` —
`pageKey = ${pageIndex}@${scale}/${rotate}`), so the next render
rasterizes at the new resolution. One rasterize per settle.

## FIX 2 — Wheel pans the virtual canvas

`walkthrough-viewer.tsx` wheel handler now branches on the modifier
key. With ctrl/meta held: existing zoom path (Plan 02-23, unchanged
math). Without: pan via a separate rAF accumulator.

```ts
if (e.ctrlKey || e.metaKey) {
  // existing zoom rAF
  ...
  return;
}
e.preventDefault();
if (e.shiftKey) pendingPanDx -= e.deltaY;
else {
  pendingPanDy -= e.deltaY;
  if (e.deltaX !== 0) pendingPanDx -= e.deltaX;
}
if (panRafId === null) panRafId = requestAnimationFrame(applyPanPending);
```

Pan is cheap (transform translate write only) so the per-frame batch
just adds the deltas to (tx, ty). `userMovedRef.current = true` so
initial centering doesn't fight us. The rAF cleanup in the effect
teardown cancels both `zoomRafId` and `panRafId`.

`usePanDrag` (Plan 02-23 mouse-drag pan) keeps working unchanged —
wheel-pan runs in parallel.

## File:line citations

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:33-42` — new module constants `INITIAL_BASE_SCALE = 2`,
  `RASTERIZE_SETTLE_MS = 300`. 300 ms is longer than prior 200 ms
  transform-settle because rasterize is more expensive.
- `:115-130` — `committedBaseScale` state with documentation. Ratchet-
  up policy and memory cap rationale.
- `:273-299` — settle effect. Debounces 300 ms, ratchets up,
  `[zoom:rasterize]` telemetry on commit.
- `:363-371` — wheel-handler header comment updated for Plan 02-24.
- `:380-383` — split accumulators: `pendingDeltaY` / `pendingClientX/Y`
  / `zoomRafId` for zoom; `pendingPanDx` / `pendingPanDy` / `panRafId`
  for pan.
- `:442-465` — `applyPanPending` rAF flush. Adds deltas to (tx, ty),
  flips `userMovedRef`, no rasterize, no clamp.
- `:467-516` — `onWheel` rewrite: ctrl/meta → zoom path (with
  `mode: "zoom"` telemetry); else → pan path (with `mode: "pan"`).
  Sign convention `tx -= deltaX`, `ty -= deltaY` for canonical scroll
  feel. Trackpad horizontal swipe handled via `e.deltaX`.
- `:519-523` — cleanup cancels both rAF ids.
- `:677` — JSX: `baseScale={committedBaseScale}` prop on
  `<AssetCanvas>`.

### `apps/web/src/components/viewer/pdf-renderer.tsx`

- `:13-39` — Props refactored. `scale` doc updated (CSS-box scale,
  `userScale = 1` post Plan 02-23). New `baseScale: number` prop with
  Drawboard-pattern explanation.
- Plan 02-15 `BASE_SCALE = 2.0` module constant **deleted** (no longer
  exists in the file).
- `:69-78` — `PdfRenderer` signature accepts `baseScale`.
- `:120-127` — `<BaseScalePage baseScale={baseScale}>` thread-through.
- `:133-167` — geometry header comment rewritten for Plan 02-24:
  documents the dynamic `baseScale`, explains why visible layout
  never changes when `baseScale` ratchets up.
- `:171-180` — `BaseScalePage` signature accepts `baseScale: number`.
- `:198-200` — `renderWidth = innerNaturalW * baseScale`,
  `renderHeight = innerNaturalH * baseScale`,
  `ratio = userScale / baseScale`. Was `BASE_SCALE` constant.
- `:248` — `<Page scale={baseScale}>`. react-pdf re-keys here, which
  is exactly what we want on settle.

### `apps/web/src/components/viewer/asset-canvas.tsx`

- `:22-42` — Props add `baseScale: number` with doc explaining the
  forwarding contract. Image / HEIC branches ignore it.
- `:44-49` — destructure new prop.
- `:73-79` — `<PdfRenderer baseScale={baseScale}>` pass-through.

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (heic-renderer:89, image-renderer:66, pre-existing per Plan 02-04); 0 errors |
| build | PASS — `next build` 5/5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) |
| shared tests | PASS — 7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — all 24 testid markers present |

## Mental walkthrough

- **Open multi-page PDF** → mounts at `committedBaseScale = 2`. Initial
  centering effect lands `transform = { tx: centered, ty: 24, scale:
  1 }`. ✓
- **Wheel without ctrl** → pan path. `deltaY > 0` (scrolled down) →
  `ty` decreases → content moves up under viewport. ✓
- **Shift + wheel** → horizontal pan via `deltaY` mapped to `tx`. ✓
- **Trackpad two-finger horizontal swipe** → `deltaX != 0` even
  without shift → `tx -= deltaX`. ✓
- **Ctrl + wheel** → zoom path unchanged from Plan 02-23. Cursor
  anchor pins doc point. ✓
- **Zoom past 2× (s = 3)** → settle effect waits 300 ms idle → bumps
  `committedBaseScale` to 3 → react-pdf re-rasterizes each page at 3×
  natural → inner wrapper `ratio = 1/3` keeps CSS box at natural
  size → outer transform still applies `scale(3)`. Visible: PDF text
  becomes crisp where it was blurry. ✓
- **Zoom back to 1×** → `committedBaseScale` stays at 3 (ratchet-up
  only). CSS downscales the 3× bitmap → sharp by definition. ✓
- **Mouse pan-drag** (when "pan" tool selected) → still works,
  `usePanDrag` (Plan 02-23) writes to same (tx, ty) state. ✓

## Acceptance criteria

- **Given** the user wheel-zooms past 2× and stops, **when** 300 ms
  pass, **then** the PDF bitmap re-rasterizes at the new zoom level.
  ✓ — settle effect at `walkthrough-viewer.tsx:273-299`.
- **Given** the user spins the mouse wheel without ctrl, **when** the
  wheel fires, **then** the canvas pans (vertical default, shift →
  horizontal, trackpad deltaX → horizontal). ✓ — pan branch at
  `walkthrough-viewer.tsx:487-516`.
- **Given** the user holds ctrl and spins the wheel, **when** the wheel
  fires, **then** zoom behavior is identical to Plan 02-23 (cursor-
  anchor, no clamp, no settle jump). ✓ — zoom branch at
  `walkthrough-viewer.tsx:467-486`.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-24-fidelity-and-virtual-scroll.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-24-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓
- `apps/web/src/components/viewer/pdf-renderer.tsx` ✓
- `apps/web/src/components/viewer/asset-canvas.tsx` ✓

Commits exist (`git log --oneline`):
- `e7d3348 docs(02-24): fidelity + virtual scroll plan` ✓
- `6a83e2d feat(02-24): re-rasterize PDF at current zoom on settle for high-fidelity zoom` ✓
- `8b9c1a6 feat(02-24): wheel pans the virtual canvas (vertical default, shift for horizontal)` ✓

## One-line user instruction

Open a PDF, hold ctrl and zoom past 2× — wait a beat (~300 ms) and the
bitmap re-rasterizes crisp; then release ctrl and spin the wheel to
pan vertically (or shift+wheel for horizontal).

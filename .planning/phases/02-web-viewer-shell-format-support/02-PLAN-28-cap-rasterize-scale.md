---
phase: 02
plan: 28
id: 02-28
title: Cap rasterization scale below Chrome canvas-size limit
type: standard
autonomous: true
depends_on: [02-27]
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, canvas-limit, crash-fix]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-28-cap-rasterize-scale.md
    - .planning/phases/02-web-viewer-shell-format-support/02-28-SUMMARY.md
---

# Phase 02 Plan 28 — Cap Rasterization Bitmap Below Chrome Canvas Limit

User report after Plan 02-26's 1500% bump landed:

> "Once I hit 1500% zoom, things start to crash. The annotations go
>  blank, and part of the toolbar goes away. It's very odd. Even when I
>  zoom out, I'm still seeing issues."

## Diagnosis

Chrome's hard 2D canvas limit is **16384 px per side**. PDF.js
backs `<Page>` with a single 2D canvas. The bitmap dimension PDF.js
allocates is:

```text
bitmap_w = originalW * scale_arg * devicePixelRatio
```

Where `scale_arg` is what we pass to `<Page scale={...}>`. At our
current settle ceiling (Plan 02-26 raised MAX_SCALE to 15) and the
Plan 02-27 DPI factor, the renderer passes:

```text
scale_arg = baseScale * PDF_DPI_FACTOR
          = 15 * 4/3
          = 20
```

For a US-Letter portrait (`originalW=612`, `originalH=792` PDF
units) with our DPR cap of 2:

```text
bitmap_w = 612 * 20 * 2 = 24480 px   ← exceeds 16384
bitmap_h = 792 * 20 * 2 = 31680 px   ← exceeds 16384
```

Chrome silently fails the allocation. react-pdf's `<Page>` returns
blank. Worse — once the canvas heap is poisoned by a failed
allocation, subsequent canvas operations (annotation layer, toolbar
SVG icons rendered through canvas-backed paths) misbehave. That's
why the toolbar goes weird and zooming back out doesn't fully
recover until a hard reload.

## The fix

Cap the **rasterization** scale per page so the bitmap can never
exceed Chrome's safe limit. The user-visible **display** scale
(`userScale`, capped at MAX_SCALE=15) stays uncapped — past the
rasterization ceiling, the inner CSS box stays the same size as the
bitmap and the *outer CSS box* grows beyond it; the compensation
transform `scale(ratio)` CSS-upscales the bitmap to fill the user-
intended zoom box. Mild blurriness past ~5× per US-Letter is far
better than a blank screen + toolbar corruption.

### The math

Chrome's hard limit: 16384 px. Conservative cap with headroom:
**15000 px**.

```ts
const MAX_BITMAP_PX = 15000;

function maxRasterScaleForPage(
  originalW: number,
  originalH: number,
  dpr: number,
): number {
  // Bitmap dim = originalDim * scale_arg * dpr
  //            = originalDim * (rasterScale * PDF_DPI_FACTOR) * dpr
  // Solve for rasterScale where the LONGEST side hits MAX_BITMAP_PX:
  const longestEdge = Math.max(originalW, originalH);
  const safeScale =
    MAX_BITMAP_PX / (longestEdge * PDF_DPI_FACTOR * dpr);
  // Also cap at 8x absolute — even on tiny pages, beyond 8x the
  // memory cost outweighs the visible fidelity gain.
  return Math.min(safeScale, 8);
}
```

For US-Letter (longest edge 792) with DPR=2:

```text
safeScale = 15000 / (792 * 4/3 * 2)
          = 15000 / 2112
          ≈ 7.1
```

So even at user zoom = 15× the bitmap stays at 7.1× rasterization,
giving a `15000 × ~7.1/longestEdge*PDF_DPI_FACTOR*DPR ≈ 15000 px`
bitmap. CSS upscales by `15 / 7.1 ≈ 2.1×` past the rasterization
ceiling — text gets soft but the page is intact.

For an 8.5×14 Legal page (longest edge ~1008): `safeScale ≈ 15000 /
(1008 * 4/3 * 2) ≈ 5.6`. For a tabloid 11×17 (longest edge 1224):
`safeScale ≈ 4.6`. Smaller pages just hit the absolute 8× cap.

### Wiring

Inside `BaseScalePage` we currently pass `scale={baseScale *
PDF_DPI_FACTOR}` to `<Page>`. Change it to:

```ts
const dpr = Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO);
const safeRasterScale = Math.min(
  baseScale,
  maxRasterScaleForPage(originalW, originalH, dpr),
);
<Page scale={safeRasterScale * PDF_DPI_FACTOR} ... />
```

`originalW/H` come from the same `onLoadSuccess` callback that fills
`naturalSize`. They're the 72-DPI logical dims — the `PDF_DPI_FACTOR`
is already accounted for inside `maxRasterScaleForPage`'s denominator.

### CSS compensation transform

Currently:

```text
renderW = naturalW * baseScale         (CSS pixels of inner box)
ratio   = userScale / baseScale
```

`renderW` was the inner CSS box matching the bitmap CSS-pixel
footprint. With the rasterization cap, the bitmap is now
rasterized at `safeRasterScale` instead of `baseScale`, but we
WANT the inner CSS box to remain `naturalW * safeRasterScale` so
the bitmap lands 1:1 inside it (no inner CSS scaling artifact —
just the outer compensation transform doing the upscale).

So:

```text
renderW = naturalW * safeRasterScale
ratio   = userScale / safeRasterScale
```

When `safeRasterScale === baseScale` (no cap applied), this is
identical to today. When the cap kicks in (`safeRasterScale <
baseScale`), `ratio` grows accordingly so the outer box stays at
`naturalW * userScale` — the user-intended zoom.

The compensation transform doesn't care which scale we picked, it
only cares that bitmap CSS-px → outer CSS-px stays consistent with
the user zoom. Both before and after the cap, `outerW = renderW *
ratio = naturalW * userScale`. ✓

### Telemetry

Once-per-page log when the cap activates:

```ts
if (safeRasterScale < baseScale) {
  console.log("[zoom:rasterize-cap]", {
    pageIndex,
    pageBaseScale: baseScale,
    rasterScale: safeRasterScale,
    originalW,
    originalH,
    dpr,
  });
}
```

Use a per-page ref so we don't spam on every render — only on
mount + when `safeRasterScale` actually changes.

### Defensive `onRenderError`

Add `onRenderError={(err) => console.error("[zoom:render-error]",
{ pageIndex, err })}` to `<Page>`. If anything still slips through
(future PDF.js update changing canvas allocation behavior, or a
truly weird page size we didn't anticipate), the failure surfaces
to the dev console instead of silently blanking.

### Toolbar / annotation-layer disappearance

That's a cascading effect of the canvas heap poisoning from the
failed allocation. With FIX 1 in place no large allocations fail,
so the heap stays clean, so the toolbar should stay intact. If the
user reports it persisting after this fix lands, we'll diagnose
separately.

## Steps

1. Read `pdf-renderer.tsx` (lines 1–484) — confirm current
   `<Page scale>` wiring and the inner-wrapper compensation math.

2. Add `MAX_BITMAP_PX = 15000` and `maxRasterScaleForPage` helper
   to the top of `pdf-renderer.tsx`, near `MAX_PDF_DEVICE_PIXEL_RATIO`.

3. Inside `BaseScalePage`, store the resolved `originalSize` (72-
   DPI dims) alongside `naturalSize` (96-DPI dims) — we need the
   72-DPI dims for the cap math because the cap denominator already
   multiplies by `PDF_DPI_FACTOR`. Actually simpler: store the raw
   `originalWidth/Height` from `onLoadSuccess` directly into a
   second piece of state, or alongside `naturalSize`.

4. Compute `safeRasterScale` from `originalW/H + dpr + baseScale`
   inside `BaseScalePage`. Use `safeRasterScale` in:
   - `<Page scale={safeRasterScale * PDF_DPI_FACTOR}>`
   - `renderWidth = innerNaturalW * safeRasterScale`
   - `ratio = userScale / safeRasterScale`

5. Add the once-per-page `[zoom:rasterize-cap]` log when
   `safeRasterScale < baseScale`. Track previous logged value in
   a ref so we only log on transitions.

6. Add `onRenderError` to `<Page>` for surfacing future failures.

7. While naturals haven't loaded (`originalSize === null`), keep
   the existing shimmer-fallback path: use `baseScale` directly, no
   cap math. The cap only kicks in once we know page dims.

## Verification

- `pnpm typecheck` — green.
- `pnpm lint` — green.
- `pnpm build --filter=web` — green.
- `pnpm test` — green (unit tests don't touch this layer).
- Plan 05 REQUIRED_MARKERS — all 24 still present.
- Mental walkthrough at 1500% zoom on US-Letter: display = 15×,
  rasterization caps at ~7.1×, bitmap ≈ 15000 px (under 16384),
  CSS upscales by ~2.1× past cap. Toolbar stays intact, page
  visible (mildly soft past ~500% on letter).
- Dev console at extreme zoom: `[zoom:rasterize-cap]` appears once
  per visible page when the cap activates.

## Done

- `fix(02-28): cap rasterization bitmap to safe canvas size (Chrome 16384px limit)`
- `02-28-SUMMARY.md` with file:line citations + one-line user instruction.
- `docs(02-28): plan summary`.
- `git push origin master`.

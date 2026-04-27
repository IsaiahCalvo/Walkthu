---
phase: 02
plan: 28
id: 02-28
title: Cap rasterization bitmap to safe canvas size (Chrome 16384px limit)
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, canvas-limit, crash-fix]
provides:
  - MAX_BITMAP_PX = 15000 (conservative under Chrome's 16384 hard limit)
  - MAX_RASTER_SCALE = 8 (absolute ceiling regardless of page size)
  - maxRasterScaleForPage(originalW, originalH, dpr) helper
  - Per-page safeRasterScale = min(baseScale, capForPage)
  - [zoom:rasterize-cap] dev telemetry on cap activation
  - [zoom:render-error] surfaces future <Page> render failures
requires:
  - 02-27 (PDF_DPI_FACTOR baseline)
  - 02-26 (per-page rasterize + 1500% MAX_SCALE)
affects:
  - apps/web/src/components/viewer/pdf-renderer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
decisions:
  - Conservative cap of 15000 px (vs Chrome's 16384 hard limit) for headroom on DPR / multiplier interactions. Even MAX_RASTER_SCALE=8 keeps tiny-page bitmaps bounded.
  - Keep MAX_SCALE=15 user-visible — only the bitmap rasterization is capped. Past the rasterization ceiling, the existing CSS compensation transform `scale(ratio)` upscales the bitmap to fill the user-intended zoom box. Mild blur >~500% on US-Letter beats a blank screen + toolbar corruption.
  - Cap math operates on raw 72-DPI `originalWidth/Height` (newly stored in `originalSize` state) because the cap denominator already multiplies by `PDF_DPI_FACTOR`. Single source of truth — no double-counting.
  - `safeRasterScale` flows through `renderWidth/Height` and `ratio` so the inner CSS box matches the actual bitmap CSS-px footprint and the outer transform handles the final upscale. Math is identical to Plan 02-27 when no cap applies.
metrics:
  duration: ~10 min
  completed: 2026-04-27
---

# Phase 02 Plan 28: Cap Rasterization Bitmap Below Chrome Canvas Limit

**One-liner:** Cap the rasterization scale per page so the bitmap
never exceeds Chrome's hard 16384 px canvas limit — fixes the
1500%-zoom blank-page + toolbar-corruption crash. User-visible zoom
stays at MAX_SCALE=15; the CSS compensation transform upscales the
capped bitmap onto the full user-intended zoom box.

**Bug it fixes:** At MAX_SCALE=15 and DPR=2, US-Letter portrait
hit `612 × 20 × 2 = 24480 px` — Chrome silently fails the canvas
allocation, react-pdf returns a blank `<Page>`, and the canvas
heap poisons subsequent allocations (toolbar SVG paths corrupt).

## What changed

- `apps/web/src/components/viewer/pdf-renderer.tsx:121` —
  `const MAX_BITMAP_PX = 15000` (conservative under Chrome's
  16384 hard limit) with a 9-line doc comment explaining the
  failure mode at MAX_SCALE=15 + DPR=2.
- `apps/web/src/components/viewer/pdf-renderer.tsx:128` —
  `const MAX_RASTER_SCALE = 8` (absolute rasterization-scale cap
  regardless of page size).
- `apps/web/src/components/viewer/pdf-renderer.tsx:138-146` —
  `maxRasterScaleForPage(originalW, originalH, dpr)` helper. Solves
  `bitmapDim ≤ MAX_BITMAP_PX` against `longestEdge × PDF_DPI_FACTOR
  × dpr × scale` and floor-clamps at MAX_RASTER_SCALE.
- `apps/web/src/components/viewer/pdf-renderer.tsx:403-406` —
  new `originalSize` state in `BaseScalePage` storing raw 72-DPI
  `pageProxy.originalWidth/Height`. The cap math wants pre-DPI dims
  because its denominator re-applies `PDF_DPI_FACTOR`.
- `apps/web/src/components/viewer/pdf-renderer.tsx:411` — ref
  `lastLoggedRasterScaleRef` so cap-activation telemetry only fires
  on transitions, not on every render.
- `apps/web/src/components/viewer/pdf-renderer.tsx:417-426` — DPR
  resolution + `safeRasterScale = min(baseScale, capForPage)`.
  Falls back to plain `baseScale` until `originalSize` lands (only
  the shimmer renders during that window).
- `apps/web/src/components/viewer/pdf-renderer.tsx:430-447` —
  `useEffect` logs `[zoom:rasterize-cap]` once per transition when
  `safeRasterScale < baseScale` in dev mode.
- `apps/web/src/components/viewer/pdf-renderer.tsx:463-465` —
  `renderWidth/Height` and `ratio` now derive from
  `safeRasterScale` instead of `baseScale`. Identical numerically
  when no cap applies.
- `apps/web/src/components/viewer/pdf-renderer.tsx:524` —
  `<Page scale={safeRasterScale * PDF_DPI_FACTOR} />` (was
  `baseScale * PDF_DPI_FACTOR`).
- `apps/web/src/components/viewer/pdf-renderer.tsx:534-536` —
  `onRenderError` callback logs `[zoom:render-error]` so future
  PDF.js/canvas regressions surface to the dev console instead of
  silently blanking.
- `apps/web/src/components/viewer/pdf-renderer.tsx:586-591` —
  `onLoadSuccess` now also populates `originalSize` (raw dims)
  alongside `naturalSize` (DPI-inflated dims).

## Why it works (math)

Chrome canvas hard limit: 16384 px per side. The bitmap dim PDF.js
allocates is:

```text
bitmap_w = originalW * scale_arg * dpr
         = originalW * (rasterScale * PDF_DPI_FACTOR) * dpr
```

We want `bitmap_w ≤ MAX_BITMAP_PX = 15000`. Solving for the
longest edge:

```text
rasterScale ≤ MAX_BITMAP_PX / (longestEdge * PDF_DPI_FACTOR * dpr)
```

For US-Letter portrait (longest 792, DPR=2):
`15000 / (792 × 4/3 × 2) ≈ 7.10`. So at user zoom 15× we rasterize
at 7.10× and CSS-upscale by `15 / 7.10 ≈ 2.11×` past the cap.
Bitmap dim: `612 × 7.10 × 4/3 × 2 ≈ 11580 px` (well under 16384). ✓

For 11×17 tabloid (longest ~1224, DPR=2):
`15000 / (1224 × 4/3 × 2) ≈ 4.59`. At zoom 15× CSS-upscale ≈ 3.27×.
Bitmap: `~14988 px`. Under cap. ✓

When `baseScale` (per-page settle target) is already below the
per-page cap, `safeRasterScale === baseScale` and behavior is
identical to Plan 02-27 — no perf or quality regression on normal
zoom levels.

## Why the inner-wrapper transform stays consistent

Before (Plan 02-27):

```text
outerW  = naturalW * userScale
renderW = naturalW * baseScale
ratio   = userScale / baseScale
```

After (Plan 02-28):

```text
outerW  = naturalW * userScale                 (UNCHANGED)
renderW = naturalW * safeRasterScale           (matches actual bitmap)
ratio   = userScale / safeRasterScale          (compensates accordingly)
```

The product `renderW × ratio = naturalW × userScale = outerW` —
i.e., the bitmap (rasterized at `safeRasterScale`) lands inside an
inner CSS box of matching footprint, and the outer transform scales
that box to fill the user-intended `outerW × outerH`. When no cap
applies, the substitution is a no-op.

## Why the toolbar corruption resolves

Once the canvas heap stops experiencing failed allocations, it
stops poisoning subsequent canvas operations. The toolbar SVG
icons / annotation layer corruption was a downstream symptom of
the same root cause — fix the allocation, the cascade stops.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | PASS (shared + web + mobile, 0 errors) |
| `npm run lint` | PASS (0 errors; 2 pre-existing `<img>` warnings on heic-renderer/image-renderer — out of scope) |
| `npm run build -w @walkthrough/web` | PASS (Next 16.2.4 / Turbopack, 6/6 static pages) |
| `npm test` | PASS (7 files, 46 tests) |
| Plan 05 REQUIRED_MARKERS | 24/24 present |

Mental walkthrough at 1500% zoom on US-Letter:
- `userScale = 15`, `baseScale = 15` (post-settle), `dpr = 2`
- `maxRasterScaleForPage(612, 792, 2) = 15000 / (792 × 4/3 × 2) ≈ 7.10`
- `safeRasterScale = min(15, 7.10) = 7.10`
- `<Page scale = 7.10 × 4/3 ≈ 9.47>`
- Bitmap dim = `612 × 9.47 × 2 ≈ 11591 px` (under 16384, allocation succeeds)
- Outer CSS box = `naturalW × 15 = 612 × 4/3 × 15 ≈ 12240 CSS-px`
- Inner CSS box = `naturalW × 7.10 = 612 × 4/3 × 7.10 ≈ 5793 CSS-px`
- Compensation transform = `15 / 7.10 ≈ 2.11×` upscale
- Result: page visible (mildly soft past ~500%), toolbar intact, no blank screen.

Dev console at extreme zoom: `[zoom:rasterize-cap]` fires once per
visible page on first transition, with `pageBaseScale`,
`rasterScale`, raw dims, and DPR.

## One-line user instruction

Hard-reload the viewer (Ctrl+Shift+R) and zoom to 1500% — the page
should stay visible (mildly soft, expected) and the toolbar should
remain intact.

## Self-Check: PASSED

- File `apps/web/src/components/viewer/pdf-renderer.tsx` modified at lines 112-146 (cap helpers), 403-447 (state + telemetry), 463-465 (renderWidth/ratio derived from safeRasterScale), 524 (`<Page scale>`), 534-536 (onRenderError), 586-591 (originalSize set in onLoadSuccess). FOUND.
- Plan file `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-28-cap-rasterize-scale.md`. FOUND.
- Commit `e0a2398` (`docs(02-28): plan`). FOUND in `git log`.
- Commit `11df341` (`fix(02-28): cap rasterization bitmap to safe canvas size (Chrome 16384px limit)`). FOUND in `git log`.

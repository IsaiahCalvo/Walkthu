---
phase: 02
plan: 27
id: 02-27
title: Calibrate zoom baseline to 96 DPI (matches Drawboard "100%")
type: standard
autonomous: true
depends_on: [02-26]
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, dpi, calibration, drawboard-parity]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-27-dpi-baseline.md
    - .planning/phases/02-web-viewer-shell-format-support/02-27-SUMMARY.md
---

# Phase 02 Plan 27 — DPI Baseline (96 DPI = 100%)

User report after the Plan 02-26 follow-up bump to 1500%:

> "Drawboard only allows 1250% but they still seem to be more zoomed
>  than us. How is that even possible?"

## Diagnosis

PDF.js treats `scale=1` as **72 DPI** (PDF native). Screens are
**96+ DPI**. Our "100%" therefore renders at ~75% of physical print
size. Drawboard / Adobe / Foxit normalize to screen DPI: their
`1×` ≈ our `1.333×`. The gap explains why Drawboard's 1250% looks
bigger than our 1500%.

A US-Letter portrait at PDF native is `612 × 792` pdf-units (Plan
02-12 FIX 3 hard-coded these as the shimmer fallback). At 72 DPI that
is `612 × 792` CSS pixels = `8.5 × 11` inches. On a 96-DPI screen
that physically measures `8.5 × (72/96) = 6.375` inches wide — three
quarters of letter. Pegging the natural CSS box at 96 DPI restores
true 1:1 at 100%.

## The fix

Introduce one constant:

```ts
const PDF_DPI_FACTOR = 96 / 72; // = 4/3 ≈ 1.333
```

…and apply it inside `pdf-renderer.tsx` only. All viewer-side math
(pan-bounds, cursor anchor, fit-page, settle) consumes CSS-pixel page
sizes, so inflating `naturalW/H` is enough — the rest adapts.

### Option A (chosen) — Inflate naturals from `onLoadSuccess`

When `<Page onLoadSuccess>` fires, `pageProxy.originalWidth` is the
72-DPI logical width. Multiply by `PDF_DPI_FACTOR` before storing in
`naturalSize`. Same for height.

Then the rasterized bitmap must match the inflated CSS box, so multiply
the `<Page scale={...}>` prop by `PDF_DPI_FACTOR` too.

The `BaseScalePage` math is:

```text
outerW  = naturalW * userScale                = originalW * 4/3 * userScale
renderW = naturalW * baseScale                = originalW * 4/3 * baseScale
ratio   = userScale / baseScale               (UNCHANGED)
```

The compensation transform `scale(ratio)` is identical because both
`renderW` and `outerW` grew by `4/3`. The bitmap (rasterized at
`originalW * baseScale * 4/3` pixels) lands inside an inner CSS box of
the same width, then `scale(ratio)` maps it onto the outer
`naturalW × userScale` box. Math holds.

### Option B (rejected) — multiply the outer transform

Could do `transform: scale(s * 4/3)` on the zoom layer in
`walkthrough-viewer.tsx`. Cleaner-looking but breaks pan-bounds: the
clamp helper reads `layer.offsetWidth` (pre-transform) which would
still be 72-DPI sized, so the viewport clamp would think content is
smaller than it visually is. Option A keeps a single source of truth.

### Telemetry

Add a one-time `console.log("[zoom:dpi]", { PDF_DPI_FACTOR })` in dev
mode so the next manual test confirms the calibration applied.

## Steps

1. Add `PDF_DPI_FACTOR = 96 / 72` constant at the top of
   `apps/web/src/components/viewer/pdf-renderer.tsx` next to
   `INITIAL_BASE_SCALE`. Comment: "PDF.js native scale=1 is 72 DPI;
   screens are 96+ DPI. This factor calibrates 100% to screen-native
   size — matches Drawboard / Adobe baseline."

2. In `BaseScalePage`'s `onLoadSuccess` handler, multiply
   `p.originalWidth` and `p.originalHeight` by `PDF_DPI_FACTOR` before
   storing in `naturalSize`.

3. Where `<Page scale={baseScale}>` is rendered, multiply by
   `PDF_DPI_FACTOR` so the rasterized bitmap matches the inflated CSS
   box.

4. Add a one-time dev-only `console.log` of the constant on first
   `BaseScalePage` mount.

5. Skim `walkthrough-viewer.tsx`: confirm `MAX_SCALE = 15` stays put,
   confirm pan-bounds / cursor anchor / settle rasterize all consume
   CSS-pixel sizes (they do — `layer.offsetWidth` and per-page
   `data-page-key` offsets), so no viewer-side changes needed.

## Verification

- `pnpm typecheck` — green.
- `pnpm lint` — green.
- `pnpm build --filter=web` — green.
- `pnpm test` — green (unit tests don't touch this layer).
- Plan 05 REQUIRED_MARKERS — all 24 still present.
- Manual: open the same PDF in Drawboard at 100% and in our viewer at
  100% on the same monitor. Pages should be the same physical size on
  the screen.
- Dev console shows `[zoom:dpi] { PDF_DPI_FACTOR: 1.3333… }` once on
  first page mount.

## Done

- `feat(02-27): calibrate zoom baseline to 96 DPI (matches Drawboard "100%")`
- `02-27-SUMMARY.md` with file:line citations + one-line user
  instruction.
- `docs(02-27): plan summary`.
- `git push origin master`.

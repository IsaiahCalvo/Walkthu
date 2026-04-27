---
phase: 02
plan: 27
id: 02-27
title: DPI baseline calibration (96 DPI = "100%")
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, dpi, calibration, drawboard-parity]
provides:
  - PDF_DPI_FACTOR constant (96/72) inside pdf-renderer.tsx
  - 100% zoom now renders at screen-native physical size (matches Drawboard / Adobe)
requires:
  - 02-26 (per-page rasterize + 1500% ceiling)
affects:
  - apps/web/src/components/viewer/pdf-renderer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
decisions:
  - Inflate `naturalSize` from `onLoadSuccess` (Option A) instead of multiplying the outer-layer transform (Option B). Option A keeps a single source of truth — `layer.offsetWidth` (the input to pan-bounds clamp) is post-inflation, so cursor anchor / pan bounds / settle all adapt automatically.
metrics:
  duration: ~3 min
  completed: 2026-04-27
---

# Phase 02 Plan 27: DPI Baseline Calibration Summary

**One-liner:** Calibrate the PDF zoom baseline so "100%" renders at 96
DPI (screen-native), not 72 DPI (PDF native) — matches Drawboard /
Adobe / Foxit. One constant, two multiplications, all viewer-side math
adapts.

## What changed

- `apps/web/src/components/viewer/pdf-renderer.tsx:43` —
  `const PDF_DPI_FACTOR = 96 / 72;` (= 4/3 ≈ 1.333). 18-line
  doc-comment immediately above explaining why it exists and where
  it's applied.
- `apps/web/src/components/viewer/pdf-renderer.tsx:432` —
  `<Page scale={baseScale * PDF_DPI_FACTOR} />`. The rasterized
  bitmap dims grow by 4/3 to match the inflated CSS box.
- `apps/web/src/components/viewer/pdf-renderer.tsx:457-478` —
  `onLoadSuccess` handler now multiplies `p.originalWidth` and
  `p.originalHeight` by `PDF_DPI_FACTOR` before storing in
  `naturalSize`. Logs `[zoom:dpi] { PDF_DPI_FACTOR }` once on the
  first page mount in dev mode.

## Why it works

`BaseScalePage` has three relevant dims:

```text
outerW  = naturalW * userScale     (page CSS box)
renderW = naturalW * baseScale     (bitmap size)
ratio   = userScale / baseScale    (compensation transform)
```

After inflating `naturalW` by `4/3`:

```text
outerW  = (originalW * 4/3) * userScale
renderW = (originalW * 4/3) * baseScale       ← needs <Page scale=baseScale*4/3>
ratio   = userScale / baseScale                (UNCHANGED)
```

The compensation transform is identical because both numerator and
denominator grew by the same factor. Bitmap, inner CSS box, and outer
CSS box all grew uniformly by 4/3 — so the user sees a page that's
4/3 the size at the same nominal "100%".

`walkthrough-viewer.tsx` reads `layer.offsetWidth` (CSSOM, pre-outer-
transform) into `layerNaturalRef`. Since `outerW` already includes the
4/3 inflation, pan bounds, cursor anchor, fit-page, and settle re-
rasterize all consume the new sizes without code changes.

## Verification

| Gate | Result |
|---|---|
| `npm run typecheck` | PASS (shared + web + mobile, no errors) |
| `npm run lint` | PASS (0 errors; 2 pre-existing warnings on `<img>` in heic-renderer / image-renderer — out of scope) |
| `npm run build` | PASS (Next 16.2.4 Turbopack, 8/6 static pages) |
| `npm run -w @walkthrough/shared test` | PASS (7 files / 46 tests) |
| Plan 05 REQUIRED_MARKERS | All 24 testids present (re-grepped) |

## Deviations from Plan

None — plan executed exactly as written.

## User instruction (one line)

Open the same PDF in Drawboard and our viewer side-by-side, both at
"100%": pages should now be the same physical size on the screen
(previously ours was ~75% of Drawboard's).

## Commits

- `b1110f0` docs(02-27): plan
- `4026bbb` feat(02-27): calibrate zoom baseline to 96 DPI (matches Drawboard "100%")

## Self-Check: PASSED

- File `apps/web/src/components/viewer/pdf-renderer.tsx` — FOUND, contains `PDF_DPI_FACTOR = 96 / 72` at line 43.
- Commit `b1110f0` — FOUND in `git log`.
- Commit `4026bbb` — FOUND in `git log`.
- Plan 05 REQUIRED_MARKERS — all 24 verified present.

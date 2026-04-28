---
phase: 02
plan: 30
id: 02-30
title: Adaptive DPR + bump MAX_SCALE to 14 (1400% crisp ceiling)
type: standard
autonomous: true
depends_on: [02-29]
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, dpr, fidelity, ceiling-bump]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-30-adaptive-dpr-and-1400pct.md
    - .planning/phases/02-web-viewer-shell-format-support/02-30-SUMMARY.md
---

# Phase 02 Plan 30 — Adaptive DPR + 1400% Crisp Ceiling

## User report

> "Can I zoom in to whatever Drawboard allows? At least 1000, but
>  Drawboard allows 1250. Do we have room for any more?"

Plan 02-29 capped `MAX_SCALE` at 7 (700%) so every zoom level inside
the cap stayed bitmap-crisp under Chrome's 16384 px canvas limit.
Drawboard's 1250% ≈ our 933% post-Plan 02-27 DPI baseline — we were
already 25% short of Drawboard, and asked for "any more."

## The headroom

The bitmap dimension we hand to Chrome is:

```text
bitmap_w = originalW × pageBaseScale × PDF_DPI_FACTOR × dpr
```

With Plan 02-29's `MAX_SCALE = 7`, `PDF_DPI_FACTOR = 4/3`, and a
constant `dpr = min(window.devicePixelRatio, 2)` cap, US-Letter
portrait (`originalW = 612`) tops out at:

```text
612 × 7 × 4/3 × 2 ≈ 11424 px   (under 16384 ✓)
```

There's slack on the bitmap (≈ 4960 px to 16384). Plan 02-29 spent
that slack on raw resolution (DPR=2 always). We can re-spend it on
zoom range by *adapting* DPR.

## The fix — adaptive DPR

Below `pageBaseScale = 7`, keep DPR=2 (or device value if lower).
At/above `pageBaseScale = 7`, drop DPR to 1.

```ts
const ADAPTIVE_DPR_THRESHOLD = 7; // pageBaseScale below this → HiDPI
const dpr = pageBaseScale < ADAPTIVE_DPR_THRESHOLD
  ? Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)
  : 1;
```

Bitmap math at the new ceiling:

```text
At pageBaseScale = 7  (DPR = 2):
  bitmap_w = 612 × 7  × 4/3 × 2 ≈ 11424 px  (crisp, sub-16384 ✓)

At pageBaseScale = 14 (DPR = 1):
  bitmap_w = 612 × 14 × 4/3 × 1 ≈ 11424 px  (crisp, sub-16384 ✓)
```

The bitmap pixel count at the ceiling is *identical* — we just
trade DPR multiplier for base-scale multiplier. Both branches stay
under 16384 with comfortable headroom.

## Threshold transition behavior

At exactly `pageBaseScale = 7` the function flips from DPR=2 to
DPR=1. The bitmap halves in pixel count at the exact threshold:

- `7×, DPR=2` → bitmap 11424 px
- `7×+ε, DPR=1` → bitmap ≈ 5712 px → grows linearly with scale,
  reaching 11424 px at 14× again.

Visually: at 7× DPR=2 each rendered bitmap pixel maps to *two*
screen sub-pixels (HiDPI sharpness). At 7×+ε DPR=1 each rendered
bitmap pixel maps to *one* screen pixel — still 1:1, no upscaling
artifact, just no sub-pixel oversampling. Text antialiasing remains
sharp because we're rasterizing the page at base-scale 7+ which is
already 7× the natural resolution.

The trade-off only matters if the user pauses precisely at zoom 7×.
That's unlikely (settles are debounced, users don't park on exact
breakpoints), and even if they do, the result is "fine" not
"broken."

## Cap formula stays the same

Plan 02-28's `safeRasterScale = min(pageBaseScale, capForPage)`
still applies. The denominator's `dpr` becomes adaptive too — at
pageBaseScale ≥ 7 the cap denominator drops by 2×, so the per-page
ceiling RISES, which is exactly what we want for the higher zoom
range.

```ts
const dpr = pageBaseScale < ADAPTIVE_DPR_THRESHOLD
  ? Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)
  : 1;

const safeRasterScale = originalSize
  ? Math.min(
      pageBaseScale,
      maxRasterScaleForPage(originalSize.width, originalSize.height, dpr),
    )
  : pageBaseScale;
```

The `<Page devicePixelRatio={...}>` prop must use the SAME adaptive
`dpr` so PDF.js rasterizes at the matching pixel count.

## Bump MAX_SCALE to 14

`apps/web/src/components/viewer/walkthrough-viewer.tsx:36` —
`MAX_SCALE = 7` → `MAX_SCALE = 14`. Update the comment block to
reflect the adaptive-DPR rationale. Zoom controls already display
`Math.round(scale * 100) + "%"` with no upper cap, so the user sees
"100%" through "1400%" naturally.

1400% ≈ 1.5× Drawboard's 1250% ceiling — comfortable headroom.

## Telemetry

Log `[zoom:dpr]` once per page when crossing the threshold. Keep
side-effect-free in production:

```ts
useEffect(() => {
  if (process.env.NODE_ENV !== "production" && /* dpr changed */) {
    console.log("[zoom:dpr]", { pageBaseScale, dpr, threshold: ADAPTIVE_DPR_THRESHOLD });
  }
}, [/* dpr, pageBaseScale */]);
```

## Tasks

### Task 1 — Plan doc
This file. Commit: `docs(02-30): plan`.

### Task 2 — Implement adaptive DPR + bump MAX_SCALE
Tightly coupled — single commit:
`feat(02-30): adaptive DPR + MAX_SCALE 7 → 14 (1400% crisp ceiling)`

Files:
- `apps/web/src/components/viewer/pdf-renderer.tsx`
  - Add `const ADAPTIVE_DPR_THRESHOLD = 7;` near `MAX_RASTER_SCALE`.
  - In `BaseScalePage`, compute `dpr` adaptively from `baseScale`.
  - Use the adaptive `dpr` BOTH in the cap math AND in the
    `<Page devicePixelRatio={...}>` prop.
  - Add `[zoom:dpr]` telemetry on transition (per-page ref to log
    only on actual flips).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx`
  - `MAX_SCALE = 7` → `MAX_SCALE = 14`.
  - Update doc comment to explain the adaptive-DPR rationale (was
    "fidelity edge under 16384 with DPR=2"; now "fidelity edge with
    adaptive DPR — DPR=2 below 7×, DPR=1 above, bitmap stays
    constant ≈ 11424 px through 14×").

### Task 3 — Wrap-up
1. `npm run typecheck`, `npm run lint`, `npm run build -w @walkthrough/web`,
   `npm test` — all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present.
3. Mental walkthrough: 1× to 7× → DPR=2, bitmaps 4–11k px, crisp.
   Crosses 7× → DPR drops to 1, bitmap stays under 16384 px through 14×.
   Zoom controls show "100%" through "1400%". Past 14× user can't go.
4. Write `02-30-SUMMARY.md` with file:line citations + one-line
   user instruction.
5. `docs(02-30): plan summary`.
6. `git push origin master`.

## Verification

| Gate | Expected |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS (pre-existing `<img>` warnings on heic/image-renderer remain — out of scope) |
| `npm run build -w @walkthrough/web` | PASS |
| `npm test` | PASS |
| Plan 05 REQUIRED_MARKERS | 24/24 present |
| Mental walkthrough at 1400% | bitmap ≈ 11424 px (under 16384), page crisp, toolbar intact |

## Done

- `docs(02-30): plan`
- `feat(02-30): adaptive DPR + MAX_SCALE 7 → 14 (1400% crisp ceiling)`
- `02-30-SUMMARY.md`
- `docs(02-30): plan summary`
- `git push origin master`

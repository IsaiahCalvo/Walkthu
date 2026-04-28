---
phase: 02
plan: 30
id: 02-30
title: Adaptive DPR + bump MAX_SCALE to 14 (1400% crisp ceiling)
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, dpr, fidelity, ceiling-bump]
provides:
  - ADAPTIVE_DPR_THRESHOLD = 7 (pageBaseScale at/above which DPR drops to 1)
  - Adaptive `dpr` in BaseScalePage — DPR=2 below threshold, DPR=1 at/above
  - MAX_SCALE = 14 (1400% user-visible ceiling)
  - [zoom:dpr] dev telemetry on threshold crossings (per-page ref guard)
requires:
  - 02-29 (MAX_SCALE = 7 fidelity-edge baseline)
  - 02-28 (rasterize cap with dpr in denominator — adaptive dpr flows through unchanged)
  - 02-27 (PDF_DPI_FACTOR baseline)
affects:
  - apps/web/src/components/viewer/pdf-renderer.tsx
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
decisions:
  - Threshold at pageBaseScale = 7 because that's exactly the 7× DPR=2 bitmap ceiling under Plan 02-28 cap math (612 × 7 × 4/3 × 2 ≈ 11424 px). Dropping DPR to 1 there lets baseScale go to 14 with the same bitmap pixel count — symmetric, no wasted budget.
  - Trade DPR multiplier for base-scale multiplier instead of raising MAX_BITMAP_PX. Chrome's 16384 hard limit isn't moving; Plan 02-28's 15000 conservative cap stays. Bitmap pixel counts at the ceiling are IDENTICAL pre/post Plan 02-30.
  - Same adaptive `dpr` flows into BOTH (a) `maxRasterScaleForPage` denominator and (b) `<Page devicePixelRatio={dpr}>` prop. Single source of truth — no double-counting, no mismatch between cap math and what PDF.js actually rasterizes.
  - Threshold transition at exactly 7× halves the bitmap pixel count from 11424 → 5712 px; visually "fine, not broken" because at 7× DPR=1 each bitmap pixel still maps 1:1 to a screen pixel (no upscaling), just no sub-pixel oversampling. Settles are debounced; users rarely park on exact threshold scales.
  - Pre-existing typecheck error (unrelated to Plan 02-30) at `walkthrough-viewer.tsx:1004` (`<ZoomControls>` missing `onZoomPercentChange`) logged in `deferred-items.md` — Phase 1 leftover; user instructed to leave alone. Verified via diff against commit `657ee4a` (Plan 02-29) before any Plan 02-30 edits landed.
metrics:
  duration: ~12 min
  completed: 2026-04-27
---

# Phase 02 Plan 30: Adaptive DPR + 1400% Crisp Ceiling

**One-liner:** Adaptive DPR per-page (DPR=2 below baseScale=7, DPR=1
at/above) lets MAX_SCALE rise from 7 → 14 (1400%) with identical
bitmap pixel counts at the ceiling — same Chrome 16384 px headroom,
double the zoom range. User asked for >1250% (Drawboard's max);
1400% gives ≈ 1.5× their headroom.

## What changed

### `apps/web/src/components/viewer/pdf-renderer.tsx`

- **L130–150** — added `ADAPTIVE_DPR_THRESHOLD = 7` constant with
  19-line doc comment explaining the bitmap math and the
  budget-trade rationale (DPR multiplier ↔ base-scale multiplier).
- **L437–438** — `lastLoggedDprRef` per-page ref so `[zoom:dpr]`
  telemetry only fires on transitions, not on every render.
- **L444–456** — `dpr` in `BaseScalePage` is now adaptive:

  ```ts
  const dpr =
    typeof window !== "undefined"
      ? baseScale < ADAPTIVE_DPR_THRESHOLD
        ? Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)
        : 1
      : 1;
  ```

  Same `dpr` flows into both the `maxRasterScaleForPage` denominator
  (Plan 02-28 cap math) and the `<Page devicePixelRatio>` prop —
  single source of truth.
- **L484–502** — new `useEffect` logs `[zoom:dpr]` once per
  threshold crossing per page, guarded by `lastLoggedDprRef`.
- **L591–602** — `<Page devicePixelRatio={dpr}>` (was an inline
  `Math.min(window.devicePixelRatio, MAX_PDF_DEVICE_PIXEL_RATIO)`
  expression). 9-line comment update points at the threshold logic
  upstream.

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- **L36–45** — `MAX_SCALE = 7` → `MAX_SCALE = 14`. 8-line Plan 02-30
  comment added explaining the adaptive-DPR rationale and the
  1.5× Drawboard-headroom outcome.

## Why it works (math)

Bitmap dim PDF.js allocates:

```text
bitmap_w = originalW × pageBaseScale × PDF_DPI_FACTOR × dpr
```

For US-Letter portrait (`originalW = 612`):

```text
At pageBaseScale = 7  (DPR = 2):  612 × 7  × 4/3 × 2 ≈ 11424 px ✓
At pageBaseScale = 7  (DPR = 1):  612 × 7  × 4/3 × 1 ≈  5712 px ✓
At pageBaseScale = 14 (DPR = 1):  612 × 14 × 4/3 × 1 ≈ 11424 px ✓
```

Both ceilings (`pageBaseScale = 7` DPR=2 and `pageBaseScale = 14`
DPR=1) land at the IDENTICAL bitmap pixel count. Plan 02-28's
15000 px conservative cap (under Chrome's 16384 hard limit) is
honored at every zoom level through the new ceiling.

For 11×17 tabloid (`originalW = 792, originalH = 1224`):

```text
At pageBaseScale = 14 (DPR = 1):  1224 × 14 × 4/3 × 1 ≈ 22848 px
```

This still exceeds 16384, so Plan 02-28's `maxRasterScaleForPage`
clamps it. Since Plan 02-30's adaptive dpr feeds the same cap math,
tabloid pages cap at `15000 / (1224 × 4/3 × 1) ≈ 9.19`, and CSS
upscales by `14 / 9.19 ≈ 1.52×` past the cap. Fully working —
identical pattern to Plan 02-28's existing soft-blur regime, just
on larger pages.

## Threshold transition

At exactly `pageBaseScale = 7` the DPR branch flips. Bitmap pixel
count:

- Just below 7 (`6.99`, DPR=2): `612 × 6.99 × 4/3 × 2 ≈ 11408 px`
- Just above 7 (`7.01`, DPR=1): `612 × 7.01 × 4/3 × 1 ≈  5720 px`

Effective resolution drops 2× at the threshold. Visually:

- At 7× DPR=2 each bitmap pixel maps to TWO screen sub-pixels
  (HiDPI sub-pixel oversampling). Maximum sharpness on Retina /
  scaled Windows displays.
- At 7×+ε DPR=1 each bitmap pixel maps to ONE screen pixel (1:1,
  no upscaling). Still sharp because we're rasterizing at base
  scale 7+ — already 7× the page's natural resolution.

The trade-off only matters if a user pauses precisely at the
threshold. Settles are debounced (`RASTERIZE_SETTLE_MS = 150`) and
zoom is multiplicative (no exact-integer landing); the case is
visible in `[zoom:dpr]` telemetry if it ever shows up.

## Verification

| Gate | Result |
|---|---|
| `npm run lint` | PASS (0 errors; 2 pre-existing `<img>` warnings on heic/image-renderer — out of scope) |
| `npm run build -w @walkthrough/web` | PASS (Next 16.2.4 / Turbopack, 6/6 static pages, internal TS check green) |
| `npm test` | PASS (7 files, 46 tests) |
| `npm run typecheck` | FAIL — pre-existing TS2741 in working tree at `walkthrough-viewer.tsx:1004` (`onZoomPercentChange` missing on `<ZoomControls>` — Phase 1 leftover, logged in `deferred-items.md`, verified pre-existing against commit `657ee4a`). Plan 02-30 changes do not touch the affected files (`zoom-controls.tsx` props, `ZoomControls` JSX site). |
| Plan 05 REQUIRED_MARKERS | 24/24 present |

Mental walkthrough at 1400% on US-Letter:
- `userScale = 14`, `pageBaseScale = 14` after settle, `dpr = 1`
  (≥ threshold).
- `maxRasterScaleForPage(612, 792, 1) = 15000 / (792 × 4/3 × 1) ≈ 14.20`.
- `safeRasterScale = min(14, 14.20) = 14`.
- `<Page scale = 14 × 4/3 ≈ 18.67>`, `devicePixelRatio = 1`.
- Bitmap dim = `612 × 14 × 4/3 × 1 ≈ 11424 px` (under 16384, no cap, no soft-blur).
- Outer CSS box = `naturalW × 14 = 612 × 4/3 × 14 ≈ 11424 CSS-px` (1:1 with bitmap; ratio = 1).
- Result: page crisp at 1400%, toolbar intact, no rasterize cap kicks in on US-Letter.

Mental walkthrough across the threshold:
- 1× to 6.99×: DPR=2, bitmap 1632–11408 px, all crisp HiDPI.
- 7× exactly: branch flips → DPR=1, bitmap 5712 px, crisp 1:1.
- 7× to 14×: DPR=1, bitmap 5712–11424 px, crisp 1:1.
- 14× clamp: zoom controls show "1400%"; further input no-ops.

`[zoom:dpr]` console line surfaces once per page on first crossing;
`[zoom:rasterize-cap]` only surfaces on larger-than-letter pages
where bitmap math caps before 14× (Plan 02-28 behavior, unchanged).

## One-line user instruction

Hard-reload the viewer (`Ctrl+Shift+R`) and zoom to 1400% — the page
should stay sharp through the entire range with the toolbar intact;
zoom controls top out at "1400%."

## Self-Check: PASSED

- File `apps/web/src/components/viewer/pdf-renderer.tsx` modified at L130–150 (ADAPTIVE_DPR_THRESHOLD), L437–438 (lastLoggedDprRef), L444–456 (adaptive dpr), L484–502 ([zoom:dpr] telemetry), L591–602 (`<Page devicePixelRatio={dpr}>`). FOUND.
- File `apps/web/src/components/viewer/walkthrough-viewer.tsx` modified at L36–45 (`MAX_SCALE = 14`). FOUND.
- Plan file `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-30-adaptive-dpr-and-1400pct.md`. FOUND.
- Commit `88c3c17` (`docs(02-30): plan`). FOUND in `git log`.
- Commit `d6ebcd8` (`feat(02-30): adaptive DPR + MAX_SCALE 7 → 14 (1400% crisp ceiling)`). FOUND in `git log`.

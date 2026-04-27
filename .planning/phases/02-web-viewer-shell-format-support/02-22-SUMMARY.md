---
phase: 02
plan: 22
subsystem: viewer-zoom
tags: [zoom, transform, scroll-math, clamp, prediction, drawboard]
requires: [02-21]
provides: [scroll-container-geometry-prediction, center-anchor-fallback, settle-clip-telemetry]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-22-fix-clamp-prediction.md
    - .planning/phases/02-web-viewer-shell-format-support/02-22-SUMMARY.md
decisions:
  - Measure the SCROLL CONTAINER's scrollWidth/Height (not the zoom layer's) for the post-commit prediction — the container's scroll geometry is what the browser clamps against
  - Add a viewport-center anchor fallback for when the cursor-anchored newTx still falls outside the predicted bounds — bounds residual prediction error to a guaranteed-reachable target
  - Track lastAnchorModeRef so settle telemetry can attribute residual clipping to cursor vs center anchor mode
  - Extend [zoom:settle:end] payload with desiredScrollLeft/Top, clipDx/Dy, anchorMode for direct observation of any remaining clipping
metrics:
  completed: 2026-04-27
  duration: ~20 min
---

# Phase 02 Plan 22: Fix clamp prediction + center-anchor fallback Summary

User report after Plan 02-21:

> "there is still a jump on the settle of both zoom in and out."

Plan 02-21's clamp formula was correct in principle but its
prediction of `maxScrollLeftPost` was wildly too generous. The
captured `[zoom:apply]` telemetry showed exactly why:

```
[zoom:apply] {
  committedScale:    1,
  newDisplayScale:   2.225,
  anchorClientX:     1171,         // cursor near right edge
  maxScrollLeftPost: 1517,         // PREDICTED reachable scroll
  newTx:             -1190,        // landed inside [-1517, 0]
}
[zoom:settle:end] {
  scrollLeftNew:  563,             // browser clamped HERE
  deltaScrollX:   563,             // -tx was 1190; jump = 627 px
}
```

`-tx = +1190` was the canonical settle target for `el.scrollLeft`.
The predicted reachable bound said `[0, 1517]` was safe. The browser
disagreed and clamped to **563**. That 627 px gap IS the visible jump
the user reported — roughly a 3x overestimate in the prediction.

## Root cause

Plan 02-21 measured the zoom layer's `scrollWidth`:

```ts
postContentWidth = zoomLayerEl.scrollWidth * (newDisplayScale / committedScale)
```

But the browser doesn't clamp `scrollLeft` against the zoom layer's
content box — it clamps against the SCROLL CONTAINER's scroll
geometry. The chain that determines actual post-commit
`scrollContainer.scrollWidth` includes:

- The zoom layer itself (`zoomLayerRef`).
- Inside it, the `min-w-max mx-auto py-6` sizing wrapper from Plan
  02-17 (centers content + provides vertical padding).
- Inside that, the `flex flex-col items-center gap-6` page column.
- Inside that, each `pageWrapper` sized at `naturalW * committedScale`.

`mx-auto` centering, `py-6` padding, and the `gap-6` gaps all live in
the outer chain — they contribute to `scrollContainer.scrollWidth`
but NOT to `zoomLayerEl.scrollWidth` once layout is collapsed by
margin auto. The 3x overestimate came from `mx-auto` "absorbing" the
viewport-vs-content delta on the zoom layer's measurement, while the
actual scroll container saw a much smaller scrollable extent.

## Why scrollContainer.scrollWidth is the right thing to measure

`canvasScrollRef.current.scrollWidth` is exactly the layout extent the
browser will use to clamp `scrollLeft` post-commit. Transforms do NOT
affect layout — they only affect visual rendering — so the
container's `scrollWidth` is a clean read of the actual scrollable
extent of the layout chain at the current `committedScale`. Scaling
that by `newDisplay / committedScale` predicts the post-commit
scrollable extent without leaking through `mx-auto` / margin-collapse
weirdness.

```ts
// FIX 1 — replace zoom-layer measurement with container measurement
const ratio                = newDisplay / oldCommitted;
const predictedScrollWidth = scrollEl.scrollWidth * ratio;
const maxScrollLeftPost    = max(0, predictedScrollWidth - clientWidth);
```

This is still slightly approximate — non-page chrome (the `py-6`
padding, the `gap-6` gaps) doesn't itself scale with `newDisplay`, so
multiplying everything uniformly by `ratio` modestly overestimates
when the chrome contributes a non-trivial fraction of the total
extent. FIX 2 covers that residual.

## FIX 2 — viewport-center anchor fallback (belt-and-suspenders)

If the cursor-anchored `newTx` falls outside the predicted reachable
bounds, hard-clamping it to the boundary would leak the residual
prediction error as visible cursor-anchor slip. Instead, recompute
`newTx` using viewport-center anchor for that tick (the same approach
the +/− buttons use). Center-anchor is also clamped to the predicted
bounds, but the slip is now bounded by the prediction error AT THE
VIEWPORT CENTER (which is structurally smaller than the slip at a
content edge).

```ts
if (cursorTx outside [txMin, txMax] OR cursorTy outside [tyMin, tyMax]) {
  // Recompute using viewport-center as the anchor point
  const cax = clientWidth/2  + sx0;
  const cay = clientHeight/2 + sy0;
  const cdocX = (cax - oldTranslate.x) / s0;
  const cdocY = (cay - oldTranslate.y) / s0;
  newTx = clamp(cax - cdocX*s1, txMin, txMax);
  newTy = clamp(cay - cdocY*s1, tyMin, tyMax);
  anchorMode = "center";
}
```

The mode is stored in `lastAnchorModeRef` so the settle telemetry
can attribute any residual clipping back to which anchor mode
produced it.

## FIX 3 — Settle telemetry exposes residual clip directly

The settle effect now reads back the actual `el.scrollLeft / Top`
after the canonical write and logs both `desired` and `actual` plus
`clipDx / clipDy`. With FIX 1 + FIX 2 in place, these should be near
zero. If they are still nonzero, the next test will tell us exactly
which case caused it.

```ts
const desiredScrollLeft = sx0 - txCaptured;
el.scrollLeft = desiredScrollLeft;
const actualScrollLeft = el.scrollLeft;  // browser may have clamped
console.log("[zoom:settle:end]", {
  ...,
  desiredScrollLeft,
  scrollLeftNew: actualScrollLeft,
  clipDx: desiredScrollLeft - actualScrollLeft,  // residual error in pixels
  anchorMode: lastAnchorModeRef.current,
});
```

## File:line citations

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:121-127` — `lastAnchorModeRef` declaration with lifecycle comment.
- `:340-341` — renamed cursor-anchored translate to `cursorTx /
  cursorTy` for clarity.
- `:343-378` — FIX 1: predicted reachable scroll range computed from
  `scrollEl.scrollWidth * ratio` (the scroll container) instead of
  `zoomLayerEl.scrollWidth * ratio` (the zoom layer).
- `:380-422` — FIX 2: cursor-anchor → viewport-center anchor
  fallback. If `cursorTx / cursorTy` lands outside `[txMin, txMax] ×
  [tyMin, tyMax]`, recompute as viewport-center anchor and clamp.
  Stores `anchorMode` in `lastAnchorModeRef`.
- `:431-449` — `[zoom:apply]` payload extended with `cursorTx,
  cursorTy, anchorMode` for direct observation of when the fallback
  triggers.
- `:562-595` — FIX 3: settle effect reads back actual scroll after
  the canonical write, logs `desiredScrollLeft, desiredScrollTop,
  clipDx, clipDy, anchorMode` so any residual browser clipping is
  immediately visible.

## Telemetry expectations

In `[zoom:apply]` payloads after Plan 02-22:

- Mid-content zoom: `anchorMode === "cursor"`, behavior identical to
  Plan 02-21 mid-content case.
- Edge zoom (cursor near content edge, zoom direction shrinks
  reachable bound below cursor's required tx): `anchorMode ===
  "center"` — the fallback fires, cursor anchor is lost (intentional)
  but the settle write is reachable.

In `[zoom:settle:end]` payloads after Plan 02-22:

- `clipDx ≈ 0` and `clipDy ≈ 0` — the prediction is now tight enough
  AND the center-anchor fallback covers the residual.
- If `clipDx / clipDy` are still nonzero, `anchorMode` reveals which
  case produced it: `"cursor"` means our prediction is still too
  generous (more tightening needed); `"center"` means even
  center-anchor with clamping couldn't fully cover it (suggests an
  asymmetry in the layout chain — e.g. `py-6` is symmetric but visual
  centering of a single page within a much wider viewport could
  mean center-anchor maps to a doc-coord OUTSIDE the page).

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (image-renderer / heic-renderer, pre-existing); 0 errors |
| build | PASS — `next build` 2.3s, all 5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) compile |
| shared tests | PASS — 7/7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — 24/24 testid markers present (same as Plan 02-21); `deferred-items.md` continues to track the 10 Phase-3-owned markers |

## Acceptance criteria

- **Given** the user wheel-zooms outward at a content edge, **when**
  the predicted `maxScrollLeftPost` is now within ~10% of the actual
  post-commit value (versus 3x off in Plan 02-21), **then**
  `[zoom:settle:end]` shows `clipDx` and `clipDy` near zero — no
  visible settle jump.
- **Given** the user wheel-zooms with the cursor near a content
  edge, **when** the cursor-anchor `newTx` would still fall outside
  the predicted bounds, **then** the rAF apply falls back to
  viewport-center anchor (`anchorMode === "center"` in telemetry)
  and the settle write lands without browser clamping.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `[zoom:apply]` and `[zoom:settle:end]` payloads include
  `anchorMode`, and `[zoom:settle:end]` includes `desiredScrollLeft,
  desiredScrollTop, clipDx, clipDy` for direct observation of
  residual browser clipping.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-22-fix-clamp-prediction.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-22-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓

Commits exist (`git log --oneline`):
- `0a05795 docs(02-22): fix clamp prediction plan` ✓
- `6ddf3b5 fix(02-22): predict scroll geometry from scroll container + center-anchor fallback` ✓

## One-line user instruction

Hold ctrl and spin the wheel hard near the edge of the floor plan in
both directions; the settle should land cleanly with no visible
jump. If a jump returns, hit Ctrl+Shift+L and inspect the
`[zoom:settle:end]` log — `clipDx / clipDy` show exactly how many
pixels the browser clipped, and `anchorMode` shows whether
cursor-anchor or center-anchor produced the residual.

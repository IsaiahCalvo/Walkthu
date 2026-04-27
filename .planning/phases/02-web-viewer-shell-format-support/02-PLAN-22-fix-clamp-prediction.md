---
id: 02-22
phase: 02
plan: 22
title: Fix clamp prediction — measure scroll container, fall back to viewport-center anchor
type: fix
autonomous: true
depends_on: [02-21]
requirements: []
---

# Plan 02-22 — Fix clamp prediction + center-anchor fallback

## Objective

Plan 02-21 added a `tx/ty` clamp during the rAF wheel-apply step so that
the canonical settle write `el.scrollLeft = sx0 - tx` would always land
inside `[0, maxScrollLeftPost]` and the browser would never silently
clamp the post-commit scroll. The user reports the settle jump is STILL
visible:

> "there is still a jump on the settle of both zoom in and out."

The Plan 02-21 telemetry confirms the residual cause exactly:

- Settle math IS correct: `deltaScrollX === -tx` exactly, so the write
  itself is canonical.
- BUT the rAF clamp's predicted `maxScrollLeftPost` is wildly too
  generous. One captured payload:
  - `committedScale = 1`, `displayScale = 2.225`,
    `ANCHOR cursor at clientX = 1171`
  - predicted `maxScrollLeftPost = 1517`
  - `tx` allowed to grow to `-1190` (within the predicted clamp range
    `[-1517, 0]`)
  - Settle target `scrollLeft = sx0 - tx = 0 - (-1190) = 1190`. Browser
    clamped to **563**. Visible jump = 627 px.
- So the actual post-commit `maxScrollLeftPost` was ~563, but the
  predict formula said 1517 — roughly a 3x overestimate.

### Root cause of the bad prediction

Plan 02-21 measured the zoom layer's `scrollWidth` and scaled it:

```ts
postContentWidth = zoomLayerEl.scrollWidth * (newDisplayScale / committedScale)
maxScrollLeftPost = max(0, postContentWidth - el.clientWidth)
```

`zoomLayerEl.scrollWidth` measures the zoom layer's CONTENT layout box.
But the actual SCROLL CONTAINER's scrollable extent is what governs the
browser-clamped `scrollLeft` post-commit. The zoom layer might have
padding; the `min-w-max mx-auto py-6` sizing wrapper from Plan 02-17 has
its own dimensions; `mx-auto` centering on page wrappers contributes
margin-collapse weirdness. The browser's actual
`scrollContainer.scrollWidth` post-commit is determined by the OUTER
layout chain, not the zoom layer alone.

## Fixes

### FIX 1 — Measure the scroll container, not the zoom layer

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

In the rAF apply handler, replace the zoom-layer measurement with the
scroll container itself:

```ts
const el = canvasScrollRef.current;
if (!el) return;

// Current scrollable extent. Transforms do NOT affect layout, so this
// is the actual layout box of all children — including the sizing
// wrapper, padding, and gaps that the zoom-layer scrollWidth misses.
const currentScrollWidth = el.scrollWidth;
const currentScrollHeight = el.scrollHeight;

// Predict the post-commit scrollable extent. The pageWrappers will
// resize from `naturalW * committedScale` → `naturalW * newDisplayScale`.
// Everything else (gaps, padding, sizing wrapper) is constant. Page
// content dominates, so scale by the ratio. Using the container's own
// scrollWidth gives a tighter prediction than the zoom-layer's, because
// it includes the outer padding/gaps in the same scroll space the
// browser will clamp against.
const ratio = newDisplay / oldCommitted;
const predictedScrollWidth = currentScrollWidth * ratio;
const predictedScrollHeight = currentScrollHeight * ratio;
const maxScrollLeftPost = Math.max(0, predictedScrollWidth - el.clientWidth);
const maxScrollTopPost  = Math.max(0, predictedScrollHeight - el.clientHeight);
```

This may STILL be slightly off because the container's `scrollWidth`
includes constant non-scaling chrome (padding, etc.) which doesn't
scale linearly with `committedScale → newDisplay`. To handle that, FIX
2 falls back to viewport-center anchor when the cursor anchor would
require unreachable scroll.

### FIX 2 — Belt-and-suspenders: viewport-center anchor fallback

If the cursor-anchor `newTx` falls outside `[sx0 - maxScrollLeftPost,
sx0]`, instead of clamping to the boundary (which loses the cursor
anchor and exposes the prediction error), recompute `newTx` using
**viewport-center anchor** for this tick. The +/− buttons already use
viewport-center; falling back to it during wheel ticks at scale
boundaries gives a smooth experience without anchor weirdness when the
cursor would walk off the doc anyway.

In the rAF apply handler:

```ts
// Compute cursor-anchored newTx, newTy as before.
const cursorTx = ax - docX * s1;
const cursorTy = ay - docY * s1;

const txMin = sx0 - maxScrollLeftPost;
const txMax = sx0;
const tyMin = sy0 - maxScrollTopPost;
const tyMax = sy0;

let newTx = cursorTx;
let newTy = cursorTy;
let anchorMode: "cursor" | "center" = "cursor";

if (cursorTx < txMin || cursorTx > txMax || cursorTy < tyMin || cursorTy > tyMax) {
  // Cursor anchor would require unreachable scroll. Fall back to
  // viewport center for this tick.
  const centerCx = scrollEl.clientWidth / 2;
  const centerCy = scrollEl.clientHeight / 2;
  // Recompute as viewport-center anchor, using SAME math as cursor
  // anchor but with a different ax/ay.
  const cax = centerCx + sx0;
  const cay = centerCy + sy0;
  const cdocX = (cax - oldTranslate.x) / s0;
  const cdocY = (cay - oldTranslate.y) / s0;
  newTx = cax - cdocX * s1;
  newTy = cay - cdocY * s1;
  anchorMode = "center";
  // Clamp the center-anchored values too — center anchor on a tall
  // document can also exceed the predicted bounds.
  newTx = clamp(newTx, txMin, txMax);
  newTy = clamp(newTy, tyMin, tyMax);
}
```

Track `lastAnchorModeRef` in a ref so the settle handler can include
`anchorMode` in the `[zoom:settle:end]` log, and add `anchorMode` to
the `[zoom:apply]` payload too so we can see when the fallback
triggers during interaction.

### FIX 3 — Settle math: accept browser clamp as ground truth

In the settle commit, after `flushSync`, after writing scroll, log
both the desired and actual scroll positions so we can directly
observe the residual clip:

```ts
el.scrollLeft = sx0 - tx;
el.scrollTop = sy0 - ty;

// Browser may have clamped scrollLeft/Top to the actual reachable
// range. Read back the actual values; if they differ from desired,
// `clipDx / clipDy` directly show how much the browser clipped.
const actualScrollLeft = el.scrollLeft;
const actualScrollTop = el.scrollTop;
const desiredScrollLeft = sx0 - tx;
const desiredScrollTop = sy0 - ty;
console.log("[zoom:settle:end]", {
  committedScaleNew: newCommitted,
  scrollLeftNew: actualScrollLeft,
  scrollTopNew: actualScrollTop,
  deltaScrollX: actualScrollLeft - sx0,
  deltaScrollY: actualScrollTop - sy0,
  desiredScrollLeft,
  desiredScrollTop,
  clipDx: desiredScrollLeft - actualScrollLeft,
  clipDy: desiredScrollTop - actualScrollTop,
  anchorMode: lastAnchorModeRef.current,
});
```

`clipDx` and `clipDy` directly show how much the browser clipped the
scroll. With FIX 1 + FIX 2 in place, these should be near zero. If
they're still large, telemetry will tell us exactly which case
(cursor anchor vs center anchor) and by how much.

## Tasks

### Task 1 — Plan doc (this file)

Commit: `docs(02-22): fix clamp prediction plan`

### Task 2 — Implement FIX 1, FIX 2, FIX 3 together

Single commit since the three fixes are tightly coupled — FIX 1
tightens the predicted bound, FIX 2 stops cursor-anchor from leaking
the residual prediction error, FIX 3 lets us observe whether the
combination works.

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

1. Replace zoom-layer scrollWidth/Height measurement with scroll
   container measurement (FIX 1).
2. Add `lastAnchorModeRef = useRef<"cursor" | "center">("cursor")`.
3. Add the cursor-anchor → center-anchor fallback inside the rAF
   apply (FIX 2). Store the resulting mode in `lastAnchorModeRef`.
4. Extend the `[zoom:apply]` payload to include `anchorMode`.
5. Extend the `[zoom:settle:end]` payload with `desiredScrollLeft,
   desiredScrollTop, clipDx, clipDy, anchorMode` (FIX 3).

Commit: `fix(02-22): predict scroll geometry from scroll container + center-anchor fallback`

### Task 3 — Verify + summary

1. Run typecheck (`tsc --noEmit`), lint (`next lint`), build
   (`next build`), shared tests (vitest in `packages/shared`) — all
   green.
2. Plan 05 REQUIRED_MARKERS — same 24 testid-bearing files / 38
   occurrences as Plan 02-21. `deferred-items.md` continues to track
   the 10 Phase-3-owned markers.
3. Write `02-22-SUMMARY.md` containing:
   - The diagnosis from Plan 02-21's telemetry showing the 3x
     overestimate (predicted 1517 vs actual ~563, jump 627 px).
   - Why `scrollContainer.scrollWidth` is the right thing to measure.
   - The center-anchor fallback as belt-and-suspenders against
     residual prediction error.
   - File:line citations.
   - One-line user instruction.
4. Commit summary as `docs(02-22): plan summary`.

## Acceptance criteria

- **Given** the user wheel-zooms outward at a content edge, **when**
  the predicted `maxScrollLeftPost` is now within ~10% of the actual
  post-commit value (versus 3x off in Plan 02-21), **then**
  `[zoom:settle:end]` shows `clipDx` and `clipDy` near zero — no
  visible settle jump.
- **Given** the user wheel-zooms with the cursor near a content edge,
  **when** the cursor-anchor `newTx` would still fall outside the
  predicted bounds, **then** the rAF apply falls back to
  viewport-center anchor (`anchorMode === "center"` in telemetry) and
  the settle write lands without browser clamping.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `[zoom:apply]` and `[zoom:settle:end]` payloads include
  `anchorMode`, and `[zoom:settle:end]` includes `desiredScrollLeft,
  desiredScrollTop, clipDx, clipDy` for direct observation of whether
  the browser clipped.

## Files affected

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — FIX 1
  (replace zoom-layer measurement with scroll-container measurement),
  FIX 2 (cursor → center anchor fallback + `lastAnchorModeRef`), FIX 3
  (extended settle telemetry payload).

## Out of scope

- Image / HEIC zoom (deferred, see deferred-items.md).
- Phase 3 testid markers (10 still missing, tracked).
- The `02-VERIFICATION.md` doc (do not touch).
- Phase 1 working-tree leftovers at repo root (do not touch).
- The `applyZoom` button-path scroll math — buttons enter from a
  settled state and use viewport-center anchor already; current
  behavior is acceptable.

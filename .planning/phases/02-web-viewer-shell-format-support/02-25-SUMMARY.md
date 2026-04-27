---
phase: 02
plan: 25
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, pan, trackpad, pinch, bounds, settle, rasterize]
requires: [02-24]
provides:
  - trackpad-aware-zoom-sensitivity
  - pan-bounds-clamp
  - faster-settle-rasterize
  - dpr-cap
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/pdf-renderer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-25-pinch-sensitivity-and-pan-bounds.md
    - .planning/phases/02-web-viewer-shell-format-support/02-25-SUMMARY.md
decisions:
  - Wheel-zoom sensitivity is now per-event, routed by `Math.abs(deltaY) < 50`. Pinch path uses `0.01` (10× the mouse path's `0.001`) so trackpad pinch tracks finger motion at the same rate the user feels with ctrl+wheel. The accumulator changed from additive `pendingDeltaY` (Plan 02-18) to multiplicative `pendingFactor` because per-event sensitivity routing can't be expressed by a single sum-and-flush.
  - Pan-bounds clamp is a single helper `clampTransform({tx, ty, scale}, viewportW, viewportH, layerNaturalW, layerNaturalH)` invoked by every transform mutator (wheel zoom, wheel pan, mouse pan-drag, button zoom, jump-to-page, initial center). When `contentDim <= viewportDim` the helper centers; when `contentDim > viewportDim` it clamps to `[viewportDim - contentDim, 0]`. Centralizing avoided drift between paths.
  - Layer natural size tracked in a `useRef<{ w; h }>({ w: 0, h: 0 })` updated by the existing initial-center `useLayoutEffect` + ResizeObserver. Same observer now also watches the viewport for resize. Refs (not state) so transform mutators can read fresh values without an extra render.
  - Settle re-rasterize debounce dropped 300 ms → 150 ms. The debounce only adds latency to "user has stopped" detection, not to rasterize cost itself; PDF.js is what rasterize-time is dominated by. 150 ms is still longer than typical input bursts.
  - `<Page devicePixelRatio={Math.min(window.devicePixelRatio, 2)}>` caps the bitmap multiplier on very-high-DPI displays. Without it, react-pdf multiplies `<Page scale>` by raw `window.devicePixelRatio` (3+ on 4K-laptop-at-200%-scale). At `baseScale=4` and uncapped DPR=3 the bitmap was `naturalW × 12`; capped at 2 it's `naturalW × 8` — visually indistinguishable on text/shapes, half the GPU memory + rasterize CPU.
metrics:
  completed: 2026-04-27
  duration: ~25 min
---

# Phase 02 Plan 25: Pinch Sensitivity, Pan Bounds, Faster Settle Summary

User report after Plan 02-24:

> 1. Trackpad pinch-zoom not sensitive enough relative to finger
>    movement. Want it to feel like ctrl+wheel.
> 2. After scroll fix, can pan past the top/sides of the PDF. Should
>    stop at edges WHEN content is bigger than viewport. When content
>    is smaller than viewport, center it.
> 3. Re-rasterize after settle is noticeably slow. Speed it up.

Three independent fixes, no architectural changes.

## FIX 1 — Trackpad-aware zoom sensitivity

Telemetry confirmed pinch wheel events arrive with `deltaY ∈ [5, 35]`
while mouse-wheel notches send `deltaY ≈ 100`. Plan 02-18's single
`WHEEL_ZOOM_SENSITIVITY = 0.001` was tuned for the mouse-wheel path,
giving pinch users a per-event factor of `exp(-0.005)` to
`exp(-0.035)` ≈ 0.5%–3.4% — molasses.

Routing per-event by `Math.abs(deltaY) < PINCH_DELTA_THRESHOLD (50)`
gives pinch path `0.01` (10× the mouse constant). A typical pinch
trajectory now maps to the same total zoom multiplier as a mouse-
wheel session moving the same total distance.

Accumulator change: `pendingDeltaY` (additive sum) →
`pendingFactor` (multiplicative product). Each event computes its own
`factor = exp(-deltaY * sensitivity)` and multiplies into
`pendingFactor`. rAF flush applies once: `newScale = clamp(prev.scale
* pendingFactor, MIN, MAX)`. This is required because per-event
sensitivity routing can't be represented as a single sensitivity-at-
flush-time.

Telemetry `[zoom:wheel]` extended with `gesture: "pinch" | "wheel"`,
`sensitivity`, `eventFactor` so post-deploy we can audit the
heuristic without instrumenting individual call sites.

## FIX 2 — Pan bounds (centralized clamp)

`tx, ty` were unbounded after Plan 02-23/24. New helper:

```ts
clampTransform(raw, viewportW, viewportH, layerNaturalW, layerNaturalH)
```

Per axis (X shown — Y symmetric, with `contentW = layerNaturalW × scale`):

- `contentW <= viewportW` → `tx = (viewportW - contentW) / 2` (center).
- `contentW > viewportW` → `tx ∈ [viewportW - contentW, 0]`.

Wired into every transform mutator (6 paths total):

1. Initial-center `useLayoutEffect` (also tracks `layerNaturalRef`
   and `viewportSizeRef` via ResizeObserver on both layer and
   viewport).
2. Wheel-zoom rAF flush (`applyPending`).
3. Wheel-pan rAF flush (`applyPanPending`).
4. Mouse pan-drag callback (`onPan`).
5. Button zoom (`applyZoomButton`).
6. Jump-to-page (`handleJump`).

Telemetry `[pan:clamp]` fires only when the helper modifies the raw
input — so the dev console shows the user actually trying to pan past
an edge, not every state-update.

The OUTER zoom-layer's transform doesn't affect `offsetWidth/Height`
(CSSOM measures the pre-transform layout box per spec), so
`zoomLayer.offsetWidth/Height` IS the natural content size — no
post-transform inversion needed. `committedBaseScale` likewise leaves
visible layout unchanged (Plan 02-24 inner-wrapper `scale(1/B)`
keeps the CSS box identical), so we don't need to re-measure on
rasterize-fidelity changes.

## FIX 3 — Faster settle re-rasterize

Three changes:

1. `RASTERIZE_SETTLE_MS = 300` → `150`. Halves the noticeable wait.
2. `<Page renderTextLayer={false} renderAnnotationLayer={false}>` —
   already set in Plan 02-04 (`pdf-renderer.tsx:249-250`); confirmed
   still set, no change.
3. `<Page devicePixelRatio={Math.min(window.devicePixelRatio, 2)}>` —
   new prop. Caps bitmap multiplier on very-high-DPI displays.

Verified `devicePixelRatio?: number` is a real react-pdf v10 Page
prop (`node_modules/react-pdf/dist/Page.d.ts:42-47`).

Next-iteration ideas (not implemented): progressive in-flight
rasterize at the live displayScale via a second `<Page>` slot that
crossfades when ready (Plan 02-14 pattern). That's a bigger lift;
documented here so the user can request it if 150 ms still feels
slow.

## File:line citations

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:26-41` — module constants. `MIN_SCALE`, `MAX_SCALE` unchanged.
  New: `WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.001`,
  `WHEEL_ZOOM_SENSITIVITY_PINCH = 0.01`,
  `PINCH_DELTA_THRESHOLD = 50`.
- `:60-67` — `RASTERIZE_SETTLE_MS = 150` (was 300).
- `:74-119` — new `clampTransform` helper. Centered + clamped per axis.
- `:226-235` — new refs `layerNaturalRef`, `viewportSizeRef`.
- `:265-281` — initial-center effect now tracks layer + viewport
  sizes into refs and funnels through `clampTransform`. ResizeObserver
  observes both `layer` and `viewport`.
- `:287-318` — `handleJump` clamps the offset-to-tx result.
- `:344-411` — `applyZoomButton` clamps the cursor-anchor result;
  `[pan:clamp]` log on engaged clamps.
- `:540-549` — zoom rAF accumulator switched from `pendingDeltaY` to
  `pendingFactor` (multiplicative coalesce).
- `:564-622` — `applyPending` (wheel zoom flush). Multiplies by
  `factor`; `clampTransform` wraps the cursor-anchor result;
  `[pan:clamp]` log; `[zoom:apply]` log now reports clamped values.
- `:632-685` — `applyPanPending` (wheel pan flush) clamps the
  additive (tx + dx, ty + dy) result.
- `:698-742` — `onWheel` ctrl/meta branch routes per-event
  sensitivity by `Math.abs(deltaY) < PINCH_DELTA_THRESHOLD`; telemetry
  `gesture: "pinch" | "wheel"`.
- `:758-794` — `onPan` (mouse drag) callback clamps every tick.

### `apps/web/src/components/viewer/pdf-renderer.tsx`

- `:53-62` — new `MAX_PDF_DEVICE_PIXEL_RATIO = 2` module constant
  with rationale.
- `:262-273` — `<Page devicePixelRatio={Math.min(...)}>` prop. SSR-
  safe `typeof window !== "undefined"` check.

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (Plan 02-04 baseline); 0 errors |
| build | PASS — `next build` 5/5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) |
| shared tests | PASS — 7 files, 46/46 |
| Plan 05 REQUIRED_MARKERS | PASS — all 24 testids present |

## Mental walkthrough

- **Trackpad pinch on PDF** → `deltaY ∈ [5, 35]` → `gesture: "pinch"` →
  sensitivity = 0.01 → per-event factor `exp(-deltaY × 0.01)`. Several
  events per second across a multi-finger pinch → noticeable smooth
  zoom that tracks finger motion. ✓
- **Mouse-wheel ctrl+notch** → `deltaY = 100` → `gesture: "wheel"` →
  sensitivity = 0.001 → per-event factor `exp(-0.1) ≈ 0.905`. Same
  feel as Plan 02-24 (no regression). ✓
- **Wheel-pan past content's right edge** when zoomed in →
  `applyPanPending` computes raw `tx + dx < viewportW - contentW`,
  `clampTransform` snaps `tx` back to `viewportW - contentW`. Console
  shows `[pan:clamp] source: "wheel-pan"`. ✓
- **Skinny floor narrower than viewport** (e.g., portrait page on a
  wide monitor) → `contentW <= viewportW` on every state update, so
  helper centers `tx = (viewportW - contentW) / 2`. User cannot
  displace it horizontally. ✓
- **Pan-drag with mouse** → `onPan(dx, dy)` writes through clamp.
  Same behavior as wheel-pan. ✓
- **Button zoom out from a zoomed-in state** → cursor-anchor formula
  may compute (newTx, newTy) outside bounds; helper snaps back. ✓
- **Zoom past 2× then stop** → 150 ms later (was 300 ms), `[zoom:rasterize]`
  fires, react-pdf re-keys `<Page scale>` and rasterizes at the new
  resolution. User sees crisp text noticeably sooner. ✓
- **High-DPI (4K) display zoomed to baseScale=4** → bitmap dims =
  `natural × 4 × min(window.DPR, 2)`. Bounded, no runaway memory. ✓

## Acceptance criteria

- **Given** the user pinches on a trackpad, **when** wheel events
  fire with `|deltaY| < 50`, **then** sensitivity uses the pinch
  constant (`0.01`). ✓ — `walkthrough-viewer.tsx:702-708`.
- **Given** content is bigger than the viewport, **when** the user
  pans, **then** edges cannot cross past viewport edges. ✓ — clamp
  wired into all 6 mutator paths.
- **Given** content is smaller than the viewport, **when** the user
  attempts to pan, **then** the content stays centered. ✓ — same
  helper centers when `contentDim <= viewportDim`.
- **Given** the user stops zooming past the current `committedBase`,
  **when** 150 ms pass, **then** the bitmap re-rasterizes. ✓ —
  `walkthrough-viewer.tsx:60-67`.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-25-pinch-sensitivity-and-pan-bounds.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-25-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓
- `apps/web/src/components/viewer/pdf-renderer.tsx` ✓

Commits exist (`git log --oneline`):
- `79e4ed8 docs(02-25): plan` ✓
- `6ce4339 feat(02-25): trackpad-aware zoom sensitivity (10x for pinch deltas)` ✓
- `36772c6 feat(02-25): pan bounds — content can't escape viewport` ✓
- `ef927ec feat(02-25): faster settle re-rasterize (150ms debounce + skip text/annotation layers + DPR cap)` ✓

## One-line user instruction

Open a PDF, two-finger pinch on the trackpad — zoom now tracks your
fingers; pan past the edges and you'll feel the clamp; settle is
noticeably faster (150 ms vs 300 ms).

## Chosen sensitivity

`WHEEL_ZOOM_SENSITIVITY_PINCH = 0.01` (10× the mouse constant). If
trackpad pinch still feels too tame on the user's specific hardware,
bump to `0.015`. Telemetry `[zoom:wheel] gesture: "pinch"` confirms
the heuristic is firing.

---
phase: 02
plan: 25
id: 02-25
title: Trackpad pinch sensitivity, pan bounds, faster settle re-rasterize
type: standard
autonomous: true
depends_on: [02-24]
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, pan, trackpad, pinch, bounds, settle, rasterize]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-25-pinch-sensitivity-and-pan-bounds.md
    - .planning/phases/02-web-viewer-shell-format-support/02-25-SUMMARY.md
---

# Phase 02 Plan 25 — Pinch Sensitivity, Pan Bounds, Faster Settle

User report after Plan 02-24:

> 1. Trackpad pinch-zoom not sensitive enough relative to finger
>    movement. Want it to feel like ctrl+wheel.
> 2. After scroll fix, can pan past the top/sides of the PDF. Should
>    stop at edges WHEN content is bigger than viewport. When content is
>    smaller than viewport, center it (allow seeing past sides).
> 3. Re-rasterize after settle is noticeably slow. Speed it up.

Telemetry confirms (1): trackpad pinch wheel events have `deltaY ∈
[5, 35]`; mouse-wheel notches send `deltaY ≈ 100`. Plan 02-18's
`WHEEL_ZOOM_SENSITIVITY = 0.001` was tuned for mouse-wheel notches —
applied to pinch deltas it produces per-event factors of
`exp(-5 × 0.001)` to `exp(-35 × 0.001)` ≈ `0.995` to `0.966`, i.e. a
mere 0.5%–3.4% per event. The user feels the zoom isn't tracking
their fingers.

For (2): Plan 02-23 made the viewport `overflow: hidden` and Plan
02-24 added wheel-pan, but `tx, ty` are unbounded. User can pan
content fully off-screen. Need clamp on every state-update path.

For (3): Plan 02-24 set `RASTERIZE_SETTLE_MS = 300`. User says
noticeable. Drop to 150 ms, also cap `devicePixelRatio` so very-high-
DPI displays don't render at 4× bitmap size.

## FIX 1 — Trackpad-aware sensitivity

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

Detect trackpad pinch vs mouse wheel by per-event `deltaY` magnitude.
Trackpad pinch fires many small deltas (`|deltaY| < 50`); mouse-wheel
sends discrete notches (`|deltaY| ≥ 80`, typically 100 per notch).
Per-event check (NOT per-session) so a user alternating between
trackpad and mouse routes correctly each event.

```ts
const WHEEL_ZOOM_SENSITIVITY_MOUSE = 0.001;
const WHEEL_ZOOM_SENSITIVITY_PINCH = 0.01; // 10× of mouse
const PINCH_DELTA_THRESHOLD = 50;

const onWheel = (e: WheelEvent) => {
  if (!(e.ctrlKey || e.metaKey)) {
    /* pan branch unchanged */
    return;
  }
  e.preventDefault();
  const isPinch = Math.abs(e.deltaY) < PINCH_DELTA_THRESHOLD;
  const sensitivity = isPinch
    ? WHEEL_ZOOM_SENSITIVITY_PINCH
    : WHEEL_ZOOM_SENSITIVITY_MOUSE;
  const eventFactor = Math.exp(-e.deltaY * sensitivity);
  pendingFactor *= eventFactor;
  pendingClientX = e.clientX;
  pendingClientY = e.clientY;
  /* telemetry: log mode: isPinch ? "pinch" : "wheel" */
  if (zoomRafId === null) zoomRafId = requestAnimationFrame(applyPending);
};
```

The accumulator changes from `pendingDeltaY` (sum of raw deltas) to
`pendingFactor` (multiplicative product of per-event factors). This is
required because the sensitivity is per-event (different per pinch /
wheel), so we cannot just sum the raw `deltaY` and apply one
sensitivity at flush time. Multiplicative coalesce: each event's
exp(-delta*sens) factor multiplies into `pendingFactor`. At rAF flush,
`newScale = clamp(prev.scale * pendingFactor, MIN, MAX)`. Reset
`pendingFactor = 1` after flush.

Telemetry: extend existing `[zoom:wheel]` log with `mode: "pinch" |
"wheel"` so we can audit the heuristic post-deploy.

Tunability note: `0.01` (10×) matches the user's requested "feel like
ctrl+wheel." If still too tame on the user's specific trackpad, bump
to `0.015`. Document the chosen constant in a code comment + summary.

## FIX 2 — Pan bounds (centralized clamp)

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

`tx, ty` need clamping per axis. With `transformOrigin: 0 0` and
transform `translate(tx, ty) scale(s)`, the zoom layer's pre-transform
origin (0, 0) maps to viewport (tx, ty); the scaled content extends
from `(tx, ty)` to `(tx + contentW, ty + contentH)` where `contentW =
zoomLayerNaturalW × scale`.

Per-axis rule (X — Y is symmetric):

- If `contentW <= viewportW`: center → `tx = (viewportW - contentW) / 2`.
  User cannot pan along X (every state-update gets re-centered).
- If `contentW > viewportW`: clamp `tx ∈ [viewportW - contentW, 0]`.
  Right edge of content meets right edge of viewport at `tx =
  viewportW - contentW`; left edge of content meets left edge at
  `tx = 0`.

Centralize in a helper:

```ts
function clampTransform(
  raw: { tx: number; ty: number; scale: number },
  viewportW: number,
  viewportH: number,
  layerNaturalW: number,
  layerNaturalH: number,
): { tx: number; ty: number; scale: number } {
  const contentW = layerNaturalW * raw.scale;
  const contentH = layerNaturalH * raw.scale;
  const tx =
    contentW <= viewportW
      ? (viewportW - contentW) / 2
      : Math.min(0, Math.max(viewportW - contentW, raw.tx));
  const ty =
    contentH <= viewportH
      ? (viewportH - contentH) / 2
      : Math.min(0, Math.max(viewportH - contentH, raw.ty));
  return { tx, ty, scale: raw.scale };
}
```

Wire it into EVERY transform-state mutator:

- `applyPending` (wheel zoom rAF flush) — clamp the (newTx, newTy) the
  cursor-anchor formula computes.
- `applyPanPending` (wheel pan rAF flush) — clamp the additive (tx +
  dx, ty + dy).
- `onPan` callback (pan-drag from `usePanDrag`) — clamp the additive
  result.
- `applyZoomButton` (zoom in/out/fit buttons) — clamp the cursor-
  anchor result at viewport center.
- `handleJump` (FloorRail jump-to-page) — clamp the offset-to-tx
  result.
- Initial centering effect — already centers, but call through the
  same helper so a `contentW > viewportW` initial floor lands clamped
  to `tx = 0` instead of `tx = max(0, ...) = 0` (same result; helper
  formalizes it).

Layer natural size: track via `useState<{ w: number; h: number } |
null>(null)`. Measure in a `useLayoutEffect` + `ResizeObserver` on the
zoom layer, reading `layer.scrollWidth / scrollHeight`. The OUTER
zoom-layer's transform doesn't affect `scrollWidth / scrollHeight`
(those measure pre-transform layout box per CSSOM). So `contentW =
naturalW × transform.scale`.

The existing `useLayoutEffect` (lines `:248-271`) already attaches a
ResizeObserver. Extend it to ALSO track natural size into state, plus
handle the centered re-center case via the new clamp helper.

`committedBaseScale` does NOT change layout (the inner-wrapper
`transform: scale(1 / baseScale)` keeps the visible CSS box at
natural × userScale per Plan 02-24 docs). So natural size doesn't need
to re-measure on `committedBaseScale` change. Verify with telemetry.

Telemetry: on every clamp result that DIFFERS from the raw input, log
`[pan:clamp]` with `{ rawTx, rawTy, clampedTx, clampedTy, contentW,
contentH, viewportW, viewportH }`. Helps confirm the math matches
intent in real measurements.

## FIX 3 — Faster settle re-rasterize

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`,
`apps/web/src/components/viewer/pdf-renderer.tsx`

Three changes:

1. `RASTERIZE_SETTLE_MS = 300` → `150`. Halves the wait the user
   notices. Plan 02-24 chose 300 conservatively because rasterize is
   expensive, but rasterize cost is dominated by PDF.js itself — the
   debounce only adds latency to "user has stopped" detection.
   150 ms is still longer than typical input bursts.
2. `<Page>` already passes `renderTextLayer={false}` and
   `renderAnnotationLayer={false}` (`pdf-renderer.tsx:249-250`). No
   change needed — confirm still set.
3. Cap `devicePixelRatio`: pass
   `devicePixelRatio={Math.min(typeof window !== "undefined" ?
   window.devicePixelRatio : 1, 2)}` to `<Page>`. On Retina (DPR=2)
   and Windows 4K (DPR=1.5–2) this is a no-op; on phones / 4K-laptop-
   at-200%-scale (DPR=3 or 4) it caps the bitmap at 2× the requested
   `scale`. With `baseScale=4` and DPR-uncapped DPR=3 the bitmap
   would be `naturalW × 4 × 3 = naturalW × 12`. Capping at DPR=2
   gives `naturalW × 4 × 2 = naturalW × 8` — still sharp, ~half the
   GPU memory and rasterize CPU.

Document next-iteration ideas in the SUMMARY (progressive in-flight
rasterize at live displayScale, etc.) but don't implement.

Telemetry note: Plan 02-24's `[zoom:rasterize]` already logs
`oldBase`, `newBase`, `scale`, `ts`. Keep as-is.

## Tasks

- **Task 1 — Plan doc** (this file).
  Commit: `docs(02-25): plan`
- **Task 2 — FIX 1: trackpad-aware sensitivity.** Replace
  `WHEEL_ZOOM_SENSITIVITY` with mouse + pinch constants. Convert the
  zoom rAF accumulator from additive `pendingDeltaY` to multiplicative
  `pendingFactor`. Per-event heuristic. Telemetry adds `mode: "pinch"
  | "wheel"`.
  Commit: `feat(02-25): trackpad-aware zoom sensitivity (10x for pinch deltas)`
- **Task 3 — FIX 2: pan bounds.** Add `clampTransform` helper. Track
  layer natural size. Wire clamp into all 6 mutator paths. Telemetry
  `[pan:clamp]` on engaged clamps.
  Commit: `feat(02-25): pan bounds — content can't escape viewport`
- **Task 4 — FIX 3: faster settle re-rasterize.** `RASTERIZE_SETTLE_MS
  = 150`. Add `devicePixelRatio` cap to `<Page>`. Confirm
  text/annotation layers stay disabled.
  Commit: `feat(02-25): faster settle re-rasterize (150ms debounce + skip text/annotation layers + DPR cap)`
- **Task 5 — Wrap-up.** typecheck, lint, build, tests. Plan 05
  REQUIRED_MARKERS unchanged. Mental walkthrough. Write
  `02-25-SUMMARY.md`.
  Commit: `docs(02-25): plan summary`

## Verification (mental walkthrough)

- Open multi-page PDF, two-finger pinch on trackpad → zoom tracks
  fingers (no longer molasses).
- Wheel-zoom with mouse → unchanged (Plan 02-24 sensitivity preserved
  for `|deltaY| ≥ 50`).
- Pan past content's right edge → clamp engages, can't pan further.
  `[pan:clamp]` log fires on attempts.
- Skinny floor that's narrower than viewport → centers automatically
  on every transform change. User cannot displace it horizontally.
- Zoom in past 2× then stop → ~150 ms later, page is sharp (vs ~300 ms
  in Plan 02-24).
- High-DPI display → bitmap memory bounded by DPR cap.

## Acceptance criteria

- **Given** the user pinches on a trackpad, **when** wheel events fire
  with `|deltaY| < 50`, **then** sensitivity uses the pinch constant
  (`0.01`) so per-event factors of ~`exp(-0.05)` to `exp(-0.35)` give
  the user the same zoom ramp as a mouse-wheel notch under
  `0.001 × 100`.
- **Given** content is bigger than the viewport, **when** the user
  pans (wheel, drag, or button), **then** the content's edges cannot
  cross past the viewport's edges (no white strip beyond content).
- **Given** content is smaller than the viewport, **when** the user
  attempts to pan, **then** the content stays centered (no pan).
- **Given** the user stops zooming past the current `committedBase`,
  **when** 150 ms pass, **then** the bitmap re-rasterizes (was 300
  ms in Plan 02-24).

## DO NOT CHANGE

- `02-VERIFICATION.md` — phase verification doc, owned by Plan 05.
- `apps/web/src/components/viewer/use-pan-drag.ts` — Plan 02-23
  callback signature is correct. Pan-drag delivers raw deltas; the
  consumer's `onPan` callback is where clamp lives.
- `apps/web/src/components/viewer/asset-canvas.tsx` `data-page-key`
  contract.
- `apps/web/src/components/viewer/image-renderer.tsx` and
  `heic-renderer.tsx` — image fidelity is fine at zoom; clamp only
  needs to operate on the outer transform, not the renderers.
- The Plan 02-24 settle effect's ratchet-up policy (only ratchets up,
  caps at MAX_SCALE = 4). Just changing the debounce constant.
- Phase 1 leftover files in working tree (eslint.config.mjs deletion,
  next.config.ts deletion, etc.). Do not touch.

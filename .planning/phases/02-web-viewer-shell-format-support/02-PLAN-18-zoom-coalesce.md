---
id: 02-18
phase: 02
plan: 18
title: Smooth ctrl+wheel zoom — rAF-coalesce + exponential delta + finer step
type: fix
autonomous: true
depends_on: [02-17]
requirements: []
---

# Plan 02-18 — Smooth ctrl+wheel zoom

## Objective

Make ctrl+wheel zoom feel **buttery**, not choppy. After Plan 02-17 the
geometry is correct (page-aware cursor anchor + `min-w-max` sizing), but the
**rate** at which we apply zoom is wrong: every wheel event fires a React
re-render and a layout-effect scroll restore. A trackpad / wheel can fire
60–120 events/second, and the multiplicative `1.1 / 0.9` step makes each
visible jump big enough that the user reads the cadence as choppy:

> "good but the zoom in and out is now NOT smooth at all, very choppy. not
> sure if it is zooming and then adjusting quickly to move to new cursor
> location but it's very choppy."

## Root cause

`apps/web/src/components/viewer/walkthrough-viewer.tsx` — the wheel handler
registered in `useEffect` (Plan 02-10 origin, last touched Plan 02-16 for
cursor anchor) does **on every wheel event**:

1. `setScale(...)` inside `applyZoom` — schedules a React render.
2. `useLayoutEffect([scale])` reads `pageEl.getBoundingClientRect()` and
   writes `scrollLeft / scrollTop` after commit.

Two compounding problems:

- **Render rate.** A wheel listener inside a non-React event has limited
  React 19 batching guarantees; even when batching kicks in, a fast spin
  forces the entire viewer (top-bar saved-indicator, FloorRail, every
  pageWrapper width/height, all asset canvases) to re-render at wheel
  cadence.
- **Step size.** `1.1 / 0.9` is ~10% per logical wheel tick. Each frame the
  user sees a large visible jump; combined with React's commit + layout
  effect, the user reads the cadence as "choppy" rather than "smooth."

## The fix

Three compounding changes, all in `walkthrough-viewer.tsx`:

### A. Coalesce wheel events with `requestAnimationFrame`

Instead of `setScale` inside the wheel handler, accumulate `deltaY` in a ref
along with the **last** cursor coords. Schedule a single rAF callback (only
if not already scheduled) that drains the accumulator and calls `applyZoom`
exactly once per frame.

This caps zoom-driven re-renders at the display refresh rate (60Hz typical,
120Hz on ProMotion) regardless of how fast the wheel/trackpad fires.

### B. Exponential delta scaling

Instead of treating each wheel event as a fixed multiplicative step, scale
by `Math.exp(-totalDeltaY * SENSITIVITY)`. Multiple wheel ticks in a frame
sum into one larger delta → one larger smooth zoom step (no chop). A gentle
wheel = small delta = small zoom; a fast spin = large delta = large zoom.
This is what Drawboard PDF and Figma do.

### C. Finer per-tick feel

`SENSITIVITY = 0.001` baseline. With `deltaY = 100` (typical mouse wheel
notch) → factor `exp(-0.1) ≈ 0.905` → ~9.5% per single notch. With
`deltaY = 4` (trackpad pinch frame) → factor `exp(-0.004) ≈ 0.996` → ~0.4%
smooth ramp. **Tune in Task 2:** if a single mouse wheel tick produces less
than ~5% change at scale 1.0, bump `SENSITIVITY` to `0.0025`. Document the
chosen value as a constant + comment.

### Stale-closure guard — `scaleRef`

`applyPending` is created once per `useEffect` run and runs across many
frames. It must read the **current** scale, not the captured one. Add:

```ts
const scaleRef = useRef(scale);
useEffect(() => {
  scaleRef.current = scale;
}, [scale]);
```

…then read `scaleRef.current` inside `applyPending` and inside `applyZoom`'s
internal math (the `setScale(oldScale => ...)` callback already gets the
freshest value, so the only ref-reads needed are inside the wheel handler /
`applyPending` to compute the projected next scale before clamping).

`applyZoom` is already wrapped in `useCallback` with `[]` deps; that stays
stable, so the wheel `useEffect` doesn't re-attach on every render.

### Implementation skeleton

Replace the existing wheel `useEffect` with:

```ts
useEffect(() => {
  const el = canvasScrollRef.current;
  if (!el) return;

  let pendingDeltaY = 0;
  let pendingClientX = 0;
  let pendingClientY = 0;
  let rafId: number | null = null;

  const SENSITIVITY = 0.001; // tune in implementation

  const applyPending = () => {
    rafId = null;
    if (pendingDeltaY === 0) return;
    const delta = pendingDeltaY;
    pendingDeltaY = 0;
    const factor = Math.exp(-delta * SENSITIVITY);
    applyZoom((s) => s * factor, {
      clientX: pendingClientX,
      clientY: pendingClientY,
    });
    setZoomMode("custom");
  };

  const onWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    pendingDeltaY += e.deltaY;
    pendingClientX = e.clientX;
    pendingClientY = e.clientY;
    if (rafId === null) rafId = requestAnimationFrame(applyPending);
  };

  el.addEventListener("wheel", onWheel, { passive: false });
  return () => {
    el.removeEventListener("wheel", onWheel);
    if (rafId !== null) cancelAnimationFrame(rafId);
  };
}, [applyZoom]);
```

Listener stays inside `useEffect` for SSR safety per AGENTS.md. `+ / −`
buttons keep their existing one-click-one-step behavior — they call
`applyZoom` directly, no rAF needed.

## Mental verification

- **Slow wheel (1 tick, deltaY=100)** at SENSITIVITY=0.001 → factor ≈ 0.905
  → ~9.5% zoom out per notch, applied in one frame. Smooth single step.
- **Fast spin** — 5 wheel events in one frame, total deltaY=500 → factor =
  exp(-0.5) ≈ 0.61 → 39% zoom out **in a single rAF**. One smooth visual
  jump, no intermediate frames.
- **Trackpad pinch** — many small deltas (deltaY=±4 each) firing rapidly →
  each frame sums ~4 events → factor ≈ exp(-0.016) ≈ 0.984. Continuous
  smooth ramp.
- **+ / − buttons** unchanged — single click, single step, viewport-center
  anchor preserved.

Layout-thrash drops from "wheel rate" (60–120Hz) to "display refresh rate"
(60–120Hz), but with **only one render per frame** instead of one per
event. Net: at most `applyZoom` once per frame, useLayoutEffect once per
frame.

## Tasks

### Task 1 — Plan doc (this file)

Commit: `docs(02-18): zoom coalesce plan`

### Task 2 — Implement

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

1. Add `scaleRef` + sync `useEffect` so `applyZoom` and `applyPending` can
   read current scale without stale closures.
2. Replace the existing ctrl+wheel `useEffect` with the rAF-coalesced
   skeleton above.
3. Keep `+ / −`, fit-page, fit-width as-is (still call `applyZoom` directly).
4. Tune `SENSITIVITY`. Start at `0.001`. If a single mouse-wheel notch
   produces less than ~5% scale change at scale 1.0, bump to `0.0025`.
   Document the chosen value as a `const` + comment citing the rationale.

Commit: `feat(02-18): rAF-coalesce wheel zoom + exponential delta + finer step`

### Task 3 — Wrap-up

1. Typecheck + lint + build + test — all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present (we touch event
   handlers + a constant; no testid changes).
3. Mental walkthrough:
   - Slow wheel = small smooth steps.
   - Fast spin = single big smooth step.
   - Trackpad pinch = continuous smooth zoom.
   - + / − buttons = unchanged.
   - Layout-thrash capped at display refresh rate.
4. Write `02-18-SUMMARY.md` with chosen sensitivity, file:line citations,
   and a one-line user instruction.

Commit: `docs(02-18): plan summary`

## Verification

- ctrl+wheel a couple of notches in or out: page zooms smoothly toward the
  cursor — no chop.
- Spin the wheel quickly: one big smooth zoom, not 6 jerky ones.
- Trackpad pinch (Mac): continuous smooth ramp.
- + / − buttons still work at viewport-center anchor.
- Pan-drag still works.
- No console errors, no leaked rAF on component unmount.

## DO NOT CHANGE

- `apps/web/src/components/viewer/asset-canvas.tsx` — geometry, leave alone.
- `apps/web/src/components/viewer/pdf-renderer.tsx` — render path,
  leave alone.
- `useLayoutEffect([scale])` scroll-restore math (Plan 02-17). Just runs
  fewer times.
- Plan 05 testids (24 markers).
- `02-VERIFICATION.md`.

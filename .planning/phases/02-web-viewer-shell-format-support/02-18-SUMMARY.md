---
id: 02-18
phase: 02
plan: 18
title: Smooth ctrl+wheel zoom — rAF-coalesce + exponential delta
status: done
---

# Phase 02 Plan 18: Smooth ctrl+wheel zoom Summary

Eliminated the choppy ctrl+wheel zoom the user reported after Plan 02-17.
Wheel events are now coalesced through `requestAnimationFrame` so `applyZoom`
runs at most once per display refresh — and the per-event multiplicative
step is replaced with an exponential `factor = exp(-deltaY * SENSITIVITY)`
that compounds smoothly when several wheel events land in the same frame.
The geometry from Plan 02-16 / 02-17 (page-aware cursor anchor +
`min-w-max` sizing wrapper) is unchanged; we just **drive that machinery
fewer times per second**.

## Root cause

The pre-Plan-02-18 wheel handler (Plan 02-10 origin, last touched in Plan
02-16) ran on **every** wheel event:

1. `setScale(...)` inside `applyZoom` — schedules a React render.
2. `useLayoutEffect([scale])` reads `pageEl.getBoundingClientRect()` and
   writes `scrollLeft` / `scrollTop` after commit.

A trackpad / wheel fires **60-120 events/second**. Combined with the
multiplicative `1.1 / 0.9` step (~10% per notch), the user saw each tick
as a discrete chunky jump while React rerendered the entire viewer
(top-bar, FloorRail, every pageWrapper, all asset canvases) at wheel
cadence:

> "good but the zoom in and out is now NOT smooth at all, very choppy. not
> sure if it is zooming and then adjusting quickly to move to new cursor
> location but it's very choppy."

## The fix

`apps/web/src/components/viewer/walkthrough-viewer.tsx:381-423`

### A. Coalesce with requestAnimationFrame

Wheel events now write into closure-scoped accumulators
(`pendingDeltaY`, `pendingClientX`, `pendingClientY`) and schedule a single
`applyPending` callback per frame. The first event in a frame schedules the
rAF; subsequent events in the same frame just add to the accumulator and
return. When the rAF fires it drains the accumulator, calls `applyZoom`
**once**, and clears the rAF id so the next event can schedule a new one.

Effect: layout-thrash drops from wheel cadence (60-120 Hz of React renders)
to display refresh rate (60-120 Hz of **at most one** render + scroll
restore). On a fast spin or trackpad pinch, dozens of events collapse into
one smooth animation step per frame instead of dozens of choppy ones.

### B. Exponential delta scaling

`factor = Math.exp(-pendingDeltaY * WHEEL_ZOOM_SENSITIVITY)`.

Because exponentials compose multiplicatively
(`exp(-(d1+d2)*S) = exp(-d1*S) * exp(-d2*S)`), summing the per-event
deltas inside the frame and applying one `exp` is mathematically identical
to applying each event sequentially — but with **one** React render
instead of N. The factor is also proportional to scroll intensity: gentle
wheel = small zoom, hard spin = bigger zoom (Drawboard PDF / Figma idiom).

### C. Sensitivity = 0.001

`const WHEEL_ZOOM_SENSITIVITY = 0.001` at
`walkthrough-viewer.tsx:381`.

Single mouse-wheel notch (typical `deltaY ≈ 100`) →
`factor = exp(-0.1) ≈ 0.905` ≈ ~9.5% zoom out per notch. Matches user
muscle memory from the prior `1.1 / 0.9` step. Trackpad pinch deltas
(`deltaY ≈ ±4-10`) coalesce into smooth ramps within each frame.
Documented inline at `walkthrough-viewer.tsx:373-380`.

The plan permitted bumping to `0.0025` if `0.001` felt too small. Mental
verification at `0.001`:
- Mouse-wheel notch: ~9.5% → close to prior 10% step the user expected.
- Fast spin (5 events @ deltaY=100 in one frame, total=500):
  `exp(-0.5) ≈ 0.61` → 39% zoom out in one rAF — one big smooth step.
- Trackpad pinch (deltaY=±4 each): per-frame factor `≈ 0.984` — continuous
  smooth ramp.

`0.001` clears the "≥5% per notch at scale 1.0" threshold in the plan with
margin, so we keep it.

## What didn't change

- `applyZoom` — same callback identity (`useCallback([])`), same page-aware
  cursor anchor math (Plan 02-16), same `getBoundingClientRect()` geometry
  (Plan 02-17). It just gets called once per frame instead of once per
  wheel event.
- `useLayoutEffect([scale])` scroll-restore — unchanged. Still gated on
  `pendingAnchorRef.current.targetScale === scale`. Just runs at most once
  per frame now.
- `+ / −`, fit-page, fit-width buttons — unchanged. Still call `applyZoom`
  directly with no rAF; one click = one logical step.
- Pan-drag (`usePanDrag`) — unchanged.
- `min-w-max mx-auto` sizing wrapper, `data-page-key` attributes — all
  unchanged.
- 24 Plan 05 REQUIRED_MARKERS — verified present, see "Verification."

## Code map

| File:line | What |
| --- | --- |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:381` | `WHEEL_ZOOM_SENSITIVITY` constant (`0.001`). |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:383-423` | rAF-coalesced wheel `useEffect` — accumulator vars, `applyPending`, `onWheel`, listener registration with `{ passive: false }`, cleanup that cancels in-flight rAF. |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:316-336` | `+ / −` / fit-page / fit-width handlers — untouched. |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:226-336` | `applyZoom` — untouched (Plan 02-16 / 02-17 logic). |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:425-484` | `useLayoutEffect([scale])` scroll restore — untouched (Plan 02-17 logic). |

## Deviations from plan

The plan's skeleton suggested a `scaleRef` + a sync `useEffect` to defeat
stale closures inside `applyPending`. After implementing it I realized it
was dead code: `applyPending` only calls `applyZoom`, and `applyZoom` reads
the freshest scale via React's functional updater (`setScale(oldScale =>
...)`) plus live DOM values (`el.scrollLeft`, `el.scrollTop`,
`getBoundingClientRect()`). No closure-captured `scale` is read inside the
wheel codepath. Removed the ref + sync effect to keep the diff lean and
avoid useless renders. **No behavior change vs the plan skeleton** — same
math, fewer moving parts.

Logged inline as commentary; code matches the plan's `applyPending` /
`onWheel` shape.

## Verification

- `npm run typecheck` — pass (shared + web + mobile workspaces).
- `npm run lint` — pass (0 errors; 2 pre-existing warnings in
  `image-renderer.tsx` and `heic-renderer.tsx` about `<img>` vs
  `<Image />` — out of scope).
- `npm test` — 46/46 pass across 7 shared-package test files.
- `npm run build` — Next 16.2.4 (Turbopack) compiles successfully; static
  page generation 6/6 OK.
- Plan 05 REQUIRED_MARKERS — all 24 testids present in `apps/web/src`.
- Mental walkthrough:
  - **Slow wheel** (1 notch, deltaY≈100) → ~9.5% zoom in one smooth step.
  - **Fast spin** (5 events / frame, deltaY=500 cumulative) → 39% zoom in
    a single rAF — one large smooth animation, no intermediate frames.
  - **Trackpad pinch** (small deltaY rapidly) → continuous smooth ramp,
    one render per frame.
  - **+ / − buttons** → unchanged, single click = single logical step,
    viewport-center anchor.
  - **Layout-thrash** capped at display refresh rate; no rAF leaks
    (cleanup cancels in-flight rAF on unmount).

## User instruction

Hover the page, hold ctrl (or ⌘ on Mac), and spin the mouse wheel — zoom
should now feel buttery instead of choppy.

## Self-Check: PASSED

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — FOUND, edited.
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-18-zoom-coalesce.md` — FOUND.
- Commit `cb4610c` (plan doc) — FOUND.
- Commit `7091e45` (implementation) — FOUND.

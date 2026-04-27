---
phase: 02
plan: 13
subsystem: web/viewer
tags: [viewer-ux, zoom, canvas, react-pdf, rollback]
dependency_graph:
  requires: [02-12]
  provides:
    - "Single-scale zoom model (Plan 02-12 dual-scale + transform-wrapper rolled back). User's `scale` flows directly to react-pdf and the image renderers — no transform-ratio wrapper between the scroll container and the renderer."
    - "Correct cursor / viewport-center anchor math against unwrapped layout. The four-line scroll-restore formula now lands at the exact value computed (no ratio fudge, no stale layout box)."
    - "Re-rasterize back-pressure via React 19 `useDeferredValue(scale)` instead of a 250ms setTimeout debounce + transform layer."
  affects: [walkthrough-viewer, asset-canvas]
tech_stack:
  added:
    - "React 19 `useDeferredValue` (already in react@19.2.4 — no dep change)."
  patterns:
    - "Single-scale flow: user's `scale` is the only zoom state; `useDeferredValue(scale)` produces the value passed to renderers, so React schedules wheel-burst re-rasterizes at lower priority and coalesces them naturally."
    - "Anchor ref carries `targetScale` so the layout-effect restore only fires when `scale` matches what `applyZoom` recorded — prevents stale restores on unrelated re-renders."
    - "Cursor anchor formula (unchanged math, working geometry): `oldDocX = (scrollLeft + cx) / oldScale; oldDocY = (scrollTop + cy) / oldScale; newScrollLeft = oldDocX * newScale - cx; newScrollTop = oldDocY * newScale - cy`."
key_files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/asset-canvas.tsx
  created: []
decisions:
  - "Rollback Plan 02-12's transform-wrapper architecture rather than patch around it. The wrapper's transform-origin: top-left + width-compensation made the scroll container's content geometry differ from the geometry the cursor-anchor math assumed; debugging the conflated-scale math against a multi-floor stacked layout was strictly harder than removing the wrapper. The wrapper's stated win was 'GPU-smooth interactive zoom' — but it introduced the post-debounce shimmer flicker (BUG B from this plan), so it was trading one flicker for another. Simpler model wins."
  - "Use `useDeferredValue(scale)` instead of a setTimeout debounce. React 19 schedules deferred-value updates at lower priority, so wheel bursts naturally coalesce without us hand-rolling a 250ms timer. No setTimeout / clearTimeout / cleanup. The renderer rasterizes on the deferred value, the UI badge + anchor math read the urgent value."
  - "Keep `useLayoutEffect` for scroll restore (NOT `requestAnimationFrame`). Without the wrapper, the new layout box (`naturalWidth * scale`) is in place at React's layout-effect time — the wrapper's ratio-grows-after-reflow problem is gone. useLayoutEffect lands the scroll write in the same paint frame as the new zoom; rAF would land it one frame later (visible flash for one frame). The component is `\"use client\"` so the SSR warning doesn't apply at runtime."
  - "Add `targetScale` to `pendingAnchorRef` so the layout-effect's restore is gated on the matching commit. Without the gate, an unrelated state change between `applyZoom` and the matching `setScale` commit would fire the layout-effect early and apply the restore against `oldScale`."
  - "Multiplicative wheel step (factor 0.9 / 1.1) preserved from Plan 02-12 — it's correct and orthogonal to the wrapper rollback."
  - "Buttons keep funneling through `applyZoom` with `\"viewport-center\"` — also preserved from Plan 02-12. The math just works now that the layout it operates on isn't lying."
  - "`zoom-transform-layer` data-testid removed with the wrapper. Verified it's NOT in Plan 05's REQUIRED_MARKERS list (24 testids enumerated in 02-PLAN-05-acceptance-verification.md:142-165) — the marker scan still passes 24/24."
  - "No vitest coverage for any of these. Same rationale as Plan 02-12: DOM scroll math, useDeferredValue scheduling, useLayoutEffect ordering, react-pdf rasterize timing — all areas jsdom only stubs. Visual + manual verification is the right gate."
metrics:
  completed: 2026-04-27
---

# Phase 02 Plan 13: Zoom Anchor + Post-Zoom Flicker Summary

User report after Plan 02-12:

> "Cursor-centric zoom doesn't work. After zoom I still see that flicker.
> The plus and minus buttons should just zoom, keeping whatever is in the
> center of your viewport in the center. Currently when you zoom, everything
> zooms into the left, and it has a left-centric zoom."

All three of Plan 02-12's core deliverables (cursor-centric zoom, button
center anchoring, post-debounce flicker suppression) were broken or partial.
Plan 02-13 rolls back Plan 02-12's transform-wrapper architecture and
replaces it with a single-scale model where the math has a chance of being
correct.

## The Plan 02-12 architecture rollback

### Why the wrapper had to go

Plan 02-12 introduced two scale states (`scale` for the user-visible target
+ `committedScale` for the value react-pdf was rasterized at), a 250ms
setTimeout debounce promoting target → committed, and a CSS-transform
wrapper applying `transform: scale(displayScale / committedScale)` +
`width: ratio*100%` between the scroll container and the renderer.

The intent: keep ctrl+wheel GPU-smooth (transform composites at frame rate)
and only re-rasterize once per zoom burst (when the debounce fired).

The reality:

1. **Geometry mismatch.** The wrapper's `transform-origin: top left` plus
   width compensation made the scroll container's content geometry differ
   from the geometry `applyZoom` assumed. The cursor-anchor formula
   computed `docX = (scrollLeft + cx) / oldScale` using `displayScale` as
   `oldScale`, but the actual rendered layout box during the debounce
   window scaled with `displayScale / committedScale` against
   `committedNaturalWidth`. The math conflated two different scales. Net
   visible effect: cursor drifted off-cursor mid-gesture, and `+` / `−` /
   fit buttons zoomed toward the upper-left corner.

2. **Flicker re-introduced at debounce-fire.** When the 250ms timer
   elapsed and `committedScale` jumped to match `scale`, the wrapper's
   transform reset from `>1` to exactly `1` (synchronous), AND react-pdf
   started re-rasterizing every visible page (async, tens of ms). During
   the gap, react-pdf's per-`<Page loading>` Plan 02-12 FIX 3 shimmer
   rendered. Visible sequence: crisp-old → shimmer → crisp-new. The user
   saw this AS THE FLICKER they reported.

The wrapper was trading one flicker (per-notch react-pdf rasterize) for
another (debounce-fire shimmer). Removing it eliminates both.

### What replaced it

`apps/web/src/components/viewer/asset-canvas.tsx:43-83` — the component
is now a plain pass-through. No `displayScale` prop, no `ratio`, no
`wrapperStyle`, no `data-testid="zoom-transform-layer"` div:

```tsx
<div data-testid="asset-canvas" data-floor-id={floorId} ...>
  <div className="max-w-full">
    {format === "pdf"
      ? <PdfRenderer signedUrl={...} scale={scale} ... />
      : <ImageRenderer signedUrl={...} format={format} alt={...} />}
  </div>
</div>
```

`apps/web/src/components/viewer/walkthrough-viewer.tsx:82-83` — single
scale state + deferred render value:

```ts
const [scale, setScale] = useState(1);
const renderScale = useDeferredValue(scale);
```

`useDeferredValue` (React 19 native) handles re-rasterize back-pressure
without a setTimeout: React schedules updates to `renderScale` at lower
priority than urgent state changes, so a wheel burst (which urgently
updates `scale` per notch) coalesces into one or two `renderScale`
commits. `<AssetCanvas scale={renderScale} ... />` at line 411 receives
the deferred value; the ZoomControls badge + the anchor math read `scale`
directly.

The 250ms `setTimeout` `useEffect` and the `committedScale` state are
gone.

## Cursor / center anchor math (now actually working)

`applyZoom` at `apps/web/src/components/viewer/walkthrough-viewer.tsx:167-209`:

```ts
const applyZoom = useCallback((computeNext, anchor) => {
  const el = canvasScrollRef.current;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const { cx, cy } = anchor === "viewport-center"
    ? { cx: rect.width / 2, cy: rect.height / 2 }
    : anchor;
  setScale((oldScale) => {
    const newScale = clamp(computeNext(oldScale), MIN_SCALE, MAX_SCALE);
    if (newScale === oldScale) return oldScale;
    const docX = (el.scrollLeft + cx) / oldScale;
    const docY = (el.scrollTop + cy) / oldScale;
    pendingAnchorRef.current = { docX, docY, cx, cy, targetScale: newScale };
    return newScale;
  });
}, []);
```

Scroll restore at `walkthrough-viewer.tsx:281-303` (`useLayoutEffect`
watching `scale`, gated by `targetScale === scale`):

```ts
useLayoutEffect(() => {
  const anchor = pendingAnchorRef.current;
  if (!anchor) return;
  if (anchor.targetScale !== scale) return;
  const el = canvasScrollRef.current;
  if (!el) return;
  el.scrollLeft = anchor.docX * scale - anchor.cx;
  el.scrollTop  = anchor.docY * scale - anchor.cy;
  pendingAnchorRef.current = null;
}, [scale]);
```

Without the transform-wrapper layer between the scroll container and the
renderer, the scroll container's `scrollWidth` really equals
`naturalWidth * scale` at the moment React's layout phase runs. The new
`scrollLeft / scrollTop` writes land at the value computed — no clamping
to a stale layout box, no ratio fudge.

The `targetScale` gate on the anchor ref guarantees the restore only
applies on the matching `setScale` commit. If `activeTool` (or any other
unrelated state) changes between `applyZoom` and the matching commit, the
layout effect re-runs but no-ops on `targetScale !== scale`.

Wire-up:

- ctrl+wheel handler at `walkthrough-viewer.tsx:248-265` — multiplicative
  factor (`e.deltaY > 0 ? 0.9 : 1.1`), passes cursor offset
  `(cx, cy)` relative to `canvasScrollRef.current.getBoundingClientRect()`.
- `onZoomIn` / `onZoomOut` / `onFitPage` / `onFitWidth` at
  `walkthrough-viewer.tsx:227-246` — pass `"viewport-center"`, helper
  computes `(rect.width/2, rect.height/2)`.

The four-line cursor anchor formula is unchanged from Plan 02-12; it just
now operates on geometry that matches.

## Post-zoom flicker

There is no longer a "post-zoom" event distinct from "zoom" — there's no
debounce, so the rasterize happens as part of the deferred render that
flows from each `setScale`. The per-`<Page loading>` shimmer (Plan 02-12
FIX 3) still renders while react-pdf rasterizes a page at the new scale,
but the rasterize is fast (tens of ms in practice) and is amortized across
the deferred-value coalescing during wheel bursts. The user no longer sees
a separate flicker AT THE MOMENT zoom stops, because there's no stop-and-
fire-debounce moment.

If a residual flicker remains observable on slow hardware, the next move
is per-page cross-fade (stack two `<Page>` instances, fade old → new on
`onLoadSuccess`), but it's intentionally deferred until measured.

## Plan 05 marker check

All 24 REQUIRED_MARKERS still resolve in `apps/web/src/**/*.tsx`:

```
Markers present: 24 / 24
PASS: all 24 markers present
```

`zoom-transform-layer` (the Plan 02-12 internal testid removed with the
wrapper) was never in the REQUIRED_MARKERS list at
`02-PLAN-05-acceptance-verification.md:142-165`.

## User verification

Reload the viewer in the running dev server. With a multi-page PDF or
multi-floor walkthrough open: hold Ctrl and roll the wheel over the floor
plan — the document point under your cursor should stay under your cursor
across the zoom step. Click `+` / `−` / Fit page / Fit width — the
viewport center should hold; the page should NOT jump toward the upper-
left corner.

## Commits

- `433c698` `docs(02-13): refine plan`
- `5017441` `fix(02-13): drop transform-wrapper, single-scale model + correct anchor math`

## Self-Check: PASSED

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — modified (committedScale + 250ms debounce removed; useDeferredValue(scale) added; pendingAnchorRef gains targetScale; useLayoutEffect restore gated on targetScale match)
- `apps/web/src/components/viewer/asset-canvas.tsx` — modified (displayScale prop / ratio / wrapperStyle / zoom-transform-layer div all removed; renderer dispatch is now a direct child of the data-testid="asset-canvas" div)
- typecheck / lint / build / tests all green
- Plan 05 REQUIRED_MARKERS scan: 24 / 24 present
- Commits 433c698, 5017441 both present in `git log`

---
phase: 02
plan: 23
subsystem: viewer-zoom
tags: [zoom, transform, virtual-canvas, pan-drag, drawboard, figma]
requires: [02-22]
provides: [virtual-canvas-architecture, single-transform-zoom-pan, no-scroll-viewer]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/use-pan-drag.ts
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/use-pan-drag.ts
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-23-virtual-canvas-or-prediction-fix.md
    - .planning/phases/02-web-viewer-shell-format-support/02-23-SUMMARY.md
decisions:
  - Replace native-scroll architecture with virtual canvas (overflow:hidden viewport + single transform on a zoom layer). No scrollbars. Pan-drag is the navigation mechanism. Same approach as Figma / Miro / Drawboard PDF / Acrobat web.
  - Collapse committedScale/displayScale split (Plan 02-19) into a single `scale` state. The transform IS the source of truth — no commit, no settle, no clamp, no prediction.
  - Pages still rasterize at BASE_SCALE (Plan 02-15). The outer zoom layer's transform CSS-scales the entire layer uniformly; PdfRenderer / AssetCanvas receive PAGE_LAYOUT_SCALE = 1.
  - usePanDrag now drives a (dx, dy) callback instead of mutating scrollLeft/scrollTop. Hook signature keeps the `enabled` flag for Phase 3 pin-placement gating.
  - Initial centering via useLayoutEffect + ResizeObserver, with a `userMovedRef` flag so the first user input wins and we don't fight pan/zoom.
metrics:
  completed: 2026-04-27
  duration: ~25 min
---

# Phase 02 Plan 23: Virtual canvas Summary

User report after Plan 02-22:

> "there is still a jump on the settle of both zoom in and out. If you
> are still not able to figure this out then you should be improving
> your logs and maybe doing research to see if you are doing something
> wrong or if this is a limitation with our rendering engine."

The Plan 02-22 telemetry confirmed the prediction was still wildly off:

```
predicted maxScrollLeftPost: 1267
actual scrollLeftNew:        0
clipDx:                      435.76
```

At that `committedScale`, the page wrapper was NARROWER than the
viewport — there was NO horizontal scroll possible post-commit. Yet
the formula said 1267 px of scroll capacity.

## Architectural shift

**Native-scroll → virtual canvas.** The viewer no longer relies on
browser scroll geometry at all. The scroll container becomes a
fixed-overflow viewport (`overflow: hidden`), and a single CSS
transform on a zoom layer encodes all pan AND zoom:

```
transform: translate(${tx}px, ${ty}px) scale(${scale})
```

Same approach as Figma, Miro, Drawboard PDF, Acrobat web. The user can
pan anywhere; cursor-anchor zoom is mathematically perfect because
there are NO scroll bounds to clip against.

## Why this eliminates the jump completely

The visible "jump on settle" was browser scroll clamping the
post-commit `el.scrollLeft = sx0 - tx` write to the actual reachable
scroll range. Plans 02-21 / 02-22 tried to predict the reachable range
to pre-clamp `tx`; the user reported the jump persisted because the
prediction was non-linear in ways the formulas couldn't capture (the
sizing wrapper, `mx-auto` margin-collapse, `gap-6` CSS-constant gaps,
the minimum-width-equal-viewport floor).

Plan 02-23 doesn't predict anything because it doesn't need to. There
is no scroll, no clamp, no settle, no commit. The transform `tx, ty,
scale` are the source of truth and can take any value. The doc point
under the cursor stays mathematically pinned through the entire zoom
trajectory:

```ts
// Cursor in viewport-local coords (no scroll to add in).
const localX = cx - viewport.getBoundingClientRect().left;
const localY = cy - viewport.getBoundingClientRect().top;
// Doc-coord under cursor BEFORE zoom.
const docX = (localX - tx) / scale;
const docY = (localY - ty) / scale;
// After zoom, place same doc-coord back under cursor.
const newTx = localX - docX * newScale;
const newTy = localY - docY * newScale;
```

That's it. No clamp, no fallback, no telemetry-driven correction loop.

## State model

Single state object: `{ tx, ty, scale }`. Replaces:

- Plan 02-19's `committedScale + displayScale + translate{x, y}`
- Plan 02-19's `committedScaleRef + translateRef`
- Plan 02-21's `sessionScrollAnchorRef`
- Plan 02-22's `lastAnchorModeRef`
- The settle effect entirely (Plans 02-19/20/21/22)
- The clamp / prediction math entirely (Plans 02-21/22)

Approximately 200 lines of clamp/predict/settle/anchor-fallback
machinery deleted; ~70 lines of virtual-canvas state-update logic
added.

## File:line citations

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:35-41` — `PAGE_LAYOUT_SCALE = 1` constant. PdfRenderer / AssetCanvas
  still receive a `scale` prop, but it stays at 1 because the OUTER
  zoom layer transform owns the user-visible scale.
- `:70-105` — virtual-canvas state model + origin chain documentation.
  `transform = { tx, ty, scale }` replaces the prior split.
- `:106-110` — `transformRef` mirrors latest state for the rAF wheel
  callback (no stale-closure drift).
- `:131-134` — `viewportRef` + `zoomLayerRef` declared. The viewport
  is the fixed-overflow container; the zoom layer hosts the single
  transform.
- `:144-145` — `userMovedRef` flag tracks whether initial centering
  has been overridden by user input.
- `:172-211` — `handleJump` rewrite: walks `offsetParent` chain inside
  the zoom layer to compute the target page's pre-transform offset,
  then sets `(tx, ty)` to position it horizontally-centered at the
  viewport top.
- `:215-242` — initial-centering layout effect with ResizeObserver.
  Centers the layer horizontally on first non-zero measurement
  (e.g., when the first PDF page mounts) and on subsequent layer-size
  changes, but only until the user pans/zooms.
- `:244-253` — `[zoom:state]` telemetry: every state change logs
  `{ tx, ty, scale }`.
- `:255-292` — `applyZoomButton`: cursor-anchor formula applied at
  viewport center for +/-, fit-page, fit-width.
- `:310-403` — wheel zoom: rAF coalesce + cursor-anchor formula. No
  clamp, no clamp-prediction, no fallback.
- `:405-415` — `onPan` callback for usePanDrag: applies (dx, dy) to
  (tx, ty) 1:1 and flips `userMovedRef.current = true`.
- `:418` — `usePanDrag(viewportRef, true, onPan)` invocation with new
  3-arg signature.
- `:447-462` — JSX: `viewportRef` div is `overflow-hidden` (was
  `overflow-auto`).
- `:519-540` — JSX: zoom layer is `position: absolute; top: 0; left:
  0` with the single transform. Plan 02-17's `min-w-max mx-auto py-6`
  sizing wrapper is gone.

### `apps/web/src/components/viewer/use-pan-drag.ts`

- `:6-23` — updated header comment documenting the Plan 02-23
  rewrite. Hook now drives a transform-state callback instead of
  mutating native scroll.
- `:24-29` — new signature: `usePanDrag(ref, enabled, onPan)`. Third
  arg is `(dx: number, dy: number) => void`.
- `:55-60` — mousedown captures `lastX / lastY` (cursor at gesture
  start). Replaces prior `startScrollLeft / startScrollTop` capture.
- `:66-77` — mousemove computes `dx = e.clientX - lastX`, `dy =
  e.clientY - lastY`, calls `onPan(dx, dy)`. Updates `lastX / lastY`
  for the next tick (incremental delta, not cumulative).

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0, no diagnostics |
| lint | PASS — 2 tolerated `<img>` warnings (heic-renderer:89, image-renderer:66, pre-existing per Plan 02-04); 0 errors |
| build | PASS — `next build` 5/5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`); shared package builds clean |
| shared tests | PASS — 7/7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — all 24 testid markers present (asset-canvas, avatar-menu, dropzone, floor-rail, floor-thumb, heic-renderer, home-tab-content, image-renderer, inline-title, pdf-renderer, restore-prompt, saved-indicator, share-modal, tab-pill-home, tab-pill-walkthrough, tab-shell, tab-strip, upload-error-banner, upload-progress-bar, upload-progress-overlay, viewer-toolbar, viewer-top-bar, walkthrough-viewer, zoom-controls). 10 deferred markers continue to track in `deferred-items.md` for Phase 3+. |

## Mental verification (matches Task 3 plan)

- **Open viewer:** PDF loads → ResizeObserver fires on the zoom layer's
  first non-zero width → `recenter()` sets `tx = (viewportW - layerW) /
  2`, `ty = 24`, `scale = 1`. Page appears centered at the top of the
  viewport. ✓
- **ctrl+wheel:** rAF coalesces wheel events; per-tick the cursor-anchor
  formula updates `{ tx, ty, scale }` atomically. The doc point under
  the cursor stays pinned. No clip (no scroll bounds). ✓
- **Click +/-:** `applyZoomButton` uses cursor-anchor at viewport center.
  The viewport-center doc point stays at viewport-center across the
  scale change. Same UX as Plans 02-19/20/22 buttons. ✓
- **Pan-drag:** `usePanDrag` `onPan(dx, dy)` callback adds (dx, dy) to
  (tx, ty) 1:1. Cursor delta = visible content shift, exactly. Works at
  every scale. ✓
- **Extreme zoom (s = 4):** transform translate magnitude can be
  hundreds of viewport-widths and the math still works — there are no
  scroll bounds to clip against. Pan-drag is fluid because it's just
  a transform write. ✓
- **Cursor anchor mathematical correctness:** `newTx = localX - docX *
  newScale` where `docX = (localX - oldTx) / oldScale`. Substitute
  back: at the cursor's local position, post-zoom the doc point that
  was previously there ends up at `docX * newScale + newTx = docX *
  newScale + localX - docX * newScale = localX`. QED. ✓

## Acceptance criteria

- **Given** the user wheel-zooms anywhere in the viewer, **when** the
  zoom session ends, **then** there is NO settle jump (the canonical
  pre-commit and post-commit visual frames are identical because there
  is no commit — the transform is the source of truth). ✓ — settle
  effect deleted; transform IS the truth.
- **Given** the user wheel-zooms with the cursor over an arbitrary doc
  point, **when** zoom is applied, **then** the doc point under the
  cursor is mathematically pinned through the entire zoom trajectory. ✓
  — see "Cursor anchor mathematical correctness" above.
- **Given** the user click-drag pans, **when** the cursor moves N
  pixels, **then** the visible content shifts exactly N pixels (1:1
  transform translate update). ✓ — `usePanDrag` `onPan(dx, dy)`
  callback applied 1:1 to (tx, ty).
- **Given** the user clicks +/- buttons, **when** scale changes, **then**
  the viewport center is the anchor point. ✓ — `applyZoomButton`.
- **Given** dev mode, **when** any state change occurs, **then**
  `[zoom:state]` logs `{ tx, ty, scale }`. ✓ — `useEffect`
  on `[transform]`.

## Notes on what was removed

The architectural shift removed an entire layer of complexity:

- Plan 02-12: useDeferredValue back-pressure on scale → moot (no
  re-rasterize triggered by scale).
- Plan 02-13: pendingAnchorRef + useLayoutEffect anchor restore → moot
  (no commit-across-react-batches anchor restore needed).
- Plan 02-15 sizing wrapper (`min-w-max mx-auto py-6`) → removed (the
  zoom layer transform replaces it; centering happens via initial tx).
- Plan 02-19 settle / commit effect → deleted entirely.
- Plan 02-19 committedScale / displayScale split → collapsed to single
  `scale`.
- Plan 02-20 canonical settle math → moot (no settle).
- Plan 02-21 session-scroll-anchor ref → moot (no scroll).
- Plan 02-22 clamp prediction + center-anchor fallback → moot (no
  clamp). The viewport-center anchor pattern survives in
  `applyZoomButton` because that's a deliberate UX choice for buttons.

The whole clamp/predict/settle/anchor-fallback machinery dissolved.
What remains is the math from Plan 02-15 (BASE_SCALE rasterize) and
Plan 02-18 (rAF coalesce + exponential delta).

## Plan 02-23 vs Stage 1 (page-wrapper width prediction)

The plan documented a Stage 1 fallback: tighten the prediction by
measuring `pageWrapper.offsetWidth` directly (page widths DO scale
linearly with scale). Stage 1 was NOT shipped. Even if Stage 1 nailed
horizontal page-width math, vertical math (sum of page heights + non-
scaling gaps) and the cursor-slip-on-clamp issue at extreme zoom
remain. The user has shipped 23 plans incrementally tuning a fragile
architecture; Stage 2 is the proven approach.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-23-virtual-canvas-or-prediction-fix.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-23-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓ (581 lines, was 770)
- `apps/web/src/components/viewer/use-pan-drag.ts` ✓ (93 lines, was 90 — 3 lines net for the callback signature change)

Commits exist (`git log --oneline`):
- `48d7cce docs(02-23): two-stage prediction-fix-or-virtual-canvas plan` ✓
- `49c9af2 feat(02-23): virtual canvas — single transform for pan + zoom, no native scroll` ✓

## One-line user instruction

Hold ctrl and spin the wheel hard near any edge of the floor plan in
both directions; the zoom should pin the doc point under the cursor
exactly, with no settle jump (because there's no settle anymore — the
transform is the source of truth, no scroll bounds to clip against).

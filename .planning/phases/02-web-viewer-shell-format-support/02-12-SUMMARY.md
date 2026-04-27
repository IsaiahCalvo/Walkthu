---
phase: 02
plan: 12
subsystem: web/viewer
tags: [viewer-ux, zoom, canvas, performance, react-pdf]
dependency_graph:
  requires: [02-11]
  provides:
    - "Smooth zoom: ctrl+wheel applies a CSS transform during interaction (GPU compositor at frame rate, no rasterization). After 250ms of stillness, react-pdf re-rasterizes once at the new scale and the wrapper transform resets to 1.0."
    - "Cursor-centric zoom: the document point under the cursor stays under the cursor across the zoom step. +/- and fit-page/fit-width buttons anchor at viewport center."
    - "Multiplicative zoom step (factor 0.9 / 1.1) for uniform feel across the [0.25, 4] range."
    - "Page-loading shimmer placeholders in PDF/image/HEIC renderers — no more 'Loading page N…' text fallback."
  affects: [walkthrough-viewer, asset-canvas, pdf-renderer, image-renderer, heic-renderer]
tech_stack:
  patterns:
    - "Cheap-transform-during-interaction, high-quality-rasterize-on-rest. Two scale states: `scale` (target, drives UI + the CSS transform ratio) and `committedScale` (the value react-pdf is currently rasterized at). A 250ms debounce promotes target to committed, so re-rasterization happens once per zoom burst instead of once per wheel notch."
    - "Cursor anchor math: oldDocX = (scrollLeft + cx) / oldScale; oldDocY = (scrollTop + cy) / oldScale; on the new scale, set scrollLeft = oldDocX * newScale - cx and scrollTop = oldDocY * newScale - cy. Stash the anchor on a ref during applyZoom; useLayoutEffect watching scale restores scroll after the React commit, before paint — single composited frame, no jitter."
    - "Single applyZoom helper used by both the ctrl+wheel handler (cursor anchor) and the +/- / fit buttons (viewport-center anchor). Buttons can't sample a cursor, so anchoring at viewport center keeps the user's focus stable instead of jumping to (0, 0)."
    - "Skeleton placeholder pattern: `animate-pulse` shimmer sized to US Letter portrait at the current scale (612 × 792 px) so there's no layout shift when the bitmap arrives."
key_files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/asset-canvas.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/image-renderer.tsx
    - apps/web/src/components/viewer/heic-renderer.tsx
  created: []
decisions:
  - "Combine FIX 1 + FIX 2 into a single commit. The transform-ratio wrapper math depends on the new dual-scale state shape, and the cursor-anchor useLayoutEffect needs the new state to be in place to subscribe to. Splitting them would land a non-functional intermediate step."
  - "Multiplicative step (factor 0.9 / 1.1) instead of additive (±0.1). Additive feels coarse near scale=0.25 (40% step!) and fine near scale=4 (2.5% step). Multiplicative is uniform across the full range — every notch feels the same."
  - "Buttons anchor at viewport center, not (0, 0). The original implementation's setScale-without-anchor-restoration left scrollLeft/scrollTop at their pre-zoom values, which is equivalent to anchoring at (0, 0) — the page jumps to the upper-left corner. Anchoring at the viewport center is the only sensible default for a button click since there's no cursor to read."
  - "useLayoutEffect for scroll restore. Runs synchronously after layout, before paint — so the user sees a single composited frame with the new zoom + corrected scroll position, not a flicker from (oldScale, oldScroll) → (newScale, oldScroll) → (newScale, newScroll). The component is `\"use client\"` so the SSR warning doesn't apply."
  - "Width compensation (`width: ${ratio * 100}%`) on the transform wrapper. Without it, when the wrapper scales above 1.0 the layout box stays the same size while the visual rendering grows — the scroll container would clip the visually-larger content. With it, the scroll container's overflow math matches what the user sees. When ratio === 1 (steady state), wrapper style is undefined to avoid sub-pixel rounding drift on the natural sizing."
  - "Shimmer dimensions hard-coded to 612 × 792 px (US Letter portrait, pdf.js units). The real bitmap replaces this on render so any close-enough aspect works; we just need to avoid a 0-height collapse + content-shift. Multiplied by the current scale so the placeholder approximates the eventual rasterized size."
  - "No vitest coverage for any of these. DOM scroll math, requestAnimationFrame timing, useLayoutEffect ordering, and CSS transform compositing are all areas jsdom only stubs. Visual + manual verification is the right gate, consistent with Plan 02-10 / 02-11 precedent for canvas-interaction work."
metrics:
  completed: 2026-04-27
---

# Phase 02 Plan 12: Zoom Polish Summary

User report: "Zoom seems very jumpy. It's not a smooth zoom in or out, and it's not cursor-centric. I would love for it to be cursor-centric zoom in and out. What happens is when I zoom, the page goes away and then reappears at the proper zoom. It goes blank and then comes in. It just becomes very choppy."

Three fixes ship in this plan. Tools-don't-work and slow first-time PDF/HEIC load are explicitly out of scope (Phase 3 wires the tools; Phase 6 owns the perf gate).

## FIX 1 — CSS-transform zoom layer + debounced re-rasterize

### The bug

`apps/web/src/components/viewer/walkthrough-viewer.tsx` passed `scale` directly to `<AssetCanvas scale={scale} />`, which forwarded it to `<PdfRenderer scale={scale} />`, which forwarded it to react-pdf's `<Page scale={scale} />`. react-pdf re-rasterizes the page bitmap on every `scale` prop change — that's the blank-then-reappear gap the user observed during interactive zoom.

### The fix

Two-state zoom (`apps/web/src/components/viewer/walkthrough-viewer.tsx:69-74`):

- `scale` — user-visible target. Updates immediately on every zoom interaction, drives the ZoomControls badge + the CSS transform ratio.
- `committedScale` — the scale react-pdf is currently rasterized at. Trails `scale` by 250ms.

A `useEffect` watching `scale` schedules a 250ms `setTimeout` to update `committedScale`; the cleanup function cancels the timeout on each scale change (standard debounce pattern, `walkthrough-viewer.tsx:243-251`).

`<AssetCanvas>` accepts both values (`apps/web/src/components/viewer/asset-canvas.tsx:23-43`). It wraps the renderer dispatch in a `<div data-testid="zoom-transform-layer">` whose style is:

```ts
{
  transformOrigin: "top left",
  transform: `scale(${displayScale / committedScale})`,
  width: `${100 * (displayScale / committedScale)}%`,
}
```

When `displayScale === committedScale` (steady state) the wrapper style is `undefined` — no transform, no width override, identical to the pre-Plan-02-12 layout.

During interactive zoom: only the CSS transform changes. The browser's GPU compositor handles transform at frame rate — no rasterization, no blank, no flicker. After 250ms of stillness: the debounce fires, `committedScale` catches up to `scale`, react-pdf re-rasterizes once at the new value, the wrapper's transform ratio resets to 1.0, and the page is now pixel-crisp at the new zoom.

The width compensation is necessary because CSS `transform` doesn't expand the element's layout box — without it, the scroll container would clip the visually-larger content during the 250ms debounce window. With it, the scroll container's overflow math matches what the user sees.

## FIX 2 — Cursor-centric zoom + multiplicative step

### The bug

The original wheel handler (`apps/web/src/components/viewer/walkthrough-viewer.tsx:142-159` pre-refactor) did `setScale(s + step)` only — no scroll adjustment. Setting scale without restoring scroll is equivalent to anchoring at (0, 0): the document content under the cursor moves elsewhere on the page, forcing the user to re-pan after every zoom.

Additive step `±0.1` also feels uneven: 40% jump when going from 0.25 → 0.35, but only 2.5% when going from 4.0 → 3.9.

### The fix

Shared `applyZoom(computeNext, anchor)` helper (`walkthrough-viewer.tsx:158-184`):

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
    pendingAnchorRef.current = { docX, docY, cx, cy };
    return newScale;
  });
}, []);
```

After the `setScale`, a `useLayoutEffect` watching `scale` reads `pendingAnchorRef`, computes the new scroll positions, applies them, and clears the ref (`walkthrough-viewer.tsx:230-241`):

```ts
useLayoutEffect(() => {
  const anchor = pendingAnchorRef.current;
  if (!anchor) return;
  const el = canvasScrollRef.current;
  if (!el) return;
  el.scrollLeft = anchor.docX * scale - anchor.cx;
  el.scrollTop = anchor.docY * scale - anchor.cy;
  pendingAnchorRef.current = null;
}, [scale]);
```

`useLayoutEffect` fires synchronously after layout, before paint — so the user sees a single composited frame with the new zoom + corrected scroll position, not a two-step (zoom-then-jump) flash.

The four-line cursor anchor formula:

```
oldDocX = (scrollLeft + cx) / oldScale
oldDocY = (scrollTop + cy) / oldScale
newScrollLeft = oldDocX * newScale - cx
newScrollTop  = oldDocY * newScale - cy
```

Wire-up:

- ctrl+wheel handler (`walkthrough-viewer.tsx:213-225`) uses multiplicative factor (`e.deltaY > 0 ? 0.9 : 1.1`) and passes the cursor offset `(cx, cy)` as the anchor.
- `onZoomIn` / `onZoomOut` / `onFitPage` / `onFitWidth` (`walkthrough-viewer.tsx:186-208`) pass `"viewport-center"` so the helper computes the anchor from the scroll container's getBoundingClientRect.

Net result: ctrl+wheel feels uniform across the full [0.25, 4] range; the document point under the cursor stays under the cursor; +/- and fit buttons anchor at viewport center instead of (0, 0).

## FIX 3 — Page-loading shimmer skeletons

### The bug

react-pdf's per-`<Page>` `loading` prop, plus `image-renderer.tsx`'s lack of any loading state, plus `heic-renderer.tsx`'s "Decoding HEIC…" text fallback all amounted to: bland text or nothing while bitmaps load. No size hint, so the layout shifts when the bitmap arrives.

### The fix

Shared shimmer dimensions: 612 × 792 px (US Letter portrait, pdf.js units), times scale where applicable, with `animate-pulse rounded bg-[var(--bg-elev-1)]` so the placeholder matches the design system.

- `pdf-renderer.tsx:25-37` — shared `PageShimmer` component takes `scale` and applies it to width/height. Used for both `<Document loading>` and per-`<Page loading>` (`pdf-renderer.tsx:60` and `:80`).
- `image-renderer.tsx:42-77` — split `png/jpeg/webp` into a `RasterImage` subcomponent with sibling shimmer + `<img>` inside a `relative inline-block` parent. The shimmer drops on the `<img>` `onLoad` event; the `<img>` fades up via opacity toggle.
- `heic-renderer.tsx:73-83` — replaced the "Decoding HEIC…" text fallback with the same shimmer form.

## Plan 05 marker check

All 24 REQUIRED_MARKERS still resolve in `apps/web/src/**/*.tsx`. Output of the marker scan:

```
PASS: all 24 markers present
```

## User verification

Reload the viewer in the running dev server. Hold Ctrl and roll the mouse wheel over the floor plan — the page should zoom smoothly under the cursor (no blank-then-reappear, the document point under your cursor stays under your cursor), and after you stop scrolling for a beat the page should crisp up to a sharp render. The +/- and fit-page/fit-width buttons should zoom toward the viewport center instead of snapping the page to the upper-left corner.

## Commits

- `4d448cb` docs(02-12): zoom polish plan
- `3356907` feat(02-12): cursor-centric zoom + debounced re-rasterize
- `09fab02` feat(02-12): page-loading skeleton in PDF/image/HEIC renderers

## Self-Check: PASSED

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — modified (dual-scale state + applyZoom helper + useLayoutEffect scroll restore + 250ms debounce)
- `apps/web/src/components/viewer/asset-canvas.tsx` — modified (transform-ratio wrapper + width compensation)
- `apps/web/src/components/viewer/pdf-renderer.tsx` — modified (shared PageShimmer)
- `apps/web/src/components/viewer/image-renderer.tsx` — modified (RasterImage subcomponent + shimmer + onLoad fade-in)
- `apps/web/src/components/viewer/heic-renderer.tsx` — modified (text fallback → shimmer)
- typecheck / lint / build / tests all green
- Plan 05 REQUIRED_MARKERS scan: 0 missing
- Commits 4d448cb, 3356907, 09fab02 all present in `git log`

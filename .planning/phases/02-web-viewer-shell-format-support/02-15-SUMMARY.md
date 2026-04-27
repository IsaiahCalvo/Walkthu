---
phase: 02
plan: 15
subsystem: web/viewer
tags: [viewer-ux, zoom, react-pdf, css-transform, smooth-zoom]
dependency_graph:
  requires: [02-14]
  provides:
    - "PDF zoom is smooth at every userScale in [0.25, 4.0] — react-pdf rasterizes ONCE per page on initial mount, never again. All user zoom is pure CSS transform on a per-page wrapper, handled by the browser compositor on the GPU."
    - "Per-page natural dimensions captured from <Page onLoadSuccess>.originalWidth/originalHeight (PageCallback in react-pdf v10) and used to size both the layout wrapper (naturalW × userScale) and the bitmap wrapper (naturalW × BASE_SCALE)."
    - "Plan 02-14 two-slot crossfade scaffolding removed wholesale. Single <Page> per page, mounted at constant scale={BASE_SCALE}, never remounted on user zoom."
  affects: [pdf-renderer]
tech_stack:
  added: []
  patterns:
    - "Adobe Acrobat web / Drawboard pattern: render once at fixed BASE_SCALE, CSS-transform for ALL user zoom. baseScale is a MODULE CONSTANT (not state/prop) so react-pdf's internal canvas re-key (Page.js:189-200, key = `${pageIndex}@${scale}/${rotate}`) never fires on user zoom."
    - "Per-page DOM shape: <outer style='width: naturalW * userScale, height: naturalH * userScale, position: relative, overflow: hidden'><inner style='width: naturalW * BASE_SCALE, height: naturalH * BASE_SCALE, transform: scale(userScale / BASE_SCALE), transform-origin: top left, position: absolute, top: 0, left: 0'><Page scale={BASE_SCALE} ... /></inner></outer>."
    - "Outer wrapper drives parent scroll geometry (scrollWidth = naturalW * userScale exactly), so the Plan 02-13 cursor-anchor / scroll-restore math in walkthrough-viewer.tsx works without any change."
    - "Shimmer renders inside the inner wrapper (so it's CSS-scaled by the same `ratio` as the bitmap will be), sized at renderW × renderH; visually fills the outer wrapper's userScale × natural box."
key_files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-15-base-scale-css-zoom.md
    - .planning/phases/02-web-viewer-shell-format-support/02-15-SUMMARY.md
decisions:
  - "Picked Adobe / Drawboard 'render once at base scale + CSS-transform for user zoom' over (a) Plan 02-12 column-level transform-wrapper (broke against multi-floor flex layout, made cursor anchor math wrong), (b) Plan 02-14 two-slot crossfade (still rerasterizes on every userScale change, just hides it behind opacity — the swap moment and the transform-stretch fallback during the hidden render are themselves perceptible), and (c) hand-rolled pdfjs-dist (bigger refactor, loses Document lifecycle). The base-scale model is the only one that achieves ZERO rerasterize on user zoom by construction, which is the only way to guarantee no perceptible work on the main thread during zoom."
  - "BASE_SCALE = 2.0 as a module constant. The 2× factor renders bitmaps at twice natural size — at userScale=1 the bitmap is CSS-downscaled 2× (sharper than rendering at 1× would be on HiDPI screens); at userScale=4 (MAX_SCALE) the bitmap is CSS-upscaled 2× (mildly blurry, but ZERO rerasterize). The phase bar ('demo without embarrassment' per CONTEXT.md) accepts mild blur at the extreme zoom in exchange for zero flicker across the entire range."
  - "Skip the optional dynamic-base-scale upgrade (a 500ms debounce that bumps activeBaseScale to userScale when userScale > activeBaseScale * 1.25). It would be ONE rerasterize at the new ceiling rather than zero, and add useState/useEffect/setTimeout machinery for a marginal upscale-blur improvement at userScale > 2.5. Document the trade-off and revisit only if the user reports the high-zoom blur as a demo gap."
  - "Render <Page> inside the inner CSS-transform wrapper unconditionally (not gated on naturalSize). Pre-onLoadSuccess we use SHIMMER_WIDTH/HEIGHT as fallback inner dims; pdf.js fires onLoadSuccess in a few ms and the wrapper re-sizes to the real bitmap dims. The alternative — gating on naturalSize and mounting <Page> at a different DOM position pre/post-load — would cause a remount on capture, which would itself rerasterize. The unconditional path keeps a single <Page> mount for the page's whole lifetime."
  - "Shimmer sized at renderW × renderH (BASE_SCALE × natural), NOT at outer dims (userScale × natural). Because the shimmer renders INSIDE the inner CSS-transform wrapper, it's CSS-scaled by the same `ratio` as the bitmap will be; rendering at renderW × renderH and CSS-scaling by ratio produces userScale × natural visible size — identical to outer."
  - "image-renderer.tsx and heic-renderer.tsx unchanged — verified they don't pass scale to anything that rerasterizes (in fact, they don't receive scale at all from asset-canvas.tsx; image floors don't zoom). Logged the no-zoom-on-image-floors gap to deferred-items.md as a Phase 03 wiring task."
  - "walkthrough-viewer.tsx unchanged — Plan 02-13 cursor-anchor math + Plan 02-14 viewport-center model work as-is against the new layout because the outer wrapper's width/height grow exactly with userScale, so scroll container's content geometry matches what `(scrollLeft + cx) / oldScale` assumes."
metrics:
  start_time: "2026-04-27T19:34:56Z"
  duration_minutes: ~5
  tasks_completed: 4
  files_modified: 1
  files_created: 2
---

# Phase 02 Plan 15: Smooth PDF zoom via base-scale render + CSS transform

**One-liner:** Final fix for PDF zoom flicker — render `<Page>` ONCE at a fixed `BASE_SCALE = 2.0` and CSS-transform a per-page wrapper for ALL user zoom; zero rerasterize at any userScale in [0.25, 4.0], handled by the GPU compositor instead of pdf.js.

## The architecture (one paragraph)

Real PDF viewers (Adobe Acrobat web, Drawboard) achieve smooth zoom by rasterizing the page bitmap ONCE at a fixed high "base scale" and using pure CSS `transform: scale()` for ALL user zoom. The `<Page scale={BASE_SCALE}>` prop is set once at mount and never changes during user zoom — the browser compositor handles transform at GPU speed → zero rasterize, zero flicker, zero work on the main thread. We use `BASE_SCALE = 2.0` as a module constant (NOT useState/prop, because react-pdf re-keys its internal `<Canvas>` whenever the `scale` prop changes — `node_modules/react-pdf/dist/Page.js:189-200` keys by `${pageIndex}@${scale}/${rotate}`). Per-page `naturalW` / `naturalH` come from `<Page onLoadSuccess>` reading `p.originalWidth` / `p.originalHeight` (`PageCallback` in `node_modules/react-pdf/dist/shared/types.d.ts:54-58`). The outer wrapper is sized at `naturalW * userScale × naturalH * userScale` (visible size; drives parent scroll); the inner wrapper is sized at `naturalW * BASE_SCALE × naturalH * BASE_SCALE` (bitmap size) and CSS-scaled by `ratio = userScale / BASE_SCALE`.

## Math reference

```
baseScale  = 2.0                     // module constant
userScale  = current zoom            // prop from walkthrough-viewer.tsx
ratio      = userScale / baseScale
layoutW    = naturalW * userScale    // outer (visible)
layoutH    = naturalH * userScale
renderW    = naturalW * baseScale    // inner (bitmap)
renderH    = naturalH * baseScale
```

Inner is `position: absolute; top: 0; left: 0; transform-origin: top left;`. Outer is `position: relative; overflow: hidden`. After CSS scale, inner's visible size = `renderW * ratio = naturalW * userScale = layoutW` ✓.

## Rollback of Plan 02-14

The Plan 02-14 `<CrossfadePage>` (lines 130-307 of the prior `pdf-renderer.tsx`) is replaced wholesale. Removed:
- `scaleA` / `scaleB` state.
- `activeSlot: "A" | "B"` state.
- `liveScaleRef` and `activeSlotRef` refs.
- The two `<Page>` slot wrappers and their CSS opacity / transform machinery.
- `handleSlotRenderSuccess` swap logic.

The plan's stated benefit (zero blank frame) is preserved BY CONSTRUCTION in the new model: there is no rerasterize at all on user zoom, so there is no window in which the canvas is blank.

## Implementation citations

- `apps/web/src/components/viewer/pdf-renderer.tsx:32` — `BASE_SCALE = 2.0` module constant.
- `apps/web/src/components/viewer/pdf-renderer.tsx:142-217` — `BaseScalePage` component (the new per-page renderer).
- `apps/web/src/components/viewer/pdf-renderer.tsx:149-152` — per-page `naturalSize` state.
- `apps/web/src/components/viewer/pdf-renderer.tsx:156-157` — `outerWidth` / `outerHeight` = `naturalW * userScale`.
- `apps/web/src/components/viewer/pdf-renderer.tsx:163-167` — `renderWidth` / `renderHeight` = `naturalW * BASE_SCALE`; `ratio = userScale / BASE_SCALE`.
- `apps/web/src/components/viewer/pdf-renderer.tsx:181-190` — inner wrapper with `transform: scale(ratio); transform-origin: top left; position: absolute`.
- `apps/web/src/components/viewer/pdf-renderer.tsx:192-213` — single `<Page>` at `scale={BASE_SCALE}`; `onLoadSuccess` captures `originalWidth` / `originalHeight`.
- `apps/web/src/components/viewer/pdf-renderer.tsx:101` — call site uses stable `key={i}` per page; React doesn't unmount the page on scale change.

## Verification

- **typecheck:** `apps/web && npm run typecheck` — green
- **lint:** `apps/web && npm run lint` — green (only the two pre-existing `<img>` Next warnings on heic-renderer.tsx and image-renderer.tsx; unchanged from 02-14)
- **build:** `apps/web && npm run build` — green, all 5 routes generated
- **test:** `npm test --workspaces --if-present` — 7 files / 46 tests pass in `packages/shared`
- **Plan 05 REQUIRED_MARKERS scan:** all 24 present in `apps/web/src/**/*.tsx`

## Mental walk-through across the zoom range

| userScale | ratio (= userScale / 2.0) | What the user sees |
|-----------|---------------------------|--------------------|
| 0.25 | 0.125 | Bitmap CSS-downscaled 8×; very crisp on HiDPI; tiny page; no rerasterize |
| 0.5 | 0.25 | Bitmap CSS-downscaled 4×; very crisp; small page; no rerasterize |
| 1.0 | 0.5 | Bitmap CSS-downscaled 2×; sharper than rendering at 1× would be on HiDPI; identical visible size to pre-02-15; no rerasterize |
| 1.5 | 0.75 | Bitmap CSS-downscaled 1.33×; sharp; no rerasterize |
| 2.0 | 1.0 | Bitmap shown 1:1, native pixels; sharpest possible; no rerasterize |
| 3.0 | 1.5 | Bitmap CSS-upscaled 1.5×; mildly blurry but no rerasterize, no flicker |
| 4.0 | 2.0 | Bitmap CSS-upscaled 2×; visibly blurry but no rerasterize, no flicker |

**At every transition between any two adjacent rows, `<Page scale={BASE_SCALE}>` is referentially unchanged → react-pdf does NOT remount its canvas. Only the outer wrapper's width/height grow/shrink and the inner wrapper's `transform` updates, both of which the browser compositor handles on the GPU.**

## Manual test instruction

> Run `apps/web && npm run dev`, open a walkthrough with a multi-page PDF floor plan, ctrl+wheel zoom anywhere on the canvas — the page should grow/shrink toward viewport center perfectly smoothly with NO flicker, NO shimmer, NO perceptible pause across the entire `[0.25, 4]` range. The +/-, fit-page, fit-width buttons should feel identical.

## Self-Check: PASSED

- File modified: `apps/web/src/components/viewer/pdf-renderer.tsx` — FOUND
- File created: `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-15-base-scale-css-zoom.md` — FOUND
- File created: `.planning/phases/02-web-viewer-shell-format-support/02-15-SUMMARY.md` — FOUND (this file)
- Commit `a55cf23` (plan doc) — FOUND
- Commit `1193f79` (feat 02-15) — FOUND

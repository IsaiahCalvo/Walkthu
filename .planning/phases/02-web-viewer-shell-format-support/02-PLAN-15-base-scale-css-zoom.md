---
id: 02-15
phase: 02
plan: 15
title: Smooth PDF zoom — render once at base scale, CSS-transform for user zoom
type: fix
autonomous: true
depends_on: [02-14]
requirements: []
---

# Plan 02-15 — Smooth PDF zoom (Adobe / Drawboard pattern)

## Objective

Make ctrl+wheel and +/- / fit-page / fit-width PDF zoom **smooth — no flicker, no
shimmer, no perceptible pause** at any scale in `[0.25, 4]`. The Phase 2 demo bar
("demo without embarrassment") treats smooth zoom as a baseline requirement, not
a polish item.

User report after Plan 02-14:

> "Better but still not smooth. I need a smooth zoom. This is not a difficult
> thing; smooth zoom is a requirement."

Plans 02-12 (transform-wrapper), 02-13 (rollback), and 02-14 (two-slot crossfade)
have all attempted to paper over react-pdf's per-scale canvas remount. Each
shipped a regression: 02-12 had post-debounce shimmer flash, 02-14 still flickers
because the passive slot's invisible re-rasterize takes ~tens of ms during which
the active wrapper's `transform: scale(ratio)` is the only thing painted, and
the swap moment is itself perceptible. **Stop iterating on those approaches.**

## Architecture (Adobe Acrobat web / Drawboard pattern)

The right model — used by every production-grade PDF viewer — is to **rasterize
the page bitmap ONCE at a fixed high "base scale" and use pure CSS
`transform: scale(...)` for ALL user zoom**. react-pdf's `<Page scale=>` prop is
set once at mount and never changes during normal user zoom. The browser's
compositor handles `transform` at GPU speed → zero rasterize, zero flicker, zero
work on the main thread.

### Math

```
baseScale  = 2.0                 // module constant — twice natural page size for HiDPI sharpness
userScale  = current zoom        // prop from walkthrough-viewer.tsx (already useDeferredValue'd)
ratio      = userScale / baseScale
layoutW    = naturalW * userScale   // VISIBLE size — drives parent scroll geometry
layoutH    = naturalH * userScale
renderW    = naturalW * baseScale   // BITMAP size (what react-pdf rasterizes)
renderH    = naturalH * baseScale
```

`naturalW` / `naturalH` come from `<Page onLoadSuccess>` — the `PageCallback`
exposes `originalWidth` / `originalHeight` (the scale=1 size). See
`node_modules/react-pdf/dist/Page.d.ts:149` (`onLoadSuccess?: OnPageLoadSuccess`)
and `node_modules/react-pdf/dist/shared/types.d.ts:54-58`
(`PageCallback = PDFPageProxy & { originalWidth: number; originalHeight: number; ... }`).

### DOM shape

```tsx
// Outer wrapper — reserves layout space at the user-visible size.
// This is what the parent scroll container measures (scrollWidth / scrollHeight).
<div style={{ width: layoutW, height: layoutH, position: 'relative', overflow: 'hidden' }}>

  // Inner wrapper — sized to the bitmap's natural pixels, CSS-scaled by ratio.
  <div style={{
    width: renderW,
    height: renderH,
    transform: `scale(${ratio})`,
    transformOrigin: 'top left',
    position: 'absolute',
    top: 0,
    left: 0,
  }}>

    <Page scale={baseScale} pageNumber={i + 1} ... />

  </div>
</div>
```

### Why this is correct vs Plan 02-12 / 02-14

- Plan 02-12 wrapped the WHOLE column in a `transform: scale(ratio)` — that
  fought the `flex flex-col gap-6` parent. It also set `transform-origin:
  top-left` and tried to compensate the wrapper's width separately, which made
  the scroll container's content geometry inconsistent with what `applyZoom`'s
  cursor-anchor math assumed.
- Plan 02-14 kept TWO `<Page>` components mounted and crossfaded between them.
  But the `<Page>` invisibly re-rasterizes EVERY time userScale changes, which
  is still a real pdf.js render task, still consumes main-thread work, and the
  transform-stretch fallback during the (~tens-of-ms) hidden render is itself
  visible as a brief blurry frame. Memory cost ~2× per page.
- **Plan 02-15** mounts ONE `<Page>` per page at `scale={baseScale}`. The
  bitmap inside `<Page>` never changes after first mount (until the page is
  unmounted entirely). The transform-wrapper lives PER-PAGE, sized correctly
  to that page's `naturalW * naturalH`, so it doesn't fight column-flex layout
  — each page wrapper is a peer in the column, sized to `layoutW × layoutH`.
- The parent scroll container sees `naturalW * userScale × naturalH * userScale`
  exactly, so the Plan 02-13 cursor-anchor / scroll-restore math (`(scrollLeft
  + cx) / oldScale`) is correct against the new layout.

### Edge case: userScale > baseScale

baseScale = 2.0 means at userScale = 1.0 we're CSS-downscaling 2× → crisper
than 02-14 on HiDPI. At userScale = 2.0 we're at 1:1, native bitmap. At
userScale = 3.0 we're CSS-upscaling 1.5× → mildly blurry, but ZERO rerasterize.
At MAX_SCALE = 4.0 we're upscaling 2×, blurrier. Per the phase bar ("demo
without embarrassment"), this is acceptable — the zoom is smooth.

**Optional — dynamic base scale (deferred unless trivial):**
A 500ms debounce that bumps `activeBaseScale` to `userScale` when `userScale >
activeBaseScale * 1.25`. ONE rerasterize at the new ceiling, then back to pure
CSS for further zoom. Skip if it adds material complexity.

### Edge cases (rest)

1. **PDF naturalWidth / naturalHeight** — captured from `<Page onLoadSuccess>`,
   stored in component state keyed by pageIndex. Until known, render
   `<PageShimmer>` at the existing default (612 × 792 at userScale).
2. **Multiple pages in column layout** — each page renders its own
   layout-wrapper with its own `naturalW/H × userScale`. Outer column flex /
   gap is unchanged.
3. **AssetCanvas** — stays a pass-through (per Plan 02-13). The new sizing
   wrapper lives INSIDE PdfRenderer per-page, not at the AssetCanvas level.
4. **Image / HEIC renderers** — native `<img>` doesn't re-rasterize on CSS
   transform, so they're already smooth. Keep current code unless they pass
   `scale` to anything that triggers rasterization (they don't — verified in
   Task 3).
5. **Plan 02-13 anchor math (`applyZoom` + `useLayoutEffect` scroll-restore)**
   — keeps working as-is, because the outer wrapper's layout dims correctly
   grow with `userScale`. No changes to `walkthrough-viewer.tsx` needed.

## Rollback of Plan 02-14

Plan 02-14's `<CrossfadePage>` (lines 130-307 of `pdf-renderer.tsx`) is
replaced wholesale. Removed:

- `scaleA` / `scaleB` state.
- `activeSlot` state + `activeSlotRef`.
- `liveScaleRef` (no async callback consumers anymore — `<Page>` rasterizes
  once, callback fires once, then it's stable).
- The two `<Page>` slot wrappers and their CSS opacity / transform machinery.
- `handleSlotRenderSuccess` swap logic.

The plan's stated benefit (zero blank frame) is preserved by construction in
the new model: there is no rerasterize at all on user zoom, so there is no
window in which the canvas is blank.

## Tasks

### Task 1 — Plan doc (this file)

**Type:** auto

Document the architecture decision, the rollback of 02-14's crossfade, and the
math.

**Commit:** `docs(02-15): base-scale + CSS transform zoom plan`

### Task 2 — Implement base-scale + CSS-transform zoom

**Type:** auto

`apps/web/src/components/viewer/pdf-renderer.tsx`:

- `BASE_SCALE = 2.0` as a **module-level constant** (NOT a useState/prop). If
  this changes, react-pdf re-rasterizes — by making it a constant we guarantee
  the inner `<Page>` only rasterizes on initial mount.
- Per-page natural dimensions stored in component state: `Record<number,
  { naturalW: number; naturalH: number }>` keyed by pageIndex. Captured from
  `<Page onLoadSuccess>(p => ...)` reading `p.originalWidth` / `p.originalHeight`.
- A new `BaseScalePage` component renders, per page:
  - Outer wrapper at `naturalW * userScale × naturalH * userScale`,
    `position: relative; overflow: hidden`. Falls back to the existing
    `<PageShimmer>` at `(SHIMMER_WIDTH_PX × SHIMMER_HEIGHT_PX) * userScale`
    until `naturalW/H` is captured.
  - Inner wrapper at `naturalW * BASE_SCALE × naturalH * BASE_SCALE`,
    `position: absolute; top: 0; left: 0`,
    `transform: scale(${userScale / BASE_SCALE}); transform-origin: top left`.
  - `<Page scale={BASE_SCALE} pageNumber={i + 1} renderTextLayer={false}
    renderAnnotationLayer={false} onLoadSuccess={...} />` inside the inner
    wrapper.
- Strip out all 02-14 crossfade scaffolding listed in "Rollback" above.

**Verification:**
- typecheck + lint + build + test all green.
- Plan 05 REQUIRED_MARKERS — all 24 still present.
- Reasoning walk-through: at every `userScale ∈ {0.25, 0.5, 1.0, 1.5, 2.0,
  3.0, 4.0}`, `<Page scale={BASE_SCALE}>` is unchanged → react-pdf does NOT
  rerasterize. Only the outer wrapper's `width/height` and the inner wrapper's
  `transform: scale(...)` change. The browser compositor handles transform at
  GPU speed.

**Commit:** `feat(02-15): render PDF once at base scale, CSS-transform for user zoom`

### Task 3 — Image / HEIC parity (skip-if-quick)

**Type:** auto

`apps/web/src/components/viewer/image-renderer.tsx` and `heic-renderer.tsx`:
verify they don't pass `scale` to anything that re-rasterizes. If they
already CSS-scale or just lay out at intrinsic size, no change needed.

**Commit (only if changes):** `feat(02-15): unify image/HEIC scale path with PDF base-scale model`

### Task 4 — Wrap-up + summary

**Type:** auto

1. typecheck + lint + build + test all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present.
3. Walk-through (mental model): scale=1.0 → bitmap rendered at 2× source,
   CSS-scaled to 1.0; identical visible size, slightly sharper on HiDPI.
   scale=1.5 → CSS scale 0.75, downscaled, sharp. scale=2.0 → CSS scale 1.0,
   1:1 native. scale=3.0 → CSS scale 1.5, mildly blurry but no rerasterize.
   At every scale change in [0.25, 4.0], `<Page scale={BASE_SCALE}>` is
   unchanged → no rerasterize.
4. Write `02-15-SUMMARY.md` with math + rollback notes + file:line citations.

**Commit:** `docs(02-15): plan summary`

## Success criteria

- `<Page scale={BASE_SCALE}>` rasterizes ONCE per page (on initial mount). At
  every user-zoom change, only the outer/inner wrapper styles update — no
  pdf.js render task is queued.
- All 02-14 crossfade machinery removed from `pdf-renderer.tsx`.
- Per-page natural dimensions captured from `onLoadSuccess.originalWidth /
  originalHeight` and used for both layoutW/H and renderW/H.
- `walkthrough-viewer.tsx` unchanged — Plan 02-13 anchor math + Plan 02-14
  viewport-center model still work against the new layout.
- typecheck + lint + build + test green.
- Plan 05 REQUIRED_MARKERS scan passes (24/24).
- Manual walk-through at `userScale ∈ [0.25, 4.0]` confirms no flicker, no
  shimmer, no perceptible pause.

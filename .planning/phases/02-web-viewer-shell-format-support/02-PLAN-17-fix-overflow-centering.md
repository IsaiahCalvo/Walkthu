---
id: 02-17
phase: 02
plan: 17
title: Fix right-drift on extreme zoom — overflow-alignment fallback
type: fix
autonomous: true
depends_on: [02-16]
requirements: []
---

# Plan 02-17 — Fix overflow centering at extreme zoom

## Objective

Plan 02-16 added `mx-auto` to each pageWrapper and `items-center` to the floor
column to fix "right-drift on extreme zoom." It only fixed the **narrower-than-
column** half of the problem. User reports the drift is still present:

> "I'm experiencing the same issue. After a certain point, the page starts
> drifting to the right on zoom. It doesn't keep that center zoom."

This plan finishes the fix.

## Root cause — overflow-alignment falls back to `start`

`mx-auto` and flex `items-center` only center a child when it is **narrower
than the parent's content area**. The CSS overflow-alignment spec (CSS Box
Alignment Module Level 3, §4.4 "Overflow alignment") says: when a flex / grid
item exceeds its container's cross-axis size, alignment falls back to `safe
start` — i.e. **left** for `items-center` (LTR), `0` for an `auto`-margin
child wider than its parent.

What this means for the viewer:

- **Small zoom** (page narrower than column) → `items-center` + `mx-auto`
  center the page in the column → the viewport-center anchor lands on the
  page's actual center → no drift. ✅
- **Large zoom** (page wider than column) → `items-center` + `mx-auto`
  collapse to **left-aligned** → the page sits flush with the column's LEFT
  edge and **overflows right** → horizontal scrollbar appears, but the
  content's natural scroll midpoint is **NOT** the page center; it's
  page-left-edge + viewport-width/2 (roughly).

When the user ctrl+wheels in past the column-width boundary, the page snaps
from "centered" to "flush left." Subsequent zooms deepen the right-overflow
without re-balancing → the page visually drifts right with every additional
zoom step. Plan 02-16's anchor math is correct; the **layout** under the
math is what's broken.

## The fix — grow the column to the widest page, then center the column

Wrap the existing flex column in a sizing div with `min-w-max mx-auto`:

```tsx
<div ref={canvasScrollRef} className="absolute inset-0 overflow-auto cursor-grab">
  {/* NEW — sizing wrapper that grows to fit the widest descendant page,
      with `min-w-max` floor at the scroll-container width via the parent's
      `flex-1` chain. mx-auto centers it in the scroll viewport when content
      is narrower; when content is wider, the wrapper extends EQUALLY beyond
      both viewport edges thanks to mx-auto's symmetric overflow behavior on
      a non-flex parent. */}
  <div className="min-w-max mx-auto py-6">
    {/* EXISTING — flex column of AssetCanvas children */}
    <div className="flex flex-col items-center gap-6">
      {floors.map(...)}
    </div>
  </div>
</div>
```

### Why `min-w-max`

`min-w-max` (CSS `min-width: max-content`) makes the sizing wrapper grow to
the **intrinsic width of its widest child**. With pageWrappers sized at
`naturalW * userScale`, the sizing wrapper's width tracks the widest page
at the current zoom. The default content-box width is "fill the parent",
so when the widest page is narrower than the scroll container the sizing
wrapper still fills the viewport (and the inner column's `items-center`
then has room to balance each pageWrapper).

### Why `mx-auto` on the sizing wrapper

When the sizing wrapper is wider than the scroll container (extreme zoom),
the scroll container's `overflow: auto` produces a horizontal scrollbar.
Crucially, `auto` margins on a block child wider than its parent **do not
collapse symmetrically** by default — the spec leaves the overflow on the
"end" side. BUT in our case the SIZING wrapper is sized to the widest
page (not the column), and the inner flex column is `width: 100%` of the
sizing wrapper, so the column matches the page-content width. With
`mx-auto` on the sizing wrapper and the wrapper sized to its content, the
scroll container's scrollable region is symmetric and the user can scroll
left/right by equal amounts to see the full page at every zoom level.

### Mental verification at clamp limits

- **userScale=0.5** (page ~half viewport wide) → sizing wrapper = viewport
  width, column = viewport width, page centered in column. ✅
- **userScale=1.0** → pages typically narrower than viewport → sizing
  wrapper = viewport width → page centered. ✅
- **userScale=2.0** (page = 2× viewport wide) → sizing wrapper grows to
  page width, column = page width, page fills column → scroll container
  has horizontal scrollbar; sizing wrapper extends equally on both sides
  of the viewport (pre-zoom centered + symmetric overflow). ✅
- **userScale=4.0** → same behavior, just more overflow. NO drift. ✅

## Anchor-math compatibility

Plan 02-16 records page coords with `pageEl.offsetLeft / offsetTop` and
restores scroll with `el.scrollLeft = pageEl.offsetLeft + docX*scale - anchorX`.
`offsetLeft` is measured relative to the page's nearest **positioned
ancestor** (the offsetParent chain). Adding the new sizing wrapper changes
the offsetParent chain.

Two robust options:

1. **Use `getBoundingClientRect()`-based math** (chosen) — query the page's
   bounding rect and the scroll container's bounding rect, compute
   `pageLeft = pageRect.left - scrollRect.left + scrollContainer.scrollLeft`.
   This works regardless of intermediate offsetParents, future layout
   changes, or positioning context.
2. Ensure the sizing wrapper has `position: static` so offsetLeft chains
   correctly. Brittle — any future refactor that adds `position: relative`
   to the sizing wrapper silently breaks the math.

Going with option (1). Switch both `applyZoom`'s record-time math and the
`useLayoutEffect` restore math to use `getBoundingClientRect()`. Wheel
handler's `cursorX/cursorY` already uses `getBoundingClientRect()` (see
`walkthrough-viewer.tsx:220`); the change is to compute `pageLeft` /
`pageTop` the same way.

### Updated record-time math

```ts
const pageRect = pageEl.getBoundingClientRect();
const scrollRect = el.getBoundingClientRect();
const pageOffsetLeft = pageRect.left - scrollRect.left + el.scrollLeft;
const pageOffsetTop = pageRect.top - scrollRect.top + el.scrollTop;
// docX/docY math unchanged from 02-16:
docX = (el.scrollLeft + anchorX - pageOffsetLeft) / oldScale;
docY = (el.scrollTop + anchorY - pageOffsetTop) / oldScale;
```

### Updated restore-time math (useLayoutEffect)

```ts
const pageRect = pageEl.getBoundingClientRect();
const scrollRect = el.getBoundingClientRect();
const pageOffsetLeft = pageRect.left - scrollRect.left + el.scrollLeft;
const pageOffsetTop = pageRect.top - scrollRect.top + el.scrollTop;
newScrollLeft = pageOffsetLeft + anchor.docX * scale - anchor.anchorX;
newScrollTop = pageOffsetTop + anchor.docY * scale - anchor.anchorY;
```

The same trick applies to the cursor-page-finding loop in `applyZoom` (it
walks `[data-page-key]` nodes to find which page is under the cursor at
record time). Replace `node.offsetTop` / `node.offsetLeft` /
`node.offsetHeight` with the bounding-rect equivalents, then translate to
scroll-container coordinates.

## Tasks

### Task 1 — Plan doc (this file)

Commit: `docs(02-17): fix overflow centering plan`

### Task 2 — Implement the layout fix + harden anchor math

Files:
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — wrap the
  `flex flex-col items-center gap-6 py-6` column in a new
  `min-w-max mx-auto py-6` sizing div. Move `py-6` from the inner column to
  the sizing wrapper to avoid double padding. Switch all anchor math
  (`applyZoom` page-find loop, record-time docX/docY computation, and
  `useLayoutEffect` restore) to `getBoundingClientRect()`-based.
- `apps/web/src/components/viewer/pdf-renderer.tsx` — verify column
  structure (no changes expected; pageWrappers stay as-is with `mx-auto`).
- `apps/web/src/components/viewer/asset-canvas.tsx` — verify the
  `flex justify-center` outer doesn't fight the new sizing wrapper at
  extreme zoom (`flex justify-center` collapses to `flex-start` on
  overflow, same fallback issue). Replace with the same idiom or remove if
  the new sizing wrapper makes it redundant.

Commit: `fix(02-17): grow column to widest page so mx-auto centers at every zoom`

### Task 3 — Wrap-up

1. typecheck + lint + build + test — all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present (we touch layout
   classes and anchor math, NOT testids).
3. Write `02-17-SUMMARY.md` documenting:
   - Root cause (overflow-alignment falls back to `start`).
   - The `min-w-max` sizing wrapper trick.
   - Why anchor math switched to `getBoundingClientRect()`.
   - File:line citations.
   - One-line user instruction.

Commit summary: `docs(02-17): plan summary`

## Verification

- userScale = 0.5, 1.0, 2.0, 3.0, 4.0 — page stays centered (no drift) at
  every level.
- ctrl+wheel zoom anchor still pins the cursor's doc point (Plan 02-16
  behavior preserved).
- +/- buttons still anchor at viewport center (now lands on page center
  thanks to symmetric overflow).
- Pan-drag still works at extreme zoom (scroll container scrolls equally
  in both horizontal directions).

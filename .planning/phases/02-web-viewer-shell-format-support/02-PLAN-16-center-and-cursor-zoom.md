---
id: 02-16
phase: 02
plan: 16
title: Fix right-drift on extreme zoom + page-aware cursor-centric zoom
type: fix
autonomous: true
depends_on: [02-15]
requirements: []
---

# Plan 02-16 — Center pages + cursor-centric zoom

## Objective

Fix two related zoom defects reported after Plan 02-15:

1. **Right-drift on extreme zoom.** The page visually drifts right as `userScale`
   increases past a certain point and stops keeping its center in the viewport.
2. **Cursor-centric zoom is missing.** Plans 02-12/13/14 all attempted, all
   failed, and 02-14 dropped it. The user wants it back, done correctly this
   time.

User report after Plan 02-15:

> "Very good, the zoom is working pretty smoothly. But after a certain point,
> for some reason, it starts drifting to the right on zoom. It doesn't keep
> that center zoom. Also, do very deep research on how we might be able to get
> cursor-centric zoom back. I want it done."

## Root cause — why the right-drift happens

After Plan 02-15 the renderer DOM is:

```
<column>                                  ← canvas scroll container (flex-1 min-w-0, full canvas width)
  <pageWrapper width=naturalW*userScale>  ← Plan 02-15 outer
    <innerScale transform=scale(userScale/baseScale)>
      <Page scale={baseScale} />          ← rasterized once at baseScale
    </innerScale>
  </pageWrapper>
  ...
</column>
```

Each `pageWrapper` is **left-aligned** by default in the column. At small
`userScale` the page is narrower than the column, so its visual center sits
LEFT of the column's horizontal center. As `userScale` grows the page widens
and its visual center marches rightward toward (and past) the column center.
From the user's perspective: "the page drifts to the right when I zoom in."

`applyZoom` (Plan 02-13) anchors on `(rect.width/2, rect.height/2)` — viewport
center, NOT page-content center. When the page is narrower than the column
the viewport-center anchor lands in EMPTY column space, so the math is correct
against an imagined doc that fills the column but the user perceives drift
because their eye tracks the page, not the column.

## Why prior cursor-zoom attempts failed

Plans 02-12, 02-13, 02-14 all treated the canvas as a single doc with origin
at `scrollLeft=0, scrollTop=0`. With **multiple pages stacked vertically and
individually centered horizontally**, the math has to be **page-relative**:
which page is the cursor over, and what doc-coordinate within THAT page is
under the cursor? Without page-awareness the anchor drifts off-cursor as soon
as you zoom past the first page or off-center.

## Fix 1 — Center each page wrapper horizontally in the column

**Files:**
- `apps/web/src/components/viewer/pdf-renderer.tsx` — add `mx-auto` to each
  pageWrapper outer `<div>` (the one with explicit `width: outerWidth`).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — add `items-center`
  to the floor-list `<div className="flex flex-col gap-6 py-6">` so each
  `AssetCanvas` sits centered in the column.

Image / HEIC renderers already render via `AssetCanvas` whose wrapper has
`flex justify-center`, so they're centered. The `flex flex-col items-center`
on the outer floor list is the belt-and-suspenders centering for everything.

For pageWrappers wider than the column (userScale large), `mx-auto` still
collapses to `margin-left: 0` because the child overflows the parent —
horizontal scrolling kicks in and content overflow appears equally on both
sides at the natural scroll midpoint. The viewport-center anchor lands on the
page's actual center as long as scroll is centered.

**Verification:**
- userScale=0.5, single PDF → page narrower than column → page centered →
  viewport-center anchor lands on page center.
- userScale=2.0+, single PDF → page wider than column → horizontal scroll
  appears → scrollLeft midpoint = page center → no rightward drift.

**Commit:** `fix(02-16): center page wrappers horizontally in canvas column`

## Fix 2 — Page-aware cursor-centric zoom

**Files:**
- `apps/web/src/components/viewer/pdf-renderer.tsx` — add
  `data-page-key="${floorId}:${pageIndex}"` to each pageWrapper outer div.
  Need to thread `floorId` down from `AssetCanvas` → `PdfRenderer` →
  `BaseScalePage` (one new prop).
- `apps/web/src/components/viewer/asset-canvas.tsx` — add
  `data-page-key="${floorId}:0"` to the wrapper for image / HEIC paths
  (single-page assets use page index 0).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — refactor
  `applyZoom` to take an optional `cursorAnchor: {clientX, clientY} | null`,
  add page-aware math, wire wheel handler.

### Math (page-relative anchor)

On `wheel` (with ctrl/meta held):

```
el        = canvasScrollRef.current
rect      = el.getBoundingClientRect()
cursorX   = clientX - rect.left         // viewport-relative cursor
cursorY   = clientY - rect.top
contentX  = el.scrollLeft + cursorX     // doc-content relative
contentY  = el.scrollTop  + cursorY

// Find page under cursor (pageEl with [data-page-key])
pageEl     = the [data-page-key] node whose
             [offsetTop, offsetTop+offsetHeight] contains contentY
docX       = (contentX - pageEl.offsetLeft) / oldScale  // page-relative doc coord
docY       = (contentY - pageEl.offsetTop ) / oldScale

// Stash for layout-effect; setScale(newScale)
pendingAnchorRef = { pageKey, docX, docY, cursorX, cursorY, targetScale: newScale }
```

In `useLayoutEffect` watching `scale`:

```
pageEl     = document.querySelector(`[data-page-key="${pageKey}"]`)
newScrollLeft = pageEl.offsetLeft + docX * newScale - cursorX
newScrollTop  = pageEl.offsetTop  + docY * newScale - cursorY
el.scrollLeft = newScrollLeft
el.scrollTop  = newScrollTop
```

The page's `offsetLeft/Top` are read AFTER React commits the new scale — so
they reflect the post-zoom layout (where the page is wider/taller and other
pages have shifted). The math says: "the doc point at `(docX, docY)` inside
this page should land at `(cursorX, cursorY)` in the viewport."

### `applyZoom` refactor

Signature change:
```ts
applyZoom(
  computeNext: (oldScale: number) => number,
  cursorAnchor: { clientX: number; clientY: number } | null = null,
)
```

When `cursorAnchor === null` (button presses), use the existing viewport-
center math (now lands on the actual page center thanks to Fix 1). When
provided (wheel), use the page-aware math.

Anchor ref shape gains `pageKey: string | null`:

```ts
pendingAnchorRef: {
  pageKey: string | null;   // null → viewport-center fallback
  docX: number;
  docY: number;
  anchorX: number;          // viewport-relative anchor X (cursor or rect/2)
  anchorY: number;
  targetScale: number;
}
```

The `useLayoutEffect`:
- If `pageKey === null` → existing viewport-center restore (unchanged).
- If `pageKey !== null` → query the page node, use `offsetLeft/Top` math.
- If `pageKey !== null` but the node can't be found → bail (don't write
  scrollLeft/Top); the post-zoom render will at least be correct, just not
  cursor-anchored.

### Edge case — cursor not over any page (gap, below all pages)

Fall back to **viewport-center anchor** for that one wheel tick (i.e., pass
`null`). Simpler than nearest-page snapping and indistinguishable to the user
since gaps between pages are narrow.

### Wheel handler wiring

```ts
function onWheel(e: WheelEvent) {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const factor = e.deltaY > 0 ? 0.9 : 1.1;
  applyZoom((s) => s * factor, { clientX: e.clientX, clientY: e.clientY });
  setZoomMode("custom");
}
```

**Commit:** `feat(02-16): page-aware cursor-centric zoom on ctrl+wheel`

## Verification

1. `pnpm --filter web typecheck && pnpm --filter web lint && pnpm --filter web build`
2. Plan 05 REQUIRED_MARKERS — all 24 testids untouched; we only ADD
   `data-page-key` (not a testid).
3. Mental walkthrough:
   - userScale=1, single PDF, ctrl+wheel near page header → cursor stays on
     same coord post-zoom.
   - userScale=3, multi-page PDF scrolled to page 2, ctrl+wheel near page 2
     title → page 2's title still under cursor post-zoom.
   - +/- buttons → viewport-center math; page is centered in column (Fix 1)
     so anchor lands on the page's actual center.
   - Extreme zoom (3.5×, 4×) → page horizontally centered (no right-drift).

## Wrap-up

Write `02-16-SUMMARY.md` documenting:
- Drift root cause (left-aligned pages → visual center shifts right).
- Page-aware anchor math (3 lines).
- File:line citations.
- One-line user instruction.

**Final commit:** `docs(02-16): plan summary`

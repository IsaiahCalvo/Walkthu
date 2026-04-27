---
id: 02-16
phase: 02
plan: 16
title: Center pages + page-aware cursor-centric zoom
status: done
---

# Phase 02 Plan 16: Center pages + cursor-centric zoom Summary

Eliminated rightward page-drift on extreme zoom and re-introduced cursor-
centric ctrl+wheel zoom, this time with page-relative anchor math that works
across multi-page PDFs and centered layouts.

## Drift root cause

After Plan 02-15 the renderer hierarchy is:

```
<column>                                   ← canvas scroll container
  <pageWrapper width=naturalW*userScale>   ← Plan 02-15 outer (LEFT-ALIGNED)
    <innerScale transform=scale(...)>
      <Page scale=BASE_SCALE />
```

Each `pageWrapper` sat **left-aligned** in the column. As `userScale` grew the
pageWrapper widened and its **visual center marched RIGHT** relative to the
column center. `applyZoom` (Plan 02-13) anchored at viewport center, which
landed in EMPTY column space when the page was narrower than the column —
the math was correct against an imagined doc filling the column, but the
user's eye tracks the page, so they perceived "drift to the right."

Fix: `mx-auto` on every pageWrapper + `items-center` on the floor list →
pages stay centered in the column at every zoom level.

## Why prior cursor-zoom attempts failed

Plans 02-12, 02-13, 02-14 treated the canvas as one doc with origin at
`scrollLeft=0, scrollTop=0`. With multiple pages stacked vertically and
individually centered horizontally, the math has to be **page-relative**:
which page is the cursor over, and where in THAT page?

## Page-aware anchor math (3 lines)

```
docX = (scrollLeft + cursorX - pageEl.offsetLeft) / oldScale          // record before zoom
docY = (scrollTop  + cursorY - pageEl.offsetTop ) / oldScale
scrollLeft = pageEl.offsetLeft + docX * newScale - cursorX            // restore in useLayoutEffect
scrollTop  = pageEl.offsetTop  + docY * newScale - cursorY
```

`pageEl` is found by walking `[data-page-key]` nodes inside the scroll
container; the cursor's `contentY = scrollTop + cursorY` selects the page
whose `[offsetTop, offsetTop+offsetHeight]` contains it. Cursor in a gap or
outside any page → `pageKey = null` → fall back to viewport-center math.

## File:line citations

- `apps/web/src/components/viewer/pdf-renderer.tsx:13-22` — added `floorId`
  prop to `PdfRenderer` and threaded through to `BaseScalePage`
  (`pdf-renderer.tsx:108-118, 167-180`).
- `apps/web/src/components/viewer/pdf-renderer.tsx:179-185` — added
  `data-page-key="${floorId}:${pageIndex}"` and `mx-auto` to each
  pageWrapper outer div.
- `apps/web/src/components/viewer/asset-canvas.tsx:75-89` — wrapped
  `ImageRenderer` with `<div data-page-key="${floorId}:0">` so single-page
  asset types (PNG / JPEG / WebP / HEIC) participate in the same cursor-
  anchor logic.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:422` — added
  `items-center` to `<div className="flex flex-col items-center gap-6 py-6">`
  so each `AssetCanvas` is horizontally centered in the canvas column.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:124-152` — anchor
  ref shape gained `pageKey: string | null` and renamed `cx/cy` to
  `anchorX/anchorY` (now arbitrary, not always rect-center).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:191-285` —
  `applyZoom` rewritten: optional `cursorAnchor` parameter, walks
  `[data-page-key]` nodes to find the page under the cursor, records
  PAGE-RELATIVE `(docX, docY)`. Falls back to viewport-center anchor when
  `cursorAnchor === null` (button presses) or when no page is under the
  cursor (gap / outside).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:316-338` — wheel
  handler now passes `{clientX: e.clientX, clientY: e.clientY}` to
  `applyZoom`.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:340-426` — layout-
  effect restore: when `anchor.pageKey !== null`, queries the matching
  `[data-page-key]` node inside the scroll container and uses
  `pageEl.offsetLeft + docX * scale - anchorX` (and the Y analog). When
  `pageKey === null`, the pre-existing viewport-center math.

## Verification

- `pnpm --filter web typecheck` — clean.
- `pnpm --filter web lint` — 2 pre-existing `<img>` warnings, unrelated.
- `pnpm --filter web build` — Next.js compiled successfully in 2.5s.
- `pnpm -r test` — 46/46 passed (packages/shared).
- Plan 05 REQUIRED_MARKERS — all 24 testids present (`data-page-key` is a
  new attribute, not a testid; doesn't affect the marker list).

## Edge cases handled

1. **Cursor in a gap between pages** → `pageKey` stays null → viewport-
   center anchor for that wheel tick. Indistinguishable to the user.
2. **Cursor above the first page or below the last** → same as gap → no
   page selected → viewport-center anchor.
3. **Page node missing from DOM at restore time** (extremely unlikely with
   Plan 02-15 architecture — pages don't remount on scale change) → bail
   without writing scrollLeft/Top; rendering is still correct.
4. **Button presses (+/-, fit-page, fit-width)** → `cursorAnchor === null`
   → viewport-center math. With Fix 1, the viewport center now lands on
   the page's actual horizontal center (not empty column space).
5. **`pageWrapper` wider than column at extreme zoom** → `mx-auto` collapses
   to `margin-left: 0` (CSS spec: `auto` margins on a child overflowing a
   non-flex parent resolve to 0), horizontal scroll appears, anchor math
   continues to use `pageEl.offsetLeft` (which is 0 in this case), so the
   formula is unchanged.

## Commits

| Commit  | Message                                                       |
| ------- | ------------------------------------------------------------- |
| eea4671 | docs(02-16): center + cursor-zoom plan                        |
| a92691f | fix(02-16): center page wrappers horizontally in canvas column |
| 595718b | feat(02-16): page-aware cursor-centric zoom on ctrl+wheel     |

## One-line user instruction

Reload the walkthrough and try ctrl+wheel zoom anywhere on a page — the
cursor stays on the same doc point through the zoom, and pages no longer
drift right at high zoom levels.

## Self-Check: PASSED

- pdf-renderer.tsx, asset-canvas.tsx, walkthrough-viewer.tsx all modified
  and committed (595718b).
- Plan 02-16 plan file committed (eea4671).
- Centering fix committed (a92691f).
- All 24 Plan 05 markers verified present.
- typecheck / lint / build / tests green.

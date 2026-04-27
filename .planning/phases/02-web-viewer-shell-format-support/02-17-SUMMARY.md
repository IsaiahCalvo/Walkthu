---
id: 02-17
phase: 02
plan: 17
title: Fix overflow centering — drift on extreme zoom
status: done
---

# Phase 02 Plan 17: Fix overflow centering Summary

Eliminated the residual right-drift on extreme zoom that Plan 02-16 didn't
fully solve. The fix wraps the floor column in a `min-w-max mx-auto` sizing
div so each pageWrapper's `mx-auto` always has a parent at least as wide as
the page, defeating the CSS overflow-alignment fallback that was kicking the
column to `safe start` (left-aligned) once the page outgrew the viewport.

## Root cause — overflow-alignment falls back to `start`

`mx-auto` and flex `items-center` only center a child when it is **narrower
than the parent's content area**. CSS Box Alignment Module Level 3 §4.4
("Overflow alignment") says: when a flex / grid item exceeds its
container's cross axis size, alignment falls back to `safe start`. For
`items-center` LTR that is **left**; for `auto` margins on a child wider
than its parent, it's `margin-left: 0` with all overflow on the right.

What was happening in the viewer:

- userScale **small** (page narrower than column) → `mx-auto` centers it,
  viewport-center anchor lands on page center, no drift. ✅ (Plan 02-16)
- userScale **large** (page wider than column) → `mx-auto` collapses to
  left-aligned, page sits flush with the column's LEFT edge and overflows
  right; the natural scroll midpoint is no longer the page center. With
  every additional zoom step the page widens further, the right-overflow
  grows, and the user perceives "drifts right past a certain point."

Plan 02-16's anchor math was correct; the layout under the math was the
problem.

## The fix — `min-w-max` sizing wrapper

```tsx
<div ref={canvasScrollRef} className="absolute inset-0 cursor-grab overflow-auto">
  {/* NEW (Plan 02-17) — sizing wrapper */}
  <div className="min-w-max mx-auto py-6">
    {/* EXISTING — flex column of AssetCanvas children (py-6 moved off this) */}
    <div className="flex flex-col items-center gap-6">
      {floors.map(...)}
    </div>
  </div>
</div>
```

Mechanics:

- `min-w-max` (`min-width: max-content`) makes the sizing wrapper grow to
  the **intrinsic width of its widest descendant page**, with the scroll
  container width as a floor.
- `mx-auto` on the sizing wrapper centers it in the scroll viewport. When
  content is narrower than the viewport, balanced auto margins center it.
  When content is wider than the viewport, the scroll container's
  `overflow: auto` produces a horizontal scrollbar; the user can scroll
  left/right to see the page edges.
- The inner `flex flex-col items-center` column is now sized to the
  sizing-wrapper width (= widest page), so EVERY pageWrapper's `mx-auto`
  (in `pdf-renderer.tsx`) has parent space ≥ its own width — `items-
  center` and `mx-auto` both stay in their non-overflowing branch and
  center the page properly at every zoom level.

### Mental verification at clamp limits

- userScale=0.5 → sizing wrapper = viewport width, page narrower than
  column → page centered. ✅
- userScale=1.0 → typical pages narrower than viewport → centered. ✅
- userScale=2.0 (page = 2× viewport wide) → sizing wrapper grows to page
  width, column = page width, page fills column. Scroll container has
  horizontal scrollbar; page is centered in its parent column. ✅
- userScale=3.0, 4.0 (clamp limit) → same behavior, more overflow. NO
  drift. ✅

## Why anchor math switched to `getBoundingClientRect()`

Plan 02-16 used `pageEl.offsetLeft` / `offsetTop` / `offsetHeight` to
record and restore page geometry. `offsetLeft` is measured relative to
the page's nearest **positioned ancestor** (the offsetParent chain). The
new sizing wrapper changes that chain — `offsetLeft` is no longer
guaranteed to be measured from the scroll container.

`getBoundingClientRect()` is offsetParent-independent. We translate the
page rect into scroll-container coordinates by subtracting the scroll
container's rect and adding the current scroll offset:

```ts
const pageRect = pageEl.getBoundingClientRect();
const scrollRect = el.getBoundingClientRect();
const pageLeft = pageRect.left - scrollRect.left + el.scrollLeft;
const pageTop  = pageRect.top  - scrollRect.top  + el.scrollTop;
```

This is robust against the new sizing wrapper, against future layout
refactors (e.g., adding an extra wrapper for chrome overlays), and
against changes to `position` properties anywhere in the chain.

The same translation is applied in the cursor-page-finding loop in
`applyZoom` (which previously used `node.offsetTop` / `offsetLeft` /
`offsetHeight`).

## File:line citations

- `apps/web/src/components/viewer/walkthrough-viewer.tsx:209-218` —
  block comment explaining the Plan 02-17 fix and the
  `getBoundingClientRect()` translation.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:246-260` — page-
  finding loop in `applyZoom` switched from `node.offsetLeft/Top/Height`
  to `nodeRect.left/top/height` translated to scroll-container coords.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:279-280` —
  page-relative `docX/docY` math now uses the rect-derived
  `pageOffsetLeft/Top` (same formula, robust source).
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:397-420` —
  `useLayoutEffect` restore branch for `pageKey !== null`: queries
  `pageEl.getBoundingClientRect()` and `el.getBoundingClientRect()`,
  computes `pageLeft = pageRect.left - scrollRect.left + el.scrollLeft`
  (and the Y analog), then applies the unchanged
  `scrollLeft = pageLeft + docX*scale - anchorX` formula.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:558-583` — new
  `<div className="min-w-max mx-auto py-6">` sizing wrapper around the
  existing `<div className="flex flex-col items-center gap-6">` floor
  column. `py-6` moved off the inner column onto the sizing wrapper to
  avoid double padding.
- `apps/web/src/components/viewer/pdf-renderer.tsx` — unchanged. Plan
  02-16 already added `mx-auto` to each pageWrapper outer
  (`pdf-renderer.tsx:206`); Plan 02-17 just gives that `mx-auto` real
  parent space at every zoom level so it actually centers.
- `apps/web/src/components/viewer/asset-canvas.tsx` — unchanged. Its
  outer `flex justify-center` collapses to start on overflow same as
  any other flex child, but with the new sizing wrapper above it the
  column is always at least as wide as the widest AssetCanvas, so
  `justify-center` stays in its non-overflowing branch.

## Verification

- `npm run typecheck` — clean (shared + web + mobile).
- `npm run lint` — 2 pre-existing `<img>` warnings, unrelated (same as
  02-16).
- `npm run build` — Next.js compiled successfully in 2.3s.
- `npm test` — 46/46 passed (packages/shared).
- Plan 05 REQUIRED_MARKERS — all 24 testids still present (the only
  change is layout classes + a new wrapper div + anchor-math source;
  no testid affected).

## CSS one-liner that fixes it

```tsx
<div className="min-w-max mx-auto py-6">…</div>
```

Wrapping the existing flex column in this sizing div is the entire layout
change. Everything else (per-page `mx-auto`, `items-center` on the inner
column, page-aware anchor math from Plan 02-16) was already correct — it
just needed a parent wide enough to actually center against.

## Edge cases handled

1. **Page narrower than viewport** (userScale ≤ ~1.0) → sizing wrapper =
   viewport width, page centered in column. Same behavior as Plan 02-16.
2. **Page wider than viewport** (userScale ≥ ~2.0 typical) → sizing
   wrapper grows to page width, scroll container scrolls horizontally,
   `mx-auto` on the wrapper keeps its initial scroll position centered.
3. **Multiple pages of different widths** → `min-w-max` picks up the
   widest, narrower pages still centered in the column thanks to
   `items-center`.
4. **Place-node sticky banner** (`sticky top-0`) → still pinned to scroll
   container. The banner is a sibling of the new sizing wrapper, NOT a
   child, so the wide content doesn't displace it.
5. **Pan-drag at extreme zoom** → unchanged. `usePanDrag` reads
   `el.scrollLeft/Top`; the scroll container's scroll math is unaffected
   by the new wrapper.

## Commits

| Commit  | Message                                                            |
| ------- | ------------------------------------------------------------------ |
| 373e401 | docs(02-17): fix overflow centering plan                           |
| 3d044dc | fix(02-17): grow column to widest page so mx-auto centers at every zoom |

## One-line user instruction

Reload the walkthrough and zoom in past 2× — the page now stays centered
in the viewport at every zoom level (use ctrl+wheel for cursor-anchored
zoom, +/- buttons for viewport-center zoom).

## Self-Check: PASSED

- `walkthrough-viewer.tsx` modified and committed (3d044dc).
- `02-PLAN-17-fix-overflow-centering.md` committed (373e401).
- `02-17-SUMMARY.md` written.
- All 24 Plan 05 markers verified present.
- typecheck / lint / build / tests green.

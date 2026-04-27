---
phase: 02
plan: 14
subsystem: web/viewer
tags: [viewer-ux, zoom, react-pdf, canvas, crossfade, flicker-fix]
dependency_graph:
  requires: [02-13]
  provides:
    - "Two-slot crossfade in PdfRenderer — react-pdf's per-scale canvas remount no longer produces a visible blank gap. Each `<Page>` mount has two persistent slots (A / B); scale changes update the passive slot only; CSS opacity swaps activeness once the new render succeeds."
    - "Single-arg `applyZoom(computeNext)` — viewport-center anchor everywhere. Cursor anchor dropped per user request."
    - "Memoized `<Document file>` per react-pdf FAQ to defend against accidental literal-prop regressions causing PDF re-fetch."
  affects: [walkthrough-viewer, pdf-renderer]
tech_stack:
  added: []
  patterns:
    - "Two-slot crossfade (slot A + slot B), each mounted for the lifetime of the page; only the inner `scale` prop diverges. The passive slot rasterizes invisibly at the new scale, then a CSS opacity transition swaps activeness."
    - "Outer wrapper explicitly sized to `naturalWidth * liveScale × naturalHeight * liveScale` (captured from `<Page onRenderSuccess>.originalWidth/originalHeight`). The parent scroll container measures this — scroll-restore math in walkthrough-viewer.tsx keeps working through the transition."
    - "Active-wrapper transform fallback: `transform: scale(liveScale / activeScale)` while the passive slot is still rendering — the visible bitmap stretches to fill the new layout box. Ratio collapses to 1 once the swap fires."
    - "Refs (`liveScaleRef`, `activeSlotRef`) updated in `useEffect`, not during render — required by `react-hooks/refs`. async `onRenderSuccess` callbacks read them after they're written."
key_files:
  modified:
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-14-flicker-research.md
    - .planning/phases/02-web-viewer-shell-format-support/02-14-SUMMARY.md
decisions:
  - "Picked two-slot persistent crossfade (option A from research) over base-scale-and-CSS-down (B), single-canvas-CSS-scale (C), useDeferredValue-alone (D), or hand-rolled-pdfjs (E). A is the only option that's zero-blank-frame by construction without reintroducing the Plan 02-12 transform-wrapper geometry that broke against the multi-floor column-flex layout. Memory cost (~2× per page during the crossfade window) is acceptable for v1."
  - "Both slots mounted PERMANENTLY, not conditionally. The first idea — render the 'committed' slot only `if (showCrossfade)` — is wrong because that slot would remount on every transition and have no painted canvas. Stable React keys on always-mounted slots preserve each canvas across transitions; only the inner `scale` prop changes, which the slot react-pdf re-keys internally — but on the INVISIBLE slot, so the user never sees the blank."
  - "Outer wrapper sized explicitly via `naturalSize * liveScale` instead of letting react-pdf drive layout. Both slots are `position: absolute` inside, so neither contributes to layout intrinsically. Parent scroll container's scrollWidth/scrollHeight stays correct mid-transition, which the Plan 02-13 anchor-math in walkthrough-viewer.tsx requires for the scroll-restore write."
  - "Cursor-centric zoom dropped per user post-02-13. The math was correct in Plan 02-13 against the unwrapped layout, but the user reported it 'doesn't work' (likely a perception issue with the multi-floor stacked layout where viewport-center-of-the-doc doesn't match cursor-position-on-the-currently-visible-floor in an intuitive way). Single anchor model wins: `applyZoom(computeNext)` takes one arg, viewport-center coords computed inside."
  - "`renderTextLayer={false}` and `renderAnnotationLayer={false}` (already in place from Plan 02-04) make the CSS-resize-the-canvas warning in the react-pdf FAQ inapplicable to us. The active-wrapper `transform: scale(...)` would otherwise desynchronise text/annotation layers; with both off, only the canvas is in the DOM and CSS-stretching it is fine."
  - "useDeferredValue(scale) from Plan 02-13 is preserved as orthogonal back-pressure on rapid wheel bursts. The crossfade gives smooth single-step zooms; useDeferredValue keeps wheel bursts from queuing dozens of crossfades."
  - "Memoized `<Document file>` even though we pass a `string`. The react-pdf FAQ explicitly calls out the inline-object regression (`file={{ url }}` triggers re-fetch on every render); memoizing now defends against future code edits that might switch to an object form."
metrics:
  start_time: "2026-04-27"
  duration_minutes: ~30
  tasks_completed: 3
  files_modified: 2
  files_created: 2
---

# Phase 02 Plan 14: react-pdf zoom flicker fix — two-slot crossfade + drop cursor anchor

**One-liner:** Eliminate the visible blank gap when react-pdf re-rasterizes a page on scale change, by mounting two persistent `<Page>` slots per page and crossfading via CSS opacity once the passive slot finishes its invisible re-render at the new scale; also drops cursor anchor from the wheel handler per user request — every zoom path now centers on the viewport.

## Research findings (one-paragraph A-E summary)

Read the actual react-pdf v10.4.1 source — `node_modules/react-pdf/dist/Page.js:189-200` keys the inner `<Canvas>` by `pageIndex@scale/rotate`, so a scale change unmounts the old canvas; `Page/Canvas.js:88-91` zeroes its width/height on cleanup; `Page/Canvas.js:61` mounts the new canvas with `style.visibility = 'hidden'` until pdf.js finishes the render task. Net visible effect: brief blank gap. There is **no built-in `keepCanvas` / `noUnmount` flag** in v10.4.1 (confirmed against `Page.d.ts` full prop list and the README). Five workarounds were ranked: **(A) crossfade two `<Page>` components** — chosen, see below; **(B) render at high base scale, CSS-scale-down for in-range zoom** — rejected (blurry past base, ~6× memory floor, brings back the Plan 02-12 wrapper geometry); **(C) CSS-scale the existing canvas only via `canvasRef`** — rejected as primary, kept as fallback (still needs a debounce, blurry during transition); **(D) `useDeferredValue(scale)`** — already in place from Plan 02-13, keeps it as back-pressure but doesn't solve the per-rasterize flicker by itself; **(E) bypass react-pdf, hand-roll `pdfjs-dist`** — rejected for v1 (bigger refactor, loses the `<Document>` lifecycle).

## Implementation

### Crossfade — `apps/web/src/components/viewer/pdf-renderer.tsx`

The new `<CrossfadePage>` component (lines 130-301) is the core fix. Per page:

- Two slots — `scaleA` and `scaleB` state — both mounted for the lifetime of the page (`apps/web/src/components/viewer/pdf-renderer.tsx:139-141`). Stable React positions; React's diff doesn't unmount either `<Page>` on its own. Only the inner `scale` prop changes, which causes react-pdf to remount its internal canvas — but ON THE INVISIBLE SLOT.
- Active/passive driven by `activeSlot: "A" | "B"` state (line 141). Each slot wrapper applies `opacity: activeSlot === "A" ? 1 : 0` (lines 229, 267) with a `transition: opacity 80ms ease`.
- A single `useEffect([liveScale, passiveScale])` (lines 171-178) drives the passive slot's scale toward `liveScale`. When liveScale changes, only the invisible slot's `<Page scale>` updates → invisible re-rasterize.
- `handleSlotRenderSuccess` (lines 183-202) ignores stale callbacks (user may have zoomed again mid-render) and ignores the active slot's own success callback. Only the passive slot's matching-scale success triggers `setActiveSlot(slot)` — the swap.
- Outer wrapper explicitly sized to `naturalWidth * liveScale × naturalHeight * liveScale` (lines 212-213, 222), with `naturalSize` captured from `onRenderSuccess.originalWidth/originalHeight` (lines 192-194). This keeps the parent scroll container's scrollWidth/scrollHeight correct mid-transition — required by the Plan 02-13 scroll-restore math.
- Active-wrapper transform fallback (lines 232-235, 270-273): while `activeScale !== liveScale` during a transition, `transform: scale(liveScale / activeScale)` stretches the visible bitmap to fill the new layout box. Once the swap fires, the new active scale matches liveScale and the ratio collapses to 1.
- Refs (`liveScaleRef`, `activeSlotRef`, lines 156-163) updated in `useEffect`, not during render — required by `react-hooks/refs`. The async `onRenderSuccess` callbacks read them safely after they're written.

### Drop cursor anchor — `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `applyZoom` (lines 187-221) now takes a single argument `computeNext`; the `anchor` parameter is removed. Viewport-center coords are computed internally every call (`cx = rect.width / 2; cy = rect.height / 2`).
- Wheel handler (lines 253-265) drops the `e.clientX / e.clientY` math; just calls `applyZoom((s) => s * factor)`.
- All five zoom paths — `onZoomIn`, `onZoomOut`, `onFitPage`, `onFitWidth`, ctrl+wheel — now pass nothing (lines 224, 228, 235, 242, 260).
- `pendingAnchorRef` shape unchanged (still carries `cx`/`cy` + `targetScale`); the Plan 02-13 useLayoutEffect scroll-restore math at lines 286-308 keeps working as-is — `cx`/`cy` are always center now but the formula is the same.

## Verification

- **typecheck:** `apps/web && npm run typecheck` — green
- **lint:** `apps/web && npm run lint` — green (only the two pre-existing `<img>` Next.js warnings on heic-renderer.tsx and image-renderer.tsx, unchanged from Plan 02-13)
- **build:** `apps/web && npm run build` — green, all 5 routes generated
- **test:** `npm test --workspaces --if-present` — 7 files / 46 tests pass in `packages/shared`
- **Plan 05 REQUIRED_MARKERS scan:** 24/24 markers present in `apps/web/src/**/*.tsx`

## Manual sanity walk-through

The crossfade preserves SOMETHING painted at every moment of a scale transition:

1. User clicks `+`. `setScale(1 → 1.1)` commits.
2. `useEffect([liveScale, passiveScale])` fires; `activeSlotRef.current === "A"` so it calls `setScaleB(1.1)`.
3. Slot B's `<Page>` re-keys its internal Canvas (Page.js:200), the new canvas mounts hidden — but slot B's wrapper has `opacity: 0`, so the user sees nothing changing.
4. Meanwhile, slot A is still active, `opacity: 1`, displaying the scale=1 bitmap. The active wrapper has `transform: scale(1.1 / 1)` so the visible bitmap stretches to fill the new layout box (which the outer wrapper has already grown to `naturalWidth * 1.1`). Slight blurriness, but no blank gap.
5. Slot B's render task finishes (~tens of ms), `onRenderSuccess(1.1)` fires. `handleSlotRenderSuccess("B", 1.1, ...)` runs; `activeSlotRef.current === "A" !== "B"`, `renderedScale (1.1) === liveScaleRef.current (1.1)` → `setActiveSlot("B")`.
6. CSS transitions: slot B fades opacity 0 → 1, slot A fades 1 → 0, over 80ms. The user sees a quick crisp-stretched → crisp-clean handoff. No blank.
7. The `pendingAnchorRef` from `applyZoom` is still pointing at the new scale; useLayoutEffect runs after the React commit, before paint, and writes `scrollLeft / scrollTop` against the OUTER wrapper's correct `naturalWidth * 1.1` size — viewport center stays put.
8. Subsequent zoom (1.1 → 1.21): `useEffect` updates `setScaleA(1.21)` (now A is passive). Same story, opposite direction.

Pan-drag is unaffected (independent hook, attached to the same scroll container, no zoom-state coupling).

## Manual test instruction

> Run `apps/web && npm run dev`, open a walkthrough with a multi-page PDF floor plan, ctrl+wheel zoom anywhere on the canvas — the page should grow toward the viewport center with no blank flicker, transitioning crisply to the new scale; the +/- buttons and fit-page / fit-width should feel identical.

## Self-Check: PASSED

- File created: `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-14-flicker-research.md` — FOUND
- File modified: `apps/web/src/components/viewer/pdf-renderer.tsx` — FOUND
- File modified: `apps/web/src/components/viewer/walkthrough-viewer.tsx` — FOUND
- Commit `9813b9e` (research plan) — FOUND
- Commit `3ff4378` (crossfade) — FOUND
- Commit `b108df9` (drop cursor anchor) — FOUND

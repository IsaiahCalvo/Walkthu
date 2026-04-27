---
id: 02-14
phase: 02
plan: 14
title: react-pdf zoom flicker — research + crossfade fix; drop cursor anchor
type: fix
autonomous: true
depends_on: [02-13]
requirements: []
---

# Plan 02-14 — Kill the react-pdf re-rasterize flicker on zoom

## Objective

Plan 02-13 rolled back Plan 02-12's transform-wrapper architecture and gave us
correct anchor math against an unwrapped layout. It did NOT fix the
re-rasterize flicker — the user still sees a brief blank gap when react-pdf
re-rasterizes a page after `scale` changes (ctrl+wheel, +/-, fit-page,
fit-width all show it). Per-page `loading` shimmer fires during that gap.

User report (post-02-13):

> "The plus and minus buttons and fit-page / fit-width keep the page centered,
> which is good, but the flicker is still happening. The cursor-centric zoom
> does not work, so forget cursor-centric zoom. Just have everything
> zoom-centered. Just fix the flicker on zoom."

This plan does two things:

1. **Eliminate the re-rasterize flicker** by keeping a painted canvas on
   screen at every moment of the zoom transition. (Research below; chosen
   approach in Task 2.)
2. **Drop cursor-centric zoom from the wheel handler.** Wheel zoom now uses
   viewport-center anchor — same as the +/- / fit buttons. Per user request:
   "forget cursor-centric zoom. Just have everything zoom-centered."

Out of scope: toolbar tool wiring (Phase 3), perf gate (Phase 6), zoom range
beyond [0.25, 4], pan-drag changes (works fine), image / HEIC renderers
(images don't have a re-rasterize step — the `<img>` element scales without
remounting).

## Context

@.planning/phases/02-web-viewer-shell-format-support/02-13-SUMMARY.md
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/pdf-renderer.tsx
@apps/web/src/components/viewer/asset-canvas.tsx

## Diagnosis — root cause of the flicker

Read the actual react-pdf v10.4.1 source at
`node_modules/react-pdf/dist/Page.js` and `Page/Canvas.js`. The flicker is
caused by three things in the library:

1. **`Page.js:189`** — `pageKey = ${pageIndex}@${scale}/${rotate}` — the
   internal key changes on every scale change.
2. **`Page.js:200`** — the inner `<Canvas>` is rendered with
   `key={pageKey}_canvas`, so React UNMOUNTS the old `<Canvas>` and MOUNTS
   a new one whenever `scale` changes.
3. **`Page/Canvas.js:88-91`** — on unmount the cleanup callback zeroes the
   old canvas's `width` and `height` (releases GPU memory), and on mount
   `Page/Canvas.js:61` sets the new canvas's `style.visibility = 'hidden'`
   until pdf.js finishes the render task and calls `onRenderSuccess`.

Sequence: old canvas unmounts (cleanup zeros dims) → new canvas mounts
hidden → render task starts (tens of ms) → success → visibility cleared.
For the duration of the render task, the page area is empty — that is the
flicker the user sees. The Plan 02-12 shimmer fallback paints into that
gap, which is also flickery.

There is no built-in `keepCanvas` / `noUnmount` flag in v10.4.1 — confirmed
by reading `Page.d.ts` (full prop list) and the v10 README sections on
`Page` (no smooth-zoom guidance). The library docs explicitly warn against
CSS-resizing the canvas because it desynchronises text/annotation layers,
but **we already have `renderTextLayer={false}` and
`renderAnnotationLayer={false}`** — that warning doesn't apply to us, which
opens up CSS-transform tricks that wouldn't work for a typical react-pdf
deployment.

## Candidate workarounds (ranked)

### A — Crossfade two `<Page>` components (CHOSEN)

Keep the previously-rendered `<Page>` mounted at its old scale while the
new `<Page>` rasterizes at the new scale. When the new page's
`onRenderSuccess` fires, fade the old out and drop it. During the
crossfade window, SOMETHING is always painted at the right viewport size,
so the user never sees a blank.

Pros:
- Surgical. Stays inside react-pdf. No CSS-resize hacks. No second engine.
- Exact same `<Page scale={...}>` usage we have today, just doubled.
- Each `<Page>` owns its own canvas lifecycle — the old canvas's
  `cleanup()` only fires when WE unmount the old `<Page>`, after the new
  one is ready.
- Layout box of the OUTER wrapper follows the new (committed) scale; the
  old page is positioned absolute on top so it doesn't fight layout.

Cons:
- Roughly 2× memory during the crossfade window (~tens of ms). Acceptable
  for v1.
- Two pdf.js render tasks can overlap at peak; pdf.js handles concurrent
  `getPage(...).render(...)` calls per the API, so no correctness issue.
- The old page lingers visually if the new one fails to render — handled
  by also dropping it on `onRenderError`.

### B — Render at high base scale + CSS-scale-down

Rasterize once at `scale=2.5` (our `MAX_SCALE = 4` would be too memory-
heavy on every floor at every page); apply
`transform: scale(userScale / 2.5)` to the wrapper for any user scale ≤
base. No re-rasterize unless the user exceeds 2.5×.

Pros: zero re-rasterize for in-range zoom.
Cons: blurry past base scale; ~6× memory floor at base; this is exactly
the wrapper Plan 02-12 had problems with (column layout + transform-origin
+ width compensation), reintroduced. Rejected.

### C — CSS-scale the existing canvas only (not a wrapper)

Apply `transform: scale(liveScale / committedScale)` directly on the
`<canvas>` DOM node via `canvasRef`. Skip layout-width compensation; let
the OUTER `<AssetCanvas>` size to the new scale; the canvas inside is
visually-stretched until the next rasterize. This is what Plan 02-12 tried
at the wrong DOM level.

Pros: simpler than A.
Cons: stretched bitmap is blurry during the transition; layout-width vs
canvas-natural-size mismatch creates a brief layout shift; still need a
debounce timer to commit `scale` to react-pdf, which reintroduces the
"shimmer flash on commit" problem 02-12 had. Acceptable fallback if A
turns out infeasible.

### D — `useDeferredValue(scale)` alone

Already in place from Plan 02-13. Coalesces wheel-burst re-rasterizes but
does not solve the per-rasterize flicker — each commit still unmounts and
remounts the canvas. NOT a solution by itself; keep it as the back-
pressure mechanism orthogonal to A.

### E — Bypass react-pdf, use pdfjs-dist directly

Hand-roll a `<canvas>`-based page that re-paints (not remounts) on scale
change. No flicker by construction. Bigger refactor; loses react-pdf's
`<Document>` lifecycle / loading / error handling. Defer to v2 if even A
is insufficient.

## Chosen approach

**Option A (crossfade two `<Page>` components) + keep D
(`useDeferredValue`) for back-pressure.**

Rationale: A is the only option that's both (a) zero blank-frame by
construction and (b) doesn't depend on a CSS-transform layer that fought
the column-flex layout in 02-12. D stays so wheel bursts don't queue
dozens of crossfades.

## Tasks

### Task 1 — Research + plan doc (this file)

**Type:** auto

Read react-pdf v10.4.1 source (`node_modules/react-pdf/dist/Page.js`,
`Page/Canvas.js`, `Page.d.ts`, README), confirm root cause, document
ranked workarounds. Commit the plan doc.

**Commit:** `docs(02-14): flicker research plan + ranked workarounds`

### Task 2 — Implement crossfade + drop cursor anchor

**Type:** auto

`apps/web/src/components/viewer/pdf-renderer.tsx`:

- Add per-page state: `committedScale: number` (the scale of the page
  whose canvas is currently fully painted) and `liveScale: number` (the
  prop value, the target).
- When `liveScale !== committedScale`: render TWO `<Page>` components
  inside the per-page wrapper:
  - The "old" page at `scale={committedScale}` with `position: absolute;
    top: 0; left: 0;` and `transform-origin: top left;
    transform: scale(liveScale / committedScale)` so its painted bitmap
    visually fills the new layout box during the crossfade.
  - The "new" page at `scale={liveScale}`, in normal flow, with
    `opacity: 0` and a CSS transition on opacity (~80ms ease).
- On the new page's `onRenderSuccess`: set a state flag that flips the
  new page's opacity to 1, fades the old page's opacity to 0, and on
  CSS transitionend drops the old page from the tree by setting
  `committedScale = liveScale`.
- `onRenderError` on the new page also drops the crossfade and reverts
  to a single `<Page scale={liveScale}>` so a transient render error
  doesn't leave the old bitmap stuck on screen.
- Memoize the `Document file={...}` object via `useMemo` (the react-pdf
  FAQ explicitly warns that an inline literal triggers re-fetch on every
  render — confirmed in
  `node_modules/react-pdf/wiki/Frequently-Asked-Questions`).

`apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Refactor `applyZoom` to take ONE arg (`computeNext`) — no `anchor`
  param. Compute `cx = rect.width / 2; cy = rect.height / 2` internally
  every time. The four call sites (zoom in, zoom out, fit-page,
  fit-width, wheel) pass nothing.
- Remove `e.clientX / clientY` cursor math from the wheel handler.
- `pendingAnchorRef` keeps `{ docX, docY, cx, cy, targetScale }` shape;
  cx/cy are always center-of-viewport now.
- The Plan 02-13 scroll-restore (useLayoutEffect, gated on targetScale)
  is unchanged — it still works the same way against the unwrapped
  layout, just with center coords.
- Keep `useDeferredValue(scale)` (Plan 02-13).

(`asset-canvas.tsx` unchanged — pass-through stays.)

(`image-renderer.tsx` and `heic-renderer.tsx` unchanged — they don't
re-rasterize on zoom; the `<img>` scales smoothly via layout.)

**Verification:**

- typecheck + lint + build + test all green.
- Plan 05 marker scan (24 testids) all present.
- Reasoning walk-through: ctrl+wheel anywhere on the canvas → page zooms
  toward viewport center, no blank flicker, smooth handoff to crisp
  pixels. Same for +/-, fit-page, fit-width.
- Pan-drag still works (independent of the zoom path; same hook).

**Commit:** `feat(02-14): smooth react-pdf zoom via crossfade two-page render`
plus a separate `fix(02-14): drop cursor anchor — wheel zoom now centers like buttons`
if the changes split cleanly.

### Task 3 — Wrap-up + summary

**Type:** auto

Run typecheck + lint + build + test. Confirm 24 Plan 05 REQUIRED_MARKERS
still present. Write
`.planning/phases/02-web-viewer-shell-format-support/02-14-SUMMARY.md`
documenting the research findings (one-paragraph A-E summary), the chosen
approach with file:line citations, and the one-line manual-test
instruction.

**Commit:** `docs(02-14): plan summary`

## Success criteria

- Per-page crossfade renders TWO `<Page>` components during a scale
  transition; the old one is dropped only after the new one's
  `onRenderSuccess` (or `onRenderError`) fires.
- No transform-wrapper around the renderer (Plan 02-13's flat layout
  preserved).
- `applyZoom` takes one arg; cursor coords no longer enter the math.
- Wheel handler no longer reads `e.clientX/Y`.
- All four button paths (+, -, fit-page, fit-width) use viewport center
  (already true; just stays).
- typecheck + lint + build + test green.
- Plan 05 REQUIRED_MARKERS scan passes (24/24).
- `<Document file={...}>` is fed a memoized object so the PDF doesn't
  re-fetch on every render (defensive — even though we currently pass
  the URL string, future props could regress this).

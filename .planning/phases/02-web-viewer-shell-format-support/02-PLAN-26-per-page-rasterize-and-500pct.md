---
phase: 02
plan: 26
id: 02-26
title: Per-page settle rasterize (visible ± 1) and zoom up to 500%
type: standard
autonomous: true
depends_on: [02-25]
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, settle, rasterize, intersection-observer, max-scale]
requirements: []
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-26-per-page-rasterize-and-500pct.md
    - .planning/phases/02-web-viewer-shell-format-support/02-26-SUMMARY.md
---

# Phase 02 Plan 26 — Per-Page Settle Rasterize, 500% Zoom

User report after Plan 02-25:

> 1. Settle re-rasterize is still too noticeable. Can we re-rasterize
>    only the current page being viewed + the page before and after it,
>    to make this faster?
> 2. Allow zoom past 400% — let it go to 500%.

Plan 02-25 dropped the settle debounce to 150 ms and capped DPR at 2,
but every page in a multi-page PDF still re-rasterizes on settle —
walkthrough-viewer holds a single `committedBaseScale` number that
flows through `<AssetCanvas baseScale=…>` to `BaseScalePage`'s
`<Page scale={baseScale}>`. A 10-page PDF therefore does 10 rasterizes
on every settle, even though only one or two pages are on screen.

For (2): `MAX_SCALE = 4` (`walkthrough-viewer.tsx:27`) clamps wheel-
zoom (`:600`), button-zoom (`:431`), and the rasterize-cap branch
(`:397`). Lift to 5.

## FIX 1 — Per-page rasterization (visible ± 1 neighbor)

Files: `apps/web/src/components/viewer/pdf-renderer.tsx`,
`apps/web/src/components/viewer/walkthrough-viewer.tsx`

Lift the rasterization concern entirely into `pdf-renderer.tsx` per
"option (a)" in the brief — the renderer is the only place that knows
about its own `BaseScalePage` instances and their DOM nodes.

### Wire-up

`walkthrough-viewer.tsx`:

- Drop the `committedBaseScale` state and the `useEffect` that bumps
  it on settle. Keep `INITIAL_BASE_SCALE` (just for the initial seed
  passed down) and `RASTERIZE_SETTLE_MS`.
- Replace the prop chain `committedBaseScale` (number) with
  `targetBaseScale` (number — the live display scale capped at
  `MAX_SCALE`) AND keep an imperative ref so we can fire the settle
  decision from the viewer's existing zoom-state debounce.

  Simpler: keep a `useEffect([transform.scale])` that, on settle,
  fires a callback `pdfRendererRef.current?.commitSettle(targetScale)`
  via `useImperativeHandle`. The renderer holds per-page state and
  decides which page indices to update.

`pdf-renderer.tsx`:

- Convert single `baseScale` prop into per-page state inside the
  renderer. Initial seed = `INITIAL_BASE_SCALE` (props default `2`).
- `pageBaseScales: Record<number, number>` keyed by `pageIndex`.
- IntersectionObserver in a `useEffect` that observes each
  pageWrapper (`[data-page-index]`) with `root = viewportRef.current`
  (passed down from walkthrough-viewer; or — to avoid a new prop — use
  default `root = null` which is the browser viewport, since the
  walkthrough viewport spans the visible area inside the page anyway).
  On entries, mutate a `visibleIndicesRef.current: Set<number>` set —
  no re-render needed.
- `useImperativeHandle(ref, () => ({ commitSettle(targetScale) }))`
  exposes the settle hook. Inside `commitSettle`:
  ```ts
  const targets = new Set<number>();
  for (const idx of visibleIndicesRef.current) {
    targets.add(idx);
    targets.add(idx - 1);
    targets.add(idx + 1);
  }
  setPageBaseScales((prev) => {
    let changed = false;
    const next = { ...prev };
    for (const idx of targets) {
      if (idx < 0 || idx >= pages) continue;
      const cur = next[idx] ?? INITIAL_BASE_SCALE;
      if (targetScale > cur) {
        next[idx] = targetScale;
        changed = true;
      }
    }
    if (!changed) return prev;
    if (process.env.NODE_ENV !== "production") {
      console.log("[zoom:rasterize]", {
        targetIndices: [...targets].filter(
          (i) => i >= 0 && i < pages,
        ),
        targetScale,
        ts: Date.now(),
      });
    }
    return next;
  });
  ```
- Each `<BaseScalePage>` reads `pageBaseScales[pageIndex] ?? INITIAL_BASE_SCALE`.

### Viewport ref decision

The IntersectionObserver root must be the *viewer's viewport* (the
non-scrolling Plan 02-23 div), not `null` — otherwise pages outside
the visible viewport but inside the browser window would be marked
visible. Thread `viewportRef` from walkthrough-viewer down through
`AssetCanvas` to `PdfRenderer` as a `viewportRef?: RefObject<HTMLElement | null>`
prop. AssetCanvas just forwards it.

Alternatively, query `document.querySelector('[data-testid="walkthrough-viewer"]')`
inside the renderer — but the cleaner answer is forwarded ref.

### Settle trigger

Walkthrough-viewer keeps the existing `useEffect([transform.scale])`
debounce; instead of calling `setCommittedBaseScale(target)`, it calls
`pdfRendererRef.current?.commitSettle(target)`. Same 150 ms delay,
same cancel-on-rezoom, same MAX_SCALE cap (now 5 — see FIX 2).

### Telemetry

`[zoom:rasterize]` log shape changes from
`{ oldBase, newBase, scale, ts }` to
`{ targetIndices: number[], targetScale: number, ts: number }`.

## FIX 2 — MAX_SCALE 4 → 5

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

Three sites:
- `:27` `const MAX_SCALE = 4;` → `5`
- `:397` rasterize-cap `const cap = MAX_SCALE;` already references it
  — no change beyond the constant.
- `:431` `applyZoomButton` clamp call site references `MAX_SCALE`
  directly.
- `:600` wheel-zoom rAF flush clamp references `MAX_SCALE` directly.

Verify by `grep -n 'MAX_SCALE\|MAX_ZOOM\|, 4)\|0.25.*4' apps/web/src/components/viewer/`
that no hardcoded `4` clamps remain. (The `MAX_PDF_DEVICE_PIXEL_RATIO`
constant in `pdf-renderer.tsx` is unrelated; leave at 2.)

`zoom-controls.tsx` displays `Math.round(scale * 100) + "%"` (`:74`)
with no cap — at scale=5 it shows "500%" naturally.

Pan-bounds `clampTransform` does not depend on MAX_SCALE — it clamps
relative to current `scale`. Leave alone.

## Tasks

- **Task 1 — Plan doc** (this file).
  Commit: `docs(02-26): plan`
- **Task 2 — FIX 1: per-page rasterize on settle.** Refactor
  `pdf-renderer.tsx` to hold per-page `pageBaseScales` state. Add
  IntersectionObserver tracking visible indices. Expose
  `commitSettle(targetScale)` via `useImperativeHandle`. Walkthrough-
  viewer drops `committedBaseScale` state, calls into the renderer
  ref on settle. Thread `viewportRef` through `AssetCanvas` to the
  renderer. Telemetry: `[zoom:rasterize]` logs `targetIndices`.
  Commit: `feat(02-26): per-page rasterize on settle (visible ± 1 neighbor)`
- **Task 3 — FIX 2: allow zoom up to 500%.** `MAX_SCALE = 4` → `5`.
  Verify no hardcoded `4` clamps. ZoomControls already displays the
  percent without a cap.
  Commit: `feat(02-26): allow zoom up to 500%`
- **Task 4 — Wrap-up.** typecheck, lint, build, tests. Plan 05
  REQUIRED_MARKERS unchanged (24 still present). Mental walkthrough.
  Write `02-26-SUMMARY.md`.
  Commit: `docs(02-26): plan summary`

## Verification (mental walkthrough)

- Open a 10-page PDF. Scroll to page 3 (so page 2/3/4 are visible or
  near-visible). Zoom in past 200%. After settle (~150 ms), only
  page 2/3/4 re-rasterize → much faster perceived settle. Telemetry
  `[zoom:rasterize]` logs `targetIndices: [2, 3, 4]` (or similar).
  Pages 0/1/5/6/… keep their old (lower) base scale; CSS-downscale of
  the prior bitmap remains visually fine until the user scrolls to
  them, at which point the next settle bumps them.
- Zoom to 500% — clamp now allows it; page stays sharp because
  rasterize tracks the visible-window's scale up to MAX_SCALE = 5.
  Telemetry `[zoom:apply]` shows `newScale: 5` at the upper bound.
- Single-page PDF (or page 0 visible) — visible-window collapses to
  `{0}`, neighbors {-1, 0, 1} → filtered to `{0, 1}` if pages > 1
  else `{0}`. Same fast-path behaviour.
- Image / HEIC floors — unaffected (already ignore baseScale per
  asset-canvas branch).

## Acceptance criteria

- **Given** a multi-page PDF, **when** the user zooms past 200% and
  the settle debounce fires, **then** only the visible page(s) and
  one page on each side re-rasterize at the new scale; other pages
  retain their current base scale.
- **Given** the user zooms in past 400%, **when** the wheel/button
  clamp engages, **then** the scale ceiling is 5.0 (= 500%) instead
  of 4.0.
- **Given** the existing Plan 02-25 pan-bounds and trackpad-pinch
  behaviour, **when** Plan 02-26 lands, **then** clamping and pinch
  routing are unchanged (regression-free).

## DO NOT CHANGE

- `apps/web/src/components/viewer/zoom-controls.tsx` — display already
  handles arbitrary scale via `Math.round(scale * 100) + "%"`. Plan
  02-26 is logic-only.
- `apps/web/src/components/viewer/use-pan-drag.ts` — pan-drag is
  scale-independent.
- `apps/web/src/components/viewer/asset-canvas.tsx` — only minimal
  prop forwarding for `viewportRef`; do not add baseScale logic.
- `02-VERIFICATION.md` — out of scope (per orchestrator).
- All Phase 1 working-tree leftovers — out of scope.

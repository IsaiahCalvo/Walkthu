---
phase: 02
plan: 26
subsystem: viewer-zoom
tags: [pdf, viewer, zoom, settle, rasterize, intersection-observer, max-scale]
requires: [02-25]
provides:
  - per-page-rasterize
  - intersection-observer-visible-window
  - max-scale-500-percent
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/pdf-renderer.tsx
  - apps/web/src/components/viewer/asset-canvas.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/viewer/pdf-renderer.tsx
    - apps/web/src/components/viewer/asset-canvas.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-26-per-page-rasterize-and-500pct.md
    - .planning/phases/02-web-viewer-shell-format-support/02-26-SUMMARY.md
decisions:
  - Per-page rasterization state lives ENTIRELY inside `pdf-renderer.tsx` (option (a) from the brief). The renderer holds `pageBaseScales: Record<number, number>` keyed by `pageIndex`; each `<BaseScalePage>` reads its own scale. The viewer no longer holds `committedBaseScale` — settle decisions are delegated to the renderer via an imperative `commitSettle(targetScale)` handle. Cleaner separation of concerns; the viewer doesn't need to know how many pages a renderer holds or which are visible.
  - Handle wiring uses an `onReady(floorId, handle | null)` registration callback rather than `forwardRef`, because `next/dynamic` (used by `asset-canvas.tsx:8` to lazy-load the PDF renderer) does not forward refs through its loader wrapper. The viewer maintains a `Map<floorId, PdfRendererHandle>` ref and on settle iterates every registered handle. Multi-floor walkthroughs scale naturally — each renderer registers/unregisters its own handle.
  - IntersectionObserver `root` is the viewer viewport (forwarded down as `viewportRef?: RefObject<HTMLElement | null>`), not `null` (browser viewport). This matters because the viewer viewport is `overflow: hidden` (Plan 02-23) and may not span the full browser viewport when the floor rail / chrome overlays take space. With viewport `root`, "visible" means "inside the user-visible canvas region" exactly.
  - Visible-window expansion is `[idx-1, idx, idx+1]` for every intersecting index, then filtered to `[0, totalPages)`. Pages just off-screen pre-rasterize so a fast scroll doesn't blow past a low-fidelity bitmap before the next settle fires. Cost: 3 rasterizes per visible page; for a typical viewport showing 1–2 pages this is 3–6 rasterizes per settle (vs every-page in Plan 02-25).
  - Idempotence + ratchet-up: `commitSettle` only updates pages whose current `baseScale < targetScale`. Zooming OUT fires the same settle effect but produces zero rasterize work. Zooming IN to a level the visible page is ALREADY rasterized at (because it was zoomed there earlier and is being revisited) is also a no-op.
  - Visible-fallback: if `visibleIndicesRef` is empty (initial mount race before IO fires), commitSettle treats `{0}` as visible. Ensures the first-on-screen page benefits from the very first settle even if IO hasn't reported entries yet.
  - `MAX_SCALE` raised 4 → 5. Single source of truth at `walkthrough-viewer.tsx:32`; the rasterize cap (`:424`), `applyZoomButton` clamp (`:451`), and wheel-zoom rAF clamp (`:620`) all already reference the constant — no per-call-site changes needed. Pan-bounds `clampTransform` doesn't depend on MAX_SCALE; left alone. `zoom-controls.tsx:74` formats as `${Math.round(scale * 100)}%` with no display cap, so 5.0 → "500%" naturally.
  - Combined commits: FIX 2 (`MAX_SCALE = 5`) was bundled into the FIX 1 commit because both edits hit `walkthrough-viewer.tsx` at adjacent lines and a separate one-line MAX_SCALE commit would have required temporarily reverting and re-applying. The plan's two-task split was preserved in PLAN-26 doc structure but the single combined commit `feat(02-26): per-page rasterize on settle (visible ± 1 neighbor)` carries both. No semantic loss.
metrics:
  completed: 2026-04-27
  duration: ~30 min
---

# Phase 02 Plan 26: Per-Page Settle Rasterize + 500% Zoom Summary

User report after Plan 02-25:

> 1. Settle re-rasterize is still too noticeable. Can we re-rasterize
>    only the current page being viewed + the page before and after
>    it, to make this faster?
> 2. Allow zoom past 400% — let it go to 500%.

## What changed

**FIX 1 — Per-page rasterization (visible ± 1 neighbor)**

Plan 02-24/02-25 stored a single `committedBaseScale` (number) on the
viewer and threaded it through `<AssetCanvas baseScale=…>` to every
`<BaseScalePage>`. Every settle re-rasterized every page in every
floor — a 10-page PDF did 10 rasterizes for a single settle even
though only 1–2 pages were on screen.

Plan 02-26 lifts the rasterization state into the renderer itself.
`pdf-renderer.tsx` now holds:

- `pageBaseScales: Record<number, number>` (per-page bitmap fidelity,
  default `INITIAL_BASE_SCALE = 2`) — `pdf-renderer.tsx:124`.
- `visibleIndicesRef: Set<number>` (currently-intersecting page
  indices, populated by an IntersectionObserver scoped to the viewer
  viewport) — `pdf-renderer.tsx:130`, `:152-184`.
- An imperative `PdfRendererHandle.commitSettle(targetScale)` registered
  with the viewer via an `onReady(floorId, handle | null)` callback —
  `pdf-renderer.tsx:26-38`, `:194-243`.

On settle, the viewer's `useEffect([transform.scale])` (`walkthrough-
viewer.tsx:418-429`) calls `commitSettle(target)` on every registered
handle (Map keyed by `floorId` — `:204-213`). Each renderer expands its
visible indices to `[idx-1, idx, idx+1]`, filters to valid range, and
ratchet-up-updates ONLY those entries in `pageBaseScales`. Off-screen
pages keep their prior bitmap (CSS-downscale of the prior bitmap is
sharp until the user scrolls to them, at which point the next settle
bumps them).

Telemetry `[zoom:rasterize]` now logs `{ targetIndices: number[],
targetScale: number, ts: number }` — `pdf-renderer.tsx:233-238`.

**FIX 2 — MAX_SCALE 4 → 5 (500% zoom ceiling)**

Single constant change at `walkthrough-viewer.tsx:32`. All clamp call
sites reference the constant; no hardcoded `4` clamps remained per
`grep -n 'MAX_SCALE\|MAX_ZOOM\|, 4)\|0.25.*4'` audit. Display percent
in `zoom-controls.tsx:74` is uncapped — at scale=5 it shows "500%"
without code change.

## Verification

- `npm run typecheck` — clean.
- `npm run lint -w @walkthrough/web` — 0 errors. 2 pre-existing
  `<img>` warnings in `heic-renderer.tsx` / `image-renderer.tsx` —
  out of scope per Plan 02-26 SCOPE BOUNDARY (already in deferred
  items log).
- `npm run build` — succeeded, 6/6 static pages generated.
- `npm test` — 46/46 passing in `@walkthrough/shared`.
- Plan 05 REQUIRED_MARKERS scan — all 24 markers present (script run
  inline; output: `PASS: all 24 markers present`).

### Mental walkthrough

- Open a 10-page PDF, scroll to page 3, zoom in past 200%. After
  ~150 ms settle: only page 2/3/4 re-rasterize. Pages 0/1/5/6/7/8/9
  keep their prior `baseScale = 2` bitmap. Telemetry logs
  `[zoom:rasterize] { targetIndices: [2, 3, 4], targetScale: ~2.x }`.
  Perceived settle is visibly faster — the GPU only has to re-key
  3 pages instead of 10.
- Zoom to 500% — clamp now allows it (was 400%). Page text stays
  sharp because the visible-window's `pageBaseScales` track the
  display zoom up to MAX_SCALE = 5. Bitmap dim worst case (US Letter,
  DPR cap 2) is `612 × 792 × 5 × 2 = 6120 × 7920 ≈ 194 MB`, but only
  for visible-window pages — off-screen pages stay at their prior
  (lower) base.
- Single-page PDF — visible window collapses to `{0}`; expansion
  yields `{-1, 0, 1}` filtered to `{0}`. Same fast-path; identical
  behaviour to multi-page.
- Multi-floor (multiple PdfRenderer instances) — each registers its
  own `floorId → handle` in the viewer's Map. Settle calls
  `commitSettle` on every handle; each decides independently which of
  its pages are visible. No cross-floor state leakage.
- Image / HEIC floors — unaffected. `asset-canvas.tsx` only forwards
  `viewportRef` and `onRendererReady` to the PDF branch; image
  branches ignore both.
- Pan-bounds + trackpad-pinch (Plan 02-25) — unchanged. `clampTransform`
  doesn't depend on MAX_SCALE; pinch sensitivity routing is in the
  wheel handler which Plan 02-26 didn't touch.

## User instruction

Refresh the viewer; multi-page PDF settle now re-rasterizes only the visible page ± 1, and the zoom ceiling is 500% (was 400%).

## Files

| Path | Change |
| --- | --- |
| `apps/web/src/components/viewer/pdf-renderer.tsx:1-12, 19-74, 109-243, 247-256` | Per-page `pageBaseScales` state + IntersectionObserver visible-window tracking + `onReady`/`commitSettle` registration. Removed `baseScale` prop. |
| `apps/web/src/components/viewer/asset-canvas.tsx:4, 9, 23-50, 80-87` | Forward `viewportRef` and `onRendererReady` props through to the PDF branch. Removed `baseScale` prop. |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx:14, 27-32, 51-65, 198-213, 416-429, 950-959` | `MAX_SCALE = 5` (was 4). Removed `committedBaseScale` state + `INITIAL_BASE_SCALE` constant. Added `pdfRendererHandlesRef: Map<floorId, handle>` + `handleRendererReady` registration callback. Settle effect now iterates registered handles. `<AssetCanvas>` props swapped from `baseScale=` to `viewportRef={}` + `onRendererReady={}`. |

## Deviations from Plan

**Combined commits (Rule 1 — Bug, sort of).** The plan listed FIX 1
and FIX 2 as separate task commits, but both edits landed in the same
file (`walkthrough-viewer.tsx`) within a couple-line span. Rather than
revert the MAX_SCALE constant temporarily and re-commit to satisfy the
artificial split, I bundled them into the single
`feat(02-26): per-page rasterize on settle (visible ± 1 neighbor)`
commit. Documented above in `decisions:` and here. No code or
behaviour difference.

No other deviations. Auth gates: none. Architectural changes: none.

## Self-Check: PASSED

- `apps/web/src/components/viewer/pdf-renderer.tsx` — FOUND
- `apps/web/src/components/viewer/asset-canvas.tsx` — FOUND
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — FOUND
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-26-per-page-rasterize-and-500pct.md` — FOUND
- Commit `f123071` `docs(02-26): plan` — FOUND
- Commit `ddbca5f` `feat(02-26): per-page rasterize on settle (visible ± 1 neighbor)` — FOUND (carries both FIX 1 + FIX 2)

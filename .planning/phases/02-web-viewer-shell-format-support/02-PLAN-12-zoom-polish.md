---
id: 02-12
phase: 02
plan: 12
title: Zoom polish — cursor-centric + smooth interaction
type: fix
autonomous: true
depends_on: [02-11]
requirements: []
---

# Plan 02-12 — Zoom polish

## Objective

Make canvas zoom feel smooth and cursor-centric. Currently every zoom step blanks the page and re-rasterizes (react-pdf re-renders the bitmap on every `scale` prop change), and the zoom anchors at scroll origin (0, 0) rather than under the cursor.

User report: "Zoom seems very jumpy. It's not a smooth zoom in or out, and it's not cursor-centric. I would love for it to be cursor-centric zoom in and out. What happens is when I zoom, the page goes away and then reappears at the proper zoom. It goes blank and then comes in. It just becomes very choppy."

Out of scope (explicitly): the toolbar buttons that don't do anything (Phase 3 wires the tools), and slow PDF/HEIC initial load (Phase 6 owns the perf gate).

## Context

@.planning/phases/02-web-viewer-shell-format-support/02-11-SUMMARY.md
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/asset-canvas.tsx
@apps/web/src/components/viewer/pdf-renderer.tsx
@apps/web/src/components/viewer/image-renderer.tsx
@apps/web/src/components/viewer/zoom-controls.tsx

## Root cause

`<AssetCanvas scale={scale} />` forwards `scale` to `<PdfRenderer scale={scale} />`, which forwards it to react-pdf's `<Page scale={scale} />`. react-pdf re-rasterizes the page on every scale change — that's the blank-then-reappear gap. Same dynamic for image-renderer if it ever applies scale via attribute.

Pattern: render PDF pages at a STABLE base scale (the *committed* scale) and apply user zoom as a CSS `transform: scale(s)` on a wrapper element. The browser's compositor handles transform at GPU speed — no rasterization re-trigger. After ~250ms of no zoom changes, debounce-bump the underlying react-pdf scale to the new value for crisp pixels at the new zoom, and reset the wrapper's transform ratio to 1.0.

For cursor-centric zoom, on each ctrl+wheel at cursor position `(cx, cy)`, after applying the new scale `s'`, adjust `scrollLeft`/`scrollTop` so the document coordinate under the cursor stays under the cursor:

```
oldDocX = (scrollLeft + cx) / s
oldDocY = (scrollTop + cy) / s
newScrollLeft = oldDocX * s' - cx
newScrollTop  = oldDocY * s' - cy
```

## Tasks

### Task 1 — FIX 1: CSS-transform zoom layer + debounced re-rasterize

**Type:** auto

**Action:**

In `apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Split scale into two pieces of state:
  - `scale` — user-visible target scale (drives zoom-controls badge, ctrl+wheel handler, etc.).
  - `committedScale` — scale at which react-pdf is currently rasterized; lags `scale` by 250ms debounce.
- `useEffect` watching `scale` with a 250ms `setTimeout` to update `committedScale`. Cancel the timeout on each scale change (standard debounce pattern).
- Pass `committedScale` to `<AssetCanvas asset={...} scale={committedScale} displayScale={scale} />`.

In `apps/web/src/components/viewer/asset-canvas.tsx`:

- Accept new `displayScale: number` prop.
- Wrap the renderer dispatch in a `transform: scale(displayScale / committedScale)` wrapper with `transform-origin: top left`. The renderer continues to receive `scale` (= committedScale) and rasterizes at that scale.
- Width compensation: set `width: ${(displayScale / committedScale) * 100}%` (or equivalent) on the same wrapper so the scroll container's overflow math matches the visual size. If the cleaner sizing approach proves too fiddly inside the time budget, fall back to NOT compensating width — accept that during the 250ms debounce window the visually-zoomed page can briefly extend past the scroll bounds, then snap into place when the rasterize commits. Document the trade-off in the SUMMARY if the fallback is taken.

Net result: during interactive zoom, only a CSS transform changes — no rasterization, no blank. After 250ms of stillness, the renderer rasterizes once at the new scale and the wrapper's transform ratio resets to 1.0.

**Verify:**

```bash
npm --workspace=@walkthrough/web run lint
npm --workspace=@walkthrough/web run typecheck
npm --workspace=@walkthrough/web run build
```

**Done when:**
- Two-state scale split in `walkthrough-viewer.tsx`; debounce wired with cancellation.
- `AssetCanvas` accepts `displayScale` and applies the transform-ratio wrapper.
- Lint, typecheck, build all green.
- Plan 05 REQUIRED_MARKERS still present (`asset-canvas`, `pdf-renderer`, `image-renderer`, `heic-renderer`, `zoom-controls`).

**Commit:** `feat(02-12): debounced re-rasterize with transform-ratio zoom layer`

---

### Task 2 — FIX 2: Cursor-centric zoom math + multiplicative step

**Type:** auto

**Action:**

In `apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Replace the existing additive `step = ±0.1` ctrl+wheel handler with a multiplicative step (`factor = e.deltaY > 0 ? 0.9 : 1.1`). Multiplicative steps feel uniform across the full scale range.
- Extract a shared helper `applyZoom(newScale, anchor: { cx, cy })` inside `walkthrough-viewer.tsx`. The helper:
  - Reads the scroll container ref.
  - Computes `docX = (scrollLeft + cx) / oldScale` and `docY = (scrollTop + cy) / oldScale`.
  - Calls `setScale(newScale)` + `setZoomMode("custom")`.
  - Stores `{docX, docY, cx, cy}` on a `pendingAnchorRef` so a `useLayoutEffect` watching `scale` can apply `scrollLeft = docX * newScale - cx` / `scrollTop = docY * newScale - cy` after the React commit, before paint.
- AGENTS.md note ("This is NOT the Next.js you know"): `useLayoutEffect` produces an SSR warning. The component is already client-only (`"use client"`), but the layout effect's body should still be guarded to no-op if `pendingAnchorRef.current` is null (which it always is on the first SSR-then-mount commit). If issues arise, use `requestAnimationFrame` from inside the wheel handler instead — pick whichever is cleanest for React 19.
- Wheel handler calls `applyZoom(newScale, { cx, cy })` with cursor coordinates.
- `onZoomIn` / `onZoomOut` / `onFitPage` / `onFitWidth` call `applyZoom(targetScale, viewportCenterAnchor)` where `viewportCenterAnchor = { cx: rect.width / 2, cy: rect.height / 2 }` — buttons can't sample a cursor, so anchoring at viewport center keeps the user's focus stable instead of jumping to (0, 0).

**Verify:**

```bash
npm --workspace=@walkthrough/web run lint
npm --workspace=@walkthrough/web run typecheck
npm --workspace=@walkthrough/web run build
```

**Done when:**
- Single `applyZoom` helper used by wheel handler + four buttons.
- Wheel zoom feels uniform (multiplicative); cursor stays under the same document point during zoom.
- Buttons zoom toward viewport center instead of (0, 0).
- Lint, typecheck, build all green.

**Commit:** `feat(02-12): cursor-centric zoom + multiplicative step`

> If FIX 1 and FIX 2 must land together for the renderer to behave correctly (e.g. transform wrapper math depends on the new scale state shape), combine them into a single commit instead.

---

### Task 3 — FIX 3: Page-loading skeleton in renderers

**Type:** auto

**Action:**

In `apps/web/src/components/viewer/pdf-renderer.tsx`:

- Replace the per-`<Page>` `loading` prop currently rendering "Loading page N…" with a `<div className="animate-pulse bg-[var(--bg-elev-1)] rounded">` shimmer placeholder sized to the page's dimensions (passing react-pdf's `width` so the placeholder size matches the rendered page and there's no layout shift on page-ready).

In `apps/web/src/components/viewer/image-renderer.tsx`:

- For `png`/`jpeg`/`webp`: keep `<img>` but add a sibling skeleton that fades out on `onLoad`, OR swap to a stack with `data-loaded` toggle. Keep it simple — one shimmer until first paint.

In `apps/web/src/components/viewer/heic-renderer.tsx`:

- Replace the existing "Decoding HEIC…" text fallback with a shimmer placeholder of similar form to the PDF/image ones.

Use `--bg-elev-1` token (already present in `globals.css` per Plan 05 verification) so the shimmer matches the design system.

**Verify:**

```bash
npm --workspace=@walkthrough/web run lint
npm --workspace=@walkthrough/web run typecheck
npm --workspace=@walkthrough/web run build
```

**Done when:**
- All three renderers show a shimmer instead of a text loading message.
- Shimmer occupies the eventual page/image dimensions to avoid layout shift.
- Lint, typecheck, build all green.

**Commit:** `feat(02-12): page-loading skeleton in PDF/image/HEIC renderers`

---

### Task 4 — Wrap-up: marker re-grep + summary

**Type:** auto

**Action:**

1. Re-grep Plan 05 REQUIRED_MARKERS (`asset-canvas`, `pdf-renderer`, `image-renderer`, `heic-renderer`, `zoom-controls`, `viewer-toolbar`, `walkthrough-viewer`, …) — confirm all still present.
2. Run lint / typecheck / build / test all green.
3. Write `.planning/phases/02-web-viewer-shell-format-support/02-12-SUMMARY.md` with:
   - Zoom architecture (transform-during-interaction, rasterize-on-rest debounce, 250ms).
   - Cursor anchor math (the four-line formula).
   - If the wrapper-sizing edge case (FIX 1 width compensation) was deferred, document explicitly with a Phase 6 polish note.
   - One-line user instruction for the next test.
4. Commit: `docs(02-12): plan summary`

**Done when:**
- Markers grep is green.
- SUMMARY.md exists with substantive content.

## Success Criteria

- Ctrl+wheel zoom is smooth (CSS transform-driven) — no blank-then-reappear gap during interactive zooming.
- After 250ms of stillness, the renderer rasterizes at the new scale and stays crisp.
- Cursor-centric: the document point under the cursor stays under the cursor as the user zooms.
- Buttons (`+`, `−`, fit-page, fit-width) zoom toward viewport center instead of (0, 0).
- Multiplicative step (factor 0.9 / 1.1) for ctrl+wheel — uniform feel across the full [0.25, 4] range.
- All renderers show a shimmer skeleton during initial load instead of "Loading…" text.
- Plan 05 REQUIRED_MARKERS still all present.
- Lint / typecheck / build / test all green.

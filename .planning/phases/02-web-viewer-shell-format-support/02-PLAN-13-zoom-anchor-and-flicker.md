---
id: 02-13
phase: 02
plan: 13
title: Zoom anchor + post-zoom flicker
type: fix
autonomous: true
depends_on: [02-12]
requirements: []
---

# Plan 02-13 — Zoom anchor + post-zoom flicker

## Objective

Plan 02-12 made the gesture smoother and added a CSS-transform zoom layer + cursor-anchor math, but the user still reports three regressions:

- **BUG A** — ctrl+wheel zoom does not actually anchor under the cursor; content drifts off-cursor as the gesture proceeds.
- **BUG B** — visible blank-flash flicker when react-pdf re-rasterizes at the committed scale (after the 250ms debounce).
- **BUG C** — `+` / `-` (and fit-page / fit-width) buttons still zoom toward (0, 0) instead of viewport center.

Keep the wins from 02-12: smooth interactive zoom and faster initial PDF load. Out of scope: toolbar tool wiring (Phase 3), perf gate (Phase 6), wider zoom range than [0.25, 4].

## Context

@.planning/phases/02-web-viewer-shell-format-support/02-12-SUMMARY.md
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/asset-canvas.tsx
@apps/web/src/components/viewer/pdf-renderer.tsx

## Root-cause hypotheses

1. **`useLayoutEffect` runs before reflow grows the scroll bounds.** With the dual-scale model, the wrapper applies `transform: scale(ratio)` + `width: ratio*100%`. `useLayoutEffect` fires after React commits but before the browser has reflowed `scrollWidth/scrollHeight` for the wrapper's new layout box — so `el.scrollLeft = N` writes get clamped to the OLD bounds. Switching the restore to `requestAnimationFrame` lands the write in the next paint frame, after reflow.
2. **Wheel handler attached to the wrong ref.** Possible after the Plan 02-11 outer/inner viewport split. (Verified: it is on `canvasScrollRef`, which IS the inner scroll layer. So this hypothesis is FALSE — but document the verification anyway.)
3. **Origin/width-compensation interaction.** `transform-origin: top left` means scaling grows down-right; without an anchor restore the page jumps to the upper-left corner. Buttons in 02-12 already pass `"viewport-center"` to `applyZoom`, so the math IS being called — meaning the visible failure is the same as BUG A: the scroll-restore write gets clamped before reflow.

→ Hypotheses 1 + 3 collapse into the same fix: move the scroll-restore into `requestAnimationFrame`. Hypothesis 2 is a verification step.

## Tasks

### Task 1 — FIX 1 + FIX 2: rAF scroll restore + verify ref wiring

**Type:** auto

Replace the existing `useLayoutEffect` scroll-restore in `walkthrough-viewer.tsx` with a `useEffect` that schedules the scroll write inside `requestAnimationFrame`. This lets the browser reflow the new wrapper layout before we attempt to write `scrollLeft/scrollTop`, so the write isn't clamped to old bounds.

Verify (no code change expected) that:

- the wheel listener is registered on `canvasScrollRef.current` (the inner `overflow-auto` layer, not the outer `overflow-hidden` viewport),
- `applyZoom` reads `getBoundingClientRect()` and writes `scrollLeft/scrollTop` on the same ref, and
- `usePanDrag` is bound to the same ref.

If any of those points at the outer viewport, repoint to `canvasScrollRef`.

Add dev-only debug logs (`process.env.NODE_ENV !== "production"`) inside `applyZoom` and the rAF restore, printing `{ oldScale, newScale, docX, docY, cx, cy, scrollLeft, scrollTop, scrollWidth, scrollHeight }`. They will be useful again in Phase 6 when the perf gate lands.

**Verification:**

- typecheck + lint + build green.
- All 24 Plan 05 REQUIRED_MARKERS still present in `apps/web/src/**/*.tsx`.
- Manual reasoning: walking the wheel-event code path, the scroll-restore write happens AFTER reflow → cursor anchor stays under cursor. Button zoom calls the same helper with `viewport-center` → viewport center stays under viewport center.

**Commit:** `fix(02-13): wire ctrl+wheel + button zoom to scroll-layer ref + rAF anchor restore`

### Task 2 — FIX 3: post-zoom flicker

**Type:** auto

When the 250ms debounce fires, `committedScale` jumps to match `scale`, the wrapper's transform-ratio resets to 1.0, and react-pdf starts re-rasterizing every visible page. The transform reset is synchronous; the bitmap arrival is async. The gap is the flicker.

Pick the cheapest of three options that gets the user past the regression:

- **Option A — full cross-fade:** stack two renderers, fade old → new on `onLoadSuccess`. Most invasive; touches `pdf-renderer.tsx`'s render contract.
- **Option B — defer commit until ready:** render the new scale offscreen, swap on load. Same surface as A.
- **Option C — lengthen debounce + crossfade-lite:** bump `RASTERIZE_DEBOUNCE_MS` from 250 → 600 so the rasterize doesn't fire until the user has clearly stopped interacting. Optionally add a 100ms opacity fade on the wrapper while the new render flushes.

**Decision rule:** Option C if A/B exceed ~60 minutes. The user's complaint is "I see the flicker AT the moment zoom stops" — pushing rasterization 600ms later means the flicker happens during a frame the user isn't actively staring at, which is much less jarring than a flicker that lands immediately on gesture-end.

Document the chosen option + trade-off in the SUMMARY.

**Verification:**

- typecheck + lint + build green.
- Same Plan 05 marker scan.
- Manual reasoning sanity: ctrl+wheel a few notches, release; with Option C, the rasterize fires 600ms later, so the visible interactive scale-up stays smooth and the eventual rasterize-flash happens off-attention. Document any residual flash in the SUMMARY.

**Commit:** `fix(02-13): suppress post-zoom flicker via [chosen option]`

### Task 3 — Wrap-up + summary

**Type:** auto

Run typecheck + lint + build + test. Confirm all 24 Plan 05 REQUIRED_MARKERS are still present.

Write `.planning/phases/02-web-viewer-shell-format-support/02-13-SUMMARY.md` per the SUMMARY template. Include:

- Which of FIX 1's three hypotheses turned out to be the real bug.
- The chosen flicker-suppression option (A / B / C) and the trade-off.
- The updated zoom-math reference for future plans.
- One-line user instruction for the next manual test.

**Commit:** `docs(02-13): plan summary`

## Success criteria

- `useEffect` + `requestAnimationFrame` replaces the `useLayoutEffect` scroll-restore.
- Ctrl+wheel anchor math demonstrably correct on reasoning walk-through.
- `+` / `-` / fit-page / fit-width buttons all funnel through the same `applyZoom` helper with `viewport-center` anchor.
- Post-zoom flicker is either eliminated (A/B) or pushed off-attention via debounce-lengthen + opacity-fade (C).
- typecheck + lint + build + test green.
- Plan 05 REQUIRED_MARKERS scan passes.

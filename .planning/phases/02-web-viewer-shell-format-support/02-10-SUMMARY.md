---
phase: 02
plan: 10
subsystem: web/viewer + web/layout
tags: [viewer-ux, scroll-containment, zoom, pan, layout]
dependency_graph:
  requires: [02-09]
  provides:
    - "Page-level scroll suppressed; tab strip + viewer top bar + floor rail stay fixed; only the canvas scroll region scrolls."
    - "Ctrl/Cmd + wheel zooms the canvas in 0.1 steps, clamped to [0.25, 4]."
    - "Mouse-down + drag inside the canvas pans the scroll position (Drawboard / Adobe-style grab); interactive children still receive their clicks."
  affects: [walkthrough-viewer, tab-shell, layout, home-tab-content]
tech_stack:
  added:
    - "apps/web/src/components/viewer/use-pan-drag.ts (custom hook, no deps)"
  patterns:
    - "Fixed-viewport flex column: body height: 100% + overflow: hidden, then h-screen + min-h-0 cascading down so flex children agree to shrink instead of pushing intrinsic content size up the chain. The min-h-0 line is load-bearing."
    - "passive: false wheel listeners attached inside useEffect — required to call preventDefault() (passive listeners can't, browser silently no-ops). useEffect-only registration keeps SSR-safe per AGENTS.md."
    - "Pan-drag hook with skip-on-interactive-target: closest('button, input, a, textarea, select, [data-no-pan]') early-returns on the gesture so React's click handlers fire normally."
key_files:
  created:
    - apps/web/src/components/viewer/use-pan-drag.ts
  modified:
    - apps/web/src/app/globals.css
    - apps/web/src/app/layout.tsx
    - apps/web/src/app/page.tsx
    - apps/web/src/components/tab-shell/tab-shell.tsx
    - apps/web/src/components/upload/home-tab-content.tsx
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
decisions:
  - "Bound the height chain at body level (overflow: hidden) rather than wrapping the viewer in a position: fixed shell — the flex chain already encodes the layout intent, the body change is one declaration, and Home keeps its own scroll surface by switching to h-full + overflow-y-auto."
  - "0.1 step for ctrl+wheel vs 0.25 for the +/- buttons — wheel is continuous so smaller steps feel right; buttons are discrete clicks so a coarser step is faster."
  - "Pan-drag gated on closest() of interactive tags (button/input/a/textarea/select/[data-no-pan]) instead of a manual whitelist — the closest-ancestor check matches DOM intent and is forward-compatible with anything we add inside the canvas later."
  - "usePanDrag takes an `enabled` flag so Phase 3 can pass `enabled={activeTool !== 'place-node'}` once the pin overlay ships — composability without modifying the hook."
metrics:
  duration: ~12 min
  completed: 2026-04-27
---

# Phase 02 Plan 10: Viewer Interactions Summary

Fifth fix-plan addendum to Phase 02. Three surgical UX fixes after the user dropped a PDF on the freshly-working data path (Plan 02-09) and reported:

> "when I scroll the whole page is scrolling as opposed to just the pdf or image. I need to be able to zoom, pan, and scroll on just the pdf or image and the side and top bar stay still."

The data path is fine — this plan is purely interaction layer.

## FIX 1 — bound viewport height so only the canvas scrolls

**Root cause:** The flex height chain wasn't bounded all the way down. With `body { min-height: ... }` open-ended and intermediate flex containers missing `min-h-0`, intrinsic child content pushed the page taller than the viewport, the document scrolled, and the canvas's `overflow-y-auto` was effectively dead because the scroll never reached it.

**Fix:** lock the chain at every level.

- `apps/web/src/app/globals.css:32-39` — added `html, body { height: 100%; }` and `body { overflow: hidden; }` after the `:root` block. The fixed-viewport baseline.
- `apps/web/src/app/layout.tsx:36` — `min-h-screen` → `h-full overflow-hidden` on the body element so Tailwind's class agrees with the new CSS rule and there is no ambiguity if globals.css ever changes.
- `apps/web/src/components/tab-shell/tab-shell.tsx:127` — root `flex min-h-screen flex-col` → `flex h-screen min-h-0 flex-col`. Hard 100vh height + min-h-0 so children can shrink. (`tab-shell.tsx:162` content slot already had `flex-1 min-h-0`.)
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:167` — root `flex h-full flex-1 flex-col` → `flex h-full min-h-0 flex-col`. (`flex-1` was wrong here because the parent already gives us flex space; `h-full` matches what the parent's `min-h-0` allows.)
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:200` — canvas div `relative flex-1 min-w-0 overflow-y-auto` → `relative flex-1 min-w-0 min-h-0 cursor-grab overflow-auto`. Note: `overflow-auto` (not `overflow-y-auto`) so the horizontal scrollbar appears when the canvas content is wider than the viewport (zoom > fit-width).
- `apps/web/src/app/page.tsx:11-12` (signed-out branch) — outer `min-h-screen` → `h-full overflow-y-auto`; inner grid `min-h-screen` → `min-h-full` so the marketing-hero card still vertically centers but Home keeps its own scroll surface under the fixed body.
- `apps/web/src/components/upload/home-tab-content.tsx:154` — outer `min-h-screen` → `h-full overflow-y-auto` so long walkthrough lists scroll within Home, not on the page.

**Final height chain:**

```
html (h-full)
  body (h-full overflow-hidden)
    tab-shell (h-screen min-h-0)
      tab-strip (shrink-0 implicit)
      content slot (flex-1 min-h-0)
        walkthrough-viewer (h-full min-h-0)
          viewer-top-bar (shrink-0 implicit)
          row (flex-1 min-h-0 overflow-hidden)
            floor-rail (w-[200px] shrink-0 overflow-y-auto)
            canvas (flex-1 min-w-0 min-h-0 overflow-auto)  ← scrolls
```

Empty-state branch verified at `walkthrough-viewer.tsx:217-264`: card still centers because the wrapper carries `flex h-full min-h-[60vh] items-center justify-center` — `h-full` resolves against the canvas div's bounded height, so the card centers visually instead of pushing through the chain.

**Commit:** 7d7cb70 `fix(02-10): bound viewport height so only the canvas scrolls`

## FIX 2 — ctrl+wheel zoom on the canvas

`apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Imports `useEffect` (line 3).
- New `canvasScrollRef = useRef<HTMLDivElement | null>(null)` at line 67-72 with a comment about the SSR + `passive: false` rationale.
- New `useEffect` at lines 134-153 that registers a `wheel` listener with `{ passive: false }`. Handler:
  - Returns early if `!(e.ctrlKey || e.metaKey)` — plain wheel falls through to native scroll.
  - Otherwise `e.preventDefault()`, then `setScale((s) => clamp(+(s + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2), 0.25, 4))` and `setZoomMode("custom")`.
  - Cleanup detaches the listener on unmount.
- Ref bound to the canvas div at line 199.

The `passive: false` flag is the load-bearing piece: passive listeners (the default in modern Chromium for wheel events) cannot call `preventDefault()` — the browser silently no-ops it and scrolls the page anyway, which is exactly the bug we just fixed in FIX 1.

**Commit:** 1e7e17e `feat(02-10): ctrl+wheel zoom on the canvas`

## FIX 3 — click-and-drag pan on the canvas

New file `apps/web/src/components/viewer/use-pan-drag.ts` exports `usePanDrag(ref, enabled = true)`:

- `mousedown` handler (line 36-58) — left-button only; `closest("button, input, a, textarea, select, [data-no-pan]")` early-returns so interactive children keep their clicks; stashes startX / startY / startScrollLeft / startScrollTop; switches `document.body.style.cursor` to `grabbing`; attaches `mousemove` + `mouseup` to `window`.
- `mousemove` handler (line 60-64) — sets `el.scrollLeft = startScrollLeft - (clientX - startX)` and `el.scrollTop = startScrollTop - (clientY - startY)`.
- `mouseup` handler (line 66-72) — restores cursor + detaches listeners.
- Cleanup unmounts cleanly even mid-drag (line 78-84).
- No `preventDefault()` on mousedown — React click handlers must still fire if the user clicks without dragging.

`apps/web/src/components/viewer/walkthrough-viewer.tsx`:

- Imports `usePanDrag` (line 11).
- Calls `usePanDrag(canvasScrollRef, true)` at line 159-162 (Phase 2 always enabled).
- Canvas div gets `cursor-grab` class at line 200 — body cursor flips to `grabbing` while a drag is in flight, then restores.

**Commit:** 0b6a517 `feat(02-10): click-and-drag pan on the canvas`

## Phase 3 awareness — pin-overlay composition

The canvas div (`walkthrough-viewer.tsx:198-209`) is the future host for the Phase 3 pin-overlay layer. Two notes for whoever picks up Phase 3:

1. **`usePanDrag(canvasScrollRef, enabled)`** already takes an `enabled` flag. Phase 3 should pass `enabled={activeTool !== "place-node"}` so a pin-placement click isn't swallowed by a pan gesture.
2. **`closest()` skip-on-interactive-target** in the hook keeps interactive React children clickable. The pin-overlay layer should mark its pin elements with `data-no-pan` (the hook already excludes that selector) so dragging a pin doesn't pan the canvas.

These two hooks (the `enabled` flag + the `data-no-pan` opt-out) are sufficient to compose with the pin layer without modifying `use-pan-drag.ts`.

## Verification

- `npm run -w @walkthrough/web typecheck` — green.
- `npm run -w @walkthrough/web lint` — 0 errors, 2 pre-existing `@next/next/no-img-element` warnings in `heic-renderer.tsx:85` and `image-renderer.tsx:21` (unchanged from Plan 02-04 — out of scope per executor scope rules).
- `npm run -w @walkthrough/web build` — successful production build, all 5 routes compiled.
- `npm run -w @walkthrough/shared test` — 46/46 tests pass across 7 files.
- Plan 02-05 REQUIRED_MARKERS — all 24 testid markers still present in `apps/web/src/**/*.tsx`.

## User instruction for the next manual test

Reload `/walkthroughs/<id>` — top bar + tab strip + floor rail should stay fixed; vertical scrolling and Ctrl+wheel zoom should both happen inside just the canvas; click-drag should pan when the content is bigger than the viewport.

## Self-Check: PASSED

Files exist:
- FOUND: apps/web/src/components/viewer/use-pan-drag.ts
- FOUND: .planning/phases/02-web-viewer-shell-format-support/02-PLAN-10-viewer-interactions.md
- FOUND: .planning/phases/02-web-viewer-shell-format-support/02-10-SUMMARY.md

Commits exist:
- FOUND: 081f008 docs(02-10): viewer interactions plan
- FOUND: 7d7cb70 fix(02-10): bound viewport height so only the canvas scrolls
- FOUND: 1e7e17e feat(02-10): ctrl+wheel zoom on the canvas
- FOUND: 0b6a517 feat(02-10): click-and-drag pan on the canvas

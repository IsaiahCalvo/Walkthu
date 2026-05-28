# EmbedPDF Zoom Stability Report - 2026-05-06

## Scope

Fixed only the EmbedPDF prototype zoom jitter. I did not change the scroll logic.

## Root Cause

During one trackpad zoom gesture, EmbedPDF briefly reported the wrong current page using the old zoom layout. The UI accepted that temporary page change, so the active page jumped from page 9 to page 11, then back to page 9 after the new zoom layout settled.

That active-page jump caused the visible flicker. Scroll itself was not the root cause.

## Fix

Changed `apps/web/src/components/dev/embedpdf-prototype.tsx` so zoom gestures hold the active page stable while the zoom commit settles.

- Added a short zoom stabilization window.
- Suppressed temporary page-change events during that window when they disagree with the current page.
- Kept the previous complete composite visible while the new zoom composite is settling.
- Tuned trackpad zoom chunking so commits stay responsive.
- Left normal scroll behavior alone.

## Evidence

Latest parsed failing log: `Logs/2026-05-06T14-56-37-130`

- Confirmed repeated zoom oscillation: page 9 -> page 11 -> page 9 during one gesture.
- No scroll failure markers were present: blank-page-visible 0, annotation-disappeared 0, render-abort 0.

Baseline artifact:

- `output/playwright/zoom-stability/baseline-2026-05-06T15-07-24-390Z.json`

Final artifact:

- `output/playwright/zoom-stability/final-fast-2026-05-06T15-17-16-235Z.json`

## Before / After

| Check | Before | After | Result |
| --- | ---: | ---: | --- |
| Page oscillations | 11 | 0 | PASS |
| Page changes during test | 20 | 14 | PASS |
| Suppressed bad zoom page changes | n/a | 6 | PASS |
| Blank page visible | 0 | 0 | PASS |
| Annotation disappeared | 0 | 0 | PASS |
| Render abort | 0 | 0 | PASS |
| Paint without annotations | 0 | 0 | PASS |
| Zoom commits | 6 | 6 | PASS |
| Worst zoom commit | 172ms | 198ms | PASS |
| Zoom-window FPS min | not separated | 56 | PASS |
| Worst frame during final run | 67ms | 50ms | PASS |
| Frame over 100ms | 0 | 0 | PASS |

## Scroll Continuity

Final zoom commit scroll positions moved forward continuously:

- scrollTop: 3979 -> 5216 -> 6762 -> 8730 -> 10417 -> 13439
- scrollLeft: 0 -> 39 -> 155 -> 302 -> 428 -> 654

No back-and-forth scroll jump showed up in the final zoom run.

## Verification

- `npm run typecheck -w @walkthrough/web` passed.
- `npx eslint src/components/dev/embedpdf-prototype.tsx` passed.
- Final zoom-only browser run passed the requested stability checks.

## Result

PASS. The page no longer oscillates during a single zoom gesture, and the existing scroll performance markers stayed clean.

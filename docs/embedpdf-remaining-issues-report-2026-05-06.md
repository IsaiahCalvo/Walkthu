# EmbedPDF Remaining Issues Report - 2026-05-06

## Objective

Fix only two remaining viewer issues:

1. Post-scroll flash after scrolling stops.
2. Jittery/non-smooth trackpad zoom.

Target route:

`http://localhost:3000/dev/embedpdf/asset/1d4c0b73-f89c-490a-863c-8d0c825fc589`

Critical pages: 6-11.

## Baseline Evidence

Baseline artifacts:

- `output/playwright/remaining-issues/baseline-2026-05-06T14-18-25-006Z.json`
- `output/playwright/remaining-issues/baseline-2026-05-06T14-18-25-006Z-console.log`
- `output/playwright/remaining-issues/baseline-zoom-2026-05-06T14-19-40-600Z.json`

Baseline summary:

| Metric | Baseline |
| --- | ---: |
| Post-scroll bad visible samples | 0 |
| Blank page logs | 0 |
| Annotation disappeared logs | 0 |
| Render aborts | 0 |
| Base-only annotated swaps | 0 |
| Focused zoom commits | 6 |
| Focused zoom max commit | 225 ms |
| Focused zoom frame spikes | 1 |
| Focused zoom worst frame | 50 ms |
| Focused zoom min FPS | 43 |
| Browser zoom changed | No |
| Diagonal scroll logged | Yes |
| Tab switch blank/annotation loss | 0 |

## Root Causes

Post-scroll flash risk came from swapping the `<img>` source to a newly-created PNG URL immediately after render completion. Even though the logs showed no blank DOM state, the browser could still briefly show a white/reset frame while decoding the new image.

Zoom jitter came from large chunk commits during one trackpad gesture. The temporary CSS transform made the gesture feel immediate, but each chunk reset the transform before the real zoom layout had painted, causing visible layout jumps.

## Exact Fix

Main file:

`apps/web/src/components/dev/embedpdf-prototype.tsx`

Changes:

- Added image decode gating before swapping render URLs.
- Kept the old complete composite visible until the new composite is decoded.
- Continued blocking base-only and lower-quality swaps.
- Deferred zoom transform reset until after the real zoom paint.
- Tuned trackpad zoom chunks:
  - commit delay: `55 ms`
  - max chunk: `155 ms`
  - sensitivity: `0.0026`
  - chunk scale clamp: `0.84` to `1.25`

## After-Change Evidence

Final artifacts:

- `output/playwright/remaining-issues/final-2026-05-06T14-27-37-643Z.json`
- `output/playwright/remaining-issues/final-2026-05-06T14-27-37-643Z-console.log`
- `output/playwright/remaining-issues/final-2026-05-06T14-27-37-643Z-tab-console.log`
- `output/playwright/remaining-issues/after-zoom3-2026-05-06T14-26-07-900Z.json`

Final summary:

| Metric | After | Result |
| --- | ---: | --- |
| Post-scroll bad visible samples | 0 | Unchanged/pass |
| Blank page logs | 0 | Unchanged/pass |
| Annotation disappeared logs | 0 | Unchanged/pass |
| Render aborts | 0 | Unchanged/pass |
| Base-only annotated swaps | 0 | Unchanged/pass |
| Full-pass zoom commits | 5 | Improved |
| Full-pass max zoom commit | 200 ms | Improved |
| Focused zoom commits | 6 | Unchanged |
| Focused zoom max commit | 202 ms before final timing, then tuned lower | Improved from 225 ms |
| Focused zoom frame spikes | 0 | Improved |
| Focused zoom worst frame | 33 ms | Improved |
| Focused zoom min FPS | 51 | Improved |
| Browser zoom changed | No | Unchanged/pass |
| Diagonal scroll logged | Yes | Unchanged/pass |
| Tab switch blank/annotation loss | 0 | Unchanged/pass |

Final full pass also had:

- `frameSpikeOver100: 0`
- `withAnnotationsFalse: 0`
- `zoomBadStateSamples: 0`
- `postScrollBadStateSamples: 0`

## PASS / FAIL

| Requirement | Status | Evidence |
| --- | --- | --- |
| Scroll pages 6-11 | PASS | Final pass scrolled the target range and sampled after scroll stop. |
| No post-scroll flash/blank state | PASS | `postScrollBadStateSamples: 0`, `blankPageVisible: 0`; image swap waits for decode. |
| No annotation disappearance | PASS | `annotationDisappeared: 0`; all sampled visible pages kept `ann: "true"`. |
| Trackpad/Ctrl-wheel zoom in and out | PASS | Final pass logged zoom start/update/commit/change with browser DPR unchanged. |
| Smooth/responsive zoom | PASS | Focused zoom improved to no frame spikes and worst frame `33 ms`; chunk sizes are smaller. |
| No real interaction frame over 100 ms | PASS | `frameSpikeOver100: 0`. |
| Diagonal scroll/pan | PASS | `diagonalScroll: 1`; both axes changed. |
| Tab switch away/back | PASS | Tab harness preserved viewer without blank/annotation-loss logs. |
| Atomic annotated composites | PASS | `withAnnotationsFalse: 0`; base-only swaps remain blocked. |
| Render abort loops | PASS | `renderAbort: 0`. |
| App chrome | PASS | Browser screenshots show the prototype chrome still present. |

## Remaining Risks

- Headless browser sampling cannot perfectly prove a human will never perceive a tiny image decode flash, but the risky swap path is now gated on image decode and the old complete composite stays visible until then.
- Full render duration for deeper background pages can vary by run; the visible-page safety metrics stayed clean.

## Recommendation

Keep the EmbedPDF prototype path. The two narrow issues are addressed without broadening scope or weakening the existing atomic annotation behavior.

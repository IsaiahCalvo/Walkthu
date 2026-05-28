# EmbedPDF Native Zoom Investigation - 2026-05-06

## Scope

Goal was to test EmbedPDF native zoom gestures and use them only if they were better than the custom prototype zoom. Scroll behavior was not redesigned.

## Native Zoom Result

I inspected `@embedpdf/plugin-zoom/react` and tested `ZoomGestureWrapper`.

Native zoom was worse in this prototype:

| Metric | Custom baseline | Native attempt |
| --- | ---: | ---: |
| Blank page visible | 0 | 0 |
| Annotation disappeared | 0 | 0 |
| Render abort | 0 | 0 |
| Frame spikes over 100ms | 0 | 3 |
| Worst frame | 83ms | 317ms |
| Worst zoom commit | 200ms | 1035ms |

Native artifact:

- `output/playwright/embedpdf-native-zoom/after-native-2026-05-06T15-54-23-216Z.json`

Because native was worse, I reverted that attempt and kept the custom zoom path.

## Final Fix

Kept the custom cursor-centered zoom, but tightened the render work around zoom:

- Added zoom source logging: `source: "custom-prototype"`.
- Logged scroll before and after each zoom commit.
- Applied the same zoom stabilization to toolbar zoom buttons.
- Delayed preview and full renders during the zoom hold.
- At high zoom, limited full-quality rendering to the active page first instead of full-rendering neighboring pages during the gesture.
- Kept stale complete composites visible until the next complete composite paints.

## Final Metrics

Final artifact:

- `output/playwright/embedpdf-native-zoom/final-2026-05-06T16-01-24-987Z.json`

| Check | Final | Result |
| --- | ---: | --- |
| Blank page visible | 0 | PASS |
| Annotation disappeared | 0 | PASS |
| Render abort | 0 | PASS |
| Frame spikes over 100ms | 0 | PASS |
| Worst frame | 67ms | PASS |
| Worst zoom commit | 200ms | PASS |
| Trackpad zoom-in oscillation | 0 | PASS |
| Trackpad zoom-out oscillation | 0 | PASS |
| Button zoom oscillation | 0 | PASS |
| Browser zoom triggered | 0 | PASS |
| Complete composite ready | 49 | PASS |
| Complete composite painted | 47 | PASS |
| Stale complete retained | 1158 | PASS |

Scroll phases stayed clean:

| Phase | Blank | Annotation disappeared | Render abort | >100ms frame spike |
| --- | ---: | ---: | ---: | ---: |
| Fast vertical scroll | 0 | 0 | 0 | 0 |
| Diagonal scroll | 0 | 0 | 0 | 0 |

## Pages 6-11 / Annotation Check

Artifact:

- `output/playwright/embedpdf-native-zoom/pages-6-11-2026-05-06T16-02-19-253Z.json`

Result:

- Pages 6-11 geometry logged.
- No blank page visible.
- No annotation disappeared.
- No render abort.
- Full renders for annotated pages used `withAnnotations: true`.

Drawing artifact:

- `output/playwright/embedpdf-native-zoom/draw-verify-2026-05-06T16-03-17-367Z.json`

Result:

- Page 11 pen coordinate check logged at `xPct: 35`, `yPct: 35`.
- Stroke start logged.
- Stroke commit logged.
- No blank page visible.
- No annotation disappeared.
- No render abort.

## Verification Commands

- `npm run typecheck -w @walkthrough/web`
- `npx eslint src/components/dev/embedpdf-prototype.tsx`

Both passed after the final changes.

## Result

PASS. Native zoom was tested and rejected because it was worse. The custom zoom path now keeps zoom stable, avoids >100ms frame spikes in the regression run, preserves scroll behavior, and logs enough detail to catch future zoom regressions.

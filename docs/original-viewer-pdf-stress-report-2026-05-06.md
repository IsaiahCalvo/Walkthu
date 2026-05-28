# Original Viewer PDF Stress Report - 2026-05-06

## Scope

Route tested: `http://localhost:3000/walkthroughs/91c5f26b-e2a2-4aae-9ba7-52313e8ae90f`

Replay output: `output/viewer-stress-replay/2026-05-06T21-51-56-267Z/metrics.json`

Screenshots: `output/viewer-stress-replay/2026-05-06T21-51-56-267Z/*.png`

## Baseline From Saved Logs

Latest saved bad run: `Logs/2026-05-06T19-54-56-302`

- Maximum update depth errors: 915
- Details requests: 3
- Floor asset requests: 7
- PDF render starts: 118
- PDF render successes: 45
- Worst recorded render: 47072.1 ms

## Final Replay Summary

Replay sections:

- `20-cached-home-walkthrough-switches`
- `20-cached-walkthrough-tab-switches`
- `10s-fast-repeated-scroll`
- `10s-diagonal-panning`
- `10s-trackpad-style-zoom`
- `10s-zoomed-diagonal-panning`
- `10s-mouse-wheel-zoom`
- `refresh-open-after-reload`

Final hard-fail checks:

- Console errors: 0 in every section
- Maximum update depth errors: 0 in every section
- Failed requests: 0 in every section
- Cached Home/Walkthrough switches: 0 RSC requests, 0 details requests, 0 floor asset requests
- Cached Walkthrough/Walkthrough switches: 0 RSC requests, 0 details requests, 0 floor asset requests
- Page counter oscillation: 0 in every section
- Tab state preserved: true
- Zoom changed: true
- Toolbar/top bar/zoom controls/recording toggle/Share/floor rail mounted: true
- Node pins sampled during replay: 4 throughout
- Temporary canvas annotation sampled during replay: 1 throughout
- Temporary annotation seed was removed after replay

Zoom evidence:

- Before zoom: `100%`, page `15/15`
- Trackpad-style zoom reached `1400%`
- Mouse-wheel zoom returned to `25%`
- Scroll jump during zoom sections: 0 left, 0 top
- Zoomed pan transform changed from `translate(-8020px, -171388px) scale(14)` to `translate(-8540px, -171808px) scale(14)`

Render timing after fixes:

- Fast scroll render max: no new PDF renders during measured scroll
- Trackpad zoom render max: 232.8 ms
- Mouse zoom render max: 520.7 ms
- Reload render max: 3020.5 ms
- Worst measured frame in stress sections: 250.1 ms or lower except cached tab sections at 183.3 ms and mouse zoom at 233.3 ms

## Code Changes Covered

- `apps/web/src/components/tab-shell/tab-shell.tsx`: cached viewer tabs stay mounted while hidden.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx`: viewer state persists across tab switches; zoom settle keeps the existing bitmap longer.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx`: background PDF rasterization is capped at 4x while user-visible zoom still reaches 1400%.
- `apps/web/src/components/viewer/pdf-renderer.tsx`: inactive viewers stay cached; short PDFs render their pages up front while active to avoid fast-scroll shimmer/blanking.
- `apps/web/src/components/viewer/asset-canvas.tsx`: passes active viewer state into the renderer.
- `apps/web/scripts/viewer-stress-replay.mjs`: repeatable stress replay with auth, screenshots, console/network/render counters, zoom proof, tab-switch proof, reload proof, and mounted-tool checks.

## Remaining Proof Caveat

This route has 4 Walkthrough node pins. The database had no existing canvas annotations, so the replay temporarily seeded one highlighter annotation on page 15 and removed it after the run. The final replay showed 1 canvas annotation and 4 pins throughout every measured section.

The PDF itself did not expose imported PDF annotation layers, so the imported-PDF-annotation path is not applicable for this route. The Walkthrough annotation path was covered.

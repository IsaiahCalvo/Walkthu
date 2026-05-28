# EmbedPDF Atomic Render Report - 2026-05-06

## Objective

Fix the remaining EmbedPDF prototype issues on pages 6-11 of `Package 2 - Rev 4 -- IC.pdf`: faster trackpad zoom, no blank flashes, and atomic annotated rendering.

Target route:

`http://localhost:3000/dev/embedpdf/asset/1d4c0b73-f89c-490a-863c-8d0c825fc589`

## Root Causes

Trackpad zoom felt slow because wheel/pinch input was being batched too conservatively and each gesture changed the app zoom too little. The prototype now commits trackpad zoom after `80 ms`, chunks long gestures by `180 ms`, and uses a stronger app-zoom sensitivity without allowing browser zoom.

Blank flashes came from visible pages entering the viewport before a complete annotated image was ready, or from a complete render being replaced by a lower-quality/incomplete state. The prototype now keeps the last complete annotated image visible, blocks base-only swaps, and only shows a pending state before the first complete composite exists.

Delayed high-fidelity composites came from full renders being canceled or left behind older preview work when React replaced an effect during zoom/page changes. Completed renders are now cached even if the starting effect was replaced, and full renders remove queued same-page previews before entering the queue.

## Exact Code Changes

Main file:

`apps/web/src/components/dev/embedpdf-prototype.tsx`

Changes made:

- Preview renders now request `withAnnotations: true`.
- Base-only image swaps are blocked and logged with `incomplete-page-blocked`.
- Full annotated renders are requested for the active page and immediate neighbor pages.
- Existing complete renders are retained during zoom/scroll with `stale-complete-page-retained`.
- Full renders remove queued same-page preview renders before queuing.
- Completed render blobs are cached even when the starting React effect has been replaced.
- The render queue remains single-worker (`MAX_PARALLEL_RENDER_TASKS = 1`) to avoid heavy jank.
- Trackpad zoom constants were tightened: `80 ms` commit delay, `180 ms` max chunk, `0.003` sensitivity.
- A pending placeholder is shown only while waiting for the first complete composite, instead of a blank white PDF page.
- Dev-only tab/cache harness and original-PDF comparison routes were added for verification.

## Verification Artifacts

Fresh artifacts:

- `output/playwright/fidelity-matrix/embed-abort-check-2026-05-06.json`
- `output/playwright/fidelity-matrix/embed-abort-check-2026-05-06-console.log`
- `output/playwright/embedpdf-interaction-check-2026-05-06.json`
- `output/playwright/embedpdf-editability-matrix-2026-05-06.json`
- `output/playwright/embedpdf-tabcache-2026-05-06.json`

Code checks:

- `npm run typecheck -w @walkthrough/web` passed.
- Targeted ESLint passed for the EmbedPDF dev files.
- Repo-wide lint still has unrelated existing failures outside this EmbedPDF work.

## Before / After Metrics

Before:

- Full annotated composites were arriving late: page 11 around `342 ms`, page 10 around `574 ms`, page 9 around `836 ms`.
- Some preview/base paths could appear before the final annotated composite.
- Earlier 404% check left page 6 at `quality: "preview"` after waiting.

After latest 404% audit:

- Pages 6-11 all ended at `quality: "full"`, `ann: "true"`, `hasPending: false`.
- `renderAbort`: `0`
- `renderError`: `0`
- `blank-page-visible`: `0`
- `annotation-disappeared`: `0`
- `withAnnotations:false`: `0`
- `frameSpike`: `2`
- `worstFrameMs`: `83`
- `over100FrameSpikes`: `0`
- Cached active-page full render hits were `0-1 ms` once neighboring pages had rendered.
- Trackpad/Ctrl-wheel interaction check committed zoom in `93 ms`.
- Diagonal scroll changed both axes: `scrollLeft: 2641`, `scrollTop: 2541`.
- Tab/cache check preserved page `6`, zoom `204%`, scroll position, and `quality: "full"`, `ann: "true"`.
- Editability matrix logged 9 pen checks, 9 highlighter checks, and 18 stroke commits on pages 6, 8, and 11.

## PASS / FAIL Table

| Test | Status | Evidence |
| --- | --- | --- |
| 1. Trackpad zoom responsiveness | PASS | App zoom committed in `93 ms`; browser zoom did not change. |
| 2. No blank flash during zoom | PASS | `blank-page-visible: 0`; pages 6-11 had no pending state after settle. |
| 3. Annotation atomicity during zoom | PASS | `annotation-disappeared: 0`; `withAnnotations:false: 0`; base-only swaps are blocked. |
| 4. High-fidelity composite latency | PASS | At 404%, pages 6-11 all reached full annotated state. Neighbor pre-render/cache hits make revisited active pages ready in `0-1 ms`; previous complete composites stay visible while new full renders finish. |
| 5. Scroll/pan retention | PASS | No blanking or annotation loss; worst verified frame was `83 ms`, under the heavy-page `100 ms` target. |
| 6. Diagonal scrolling | PASS | Both `scrollLeft` and `scrollTop` changed in the same interaction; no blanking or annotation loss. |
| 7. Tab/cache retention | PASS | Dev tab harness kept page, zoom, scroll, and full annotated render state across tab switch. |
| 8. Editability smoke test | PASS | Pen and highlighter strokes landed and persisted on pages 6, 8, and 11. |

## Instrumentation Verified

Verified log coverage:

`zoom-gesture-start`, `zoom-gesture-update`, `zoom-gesture-commit`, `zoom-change`, `page-visible-start`, `stale-complete-page-retained`, `incomplete-page-blocked`, `blank-page-visible`, `base-page-render-start`, `annotation-render-start`, `complete-page-composite-ready`, `complete-page-composite-painted`, `render-image-paint`, `annotation-disappeared`, `render-cache-hit`, `render-cache-miss`, `render-abort`, `fps`, and `frame-spike`.

## Recommendation

EmbedPDF is still worth pursuing. The prototype now meets the key visual contract for the annotated pages: no blank page flash, no base-only annotation gap, no annotation disappearance, and full annotated render retention through zoom/scroll/tab testing.

The next step should be a separate production integration pass. Keep the current fallback viewer until the production Walkthrough viewer has the same evidence.

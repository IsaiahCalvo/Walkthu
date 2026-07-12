# Viewer Performance Stress Harness

Date: 2026-05-30
Issue: KAL-133
Scope: repeatable local harness plan for large walkthrough viewer performance. No production viewer, PDF renderer, pin layer, stroke layer, schema/RLS, or server action changes.

## Command Tiers

### Tier 0: no-credential smoke baseline

Run this before any credentialed stress replay:

```sh
npm run test:web:smoke
```

This uses the KAL-135 Vitest smoke fixture and does not require Supabase, browser automation, or storage credentials. It verifies that a walkthrough-like viewer renders, core chrome mounts, a PNG floor renders, a pin opens, and pin notes update events fire.

### Tier 1: focused PDF lifecycle helper checks

Run this when changing PDF render helpers, object URL lifecycle code, or queue cancellation behavior:

```sh
npm run test:web -- src/components/viewer/use-pdf-high-fidelity-tiles.test.ts src/components/viewer/pdf-high-fidelity-tiles-lifecycle.test.ts src/components/viewer/pdf-render-math.test.ts src/components/viewer/pdf-render-queue.test.ts
```

Covered checks:

- `replacePdfHighFidelityTiles` revokes removed or replaced tile object URLs while retaining reused URLs.
- `revokePdfHighFidelityTileUrls` revokes every tile object URL on teardown.
- `clearPdfHighFidelityTileWork` cancels queued renders, cancels active render tasks, tolerates already-canceled tasks, and clears both work sets.
- `isPdfRenderCancellation` recognizes PDF.js `RenderingCancelledException`.
- `createPdfRenderQueue` skips renders canceled before start and continues after rejected renders.

Known gap: `use-pdf-sharp-page-bitmap.ts` has object URL cleanup and render task cancellation paths, but there is no focused helper test listed above for the full-page sharp bitmap hook. Add that under the Viewer PDF helpers lane before making full-page bitmap lifecycle changes.

### Tier 2: authenticated browser stress replay

The existing replay script is:

```sh
node apps/web/scripts/viewer-stress-replay.mjs
```

It is intentionally not a package script yet because it is not a no-secret
harness. It logs in through Supabase magic-link generation and requires
service-role-capable local env. The script now performs a redacted preflight
before launching the browser; missing env, invalid URLs, missing fixture ids, and
missing Playwright produce setup-only errors that do not echo secret values.

Playwright decision for KAL-176: keep it as a manual Tier 2 prerequisite for now
rather than adding a direct dependency. The authenticated replay is blocked from
becoming a normal repo command until large no-secret fixtures and dependency
ownership are settled. To run it locally today:

```sh
npm install --no-save playwright
```

Run it only after starting the web app in another shell:

```sh
npm run dev:web
```

Then run the replay with explicit fixture ids:

```sh
STRESS_BASE_URL=http://localhost:3000 \
STRESS_PRIMARY_WALKTHROUGH_ID=<large-primary-walkthrough-id> \
STRESS_SECONDARY_WALKTHROUGH_ID=<secondary-walkthrough-id> \
STRESS_OUTPUT_DIR=output/viewer-stress-replay/$(date +%Y%m%d-%H%M%S) \
node apps/web/scripts/viewer-stress-replay.mjs
```

Required env, loaded from `.env.local` and `apps/web/.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `WALKTHROUGH_DEVELOPER_EMAILS`, with the first email allowed to open the fixture walkthroughs

Current dependency note: the root and web package manifests still do not declare
Playwright as a direct dependency. Do not make this a required npm script until
the dependency lane decides whether to add Playwright or replace the replay with
another browser runner.

## Fixture Requirements

Use stable, non-production fixture data. Record the fixture ids, seed date, and rough scale in the replay notes.

Minimum authenticated fixture:

- Primary walkthrough: PDF floor asset with at least 15 pages or a similarly large floor set.
- Secondary walkthrough: a different walkthrough available to the same developer account, used for cached tab switching.
- Pins: at least 25 nodes across multiple pages or floors.
- Annotations: at least one canvas annotation and, when available, an imported PDF annotation layer.
- Media/audio: at least a few media assets and one completed recording or transcript when validating global workspace chrome.

Large fixture target:

- PDF floor asset with 50+ pages or high-resolution pages that force tiling.
- 100+ nodes spread across early, middle, and late pages.
- 200+ stroke annotations or imported annotations across several pages.
- 25+ media items and several audio recordings/transcripts.
- One secondary large walkthrough to exercise hidden mounted viewer tabs.

Do not use a fixture that only proves the empty or small-image path for Tier 2. If only small fixtures are available, run Tier 0 and document Tier 2 as blocked by fixture availability.

## Replay Scenarios

The existing `viewer-stress-replay.mjs` script covers:

- Warm primary viewer open after seeding Home, primary, and secondary tabs.
- 20 cached Home-to-walkthrough tab switches.
- 20 cached walkthrough-to-walkthrough tab switches.
- 10 seconds of fast repeated scroll.
- 10 seconds of diagonal panning.
- Reset to default viewer session before zoom.
- 10 seconds of trackpad-style zoom centered on visible PDF ink.
- 5 second high-zoom settle, including an ink-proof screenshot.
- 10 seconds of zoomed diagonal panning.
- 10 seconds of mouse-wheel zoom.
- Refresh/reload while the walkthrough tab is open.

Outputs:

- `metrics.json` with per-section counters, render timings, frame samples, viewer perf telemetry, and state snapshots.
- Browser performance metrics captured from `window.__walkthroughPerfMetrics`,
  including `pdf.open` and cached `tab.switch` timings.
- PNG screenshots for warm state, post-switches, scroll/pan/zoom phases, high-zoom ink proof, and reload.

## Metrics To Collect

Record these from `metrics.json` for every run:

- Stability: `consoleErrors`, `consoleWarnings`, `maxDepthErrors`, `effectDependencyWarnings`, `failedRequests`.
- Network churn: `rscRequests`, `detailsRequests`, `floorAssetRequests`, `serverActions`.
- Input and render activity: `wheelDispatches`, `wheelDispatchFailures`, `zoomWheelEvents`, `zoomApplyEvents`, `renderStarts`, `renderSuccesses`, `highFidelityTiles`.
- Sharp bitmap lifecycle: `sharpRenderStarts`, `sharpRenderSkips`, `sharpRenderCompletes`, `sharpSwapStarts`, `sharpSwapCompletes`, `sharpOldContentStayedVisible`.
- Timing: `renderMs.p50`, `renderMs.p90`, `renderMs.p95`, `renderMs.max`, average `fps`, `worstFrameMs`, `frameSpikesOver100ms`, `frameSpikesOver250ms`.
- Viewer state: `pageCounterOscillations`, `scrollJumps`, `zoomTextValues`, `transformValues`, `blankCanvasSamples`, `chromeFailures`.
- Content visibility: `pinCount`, `canvasAnnotationCount`, imported annotation layer/selectable counts, visible canvas/tile/sharp bitmap samples.
- Viewer telemetry: `viewerPerfSummary.tilePlans`, `tileCompletes`, `tileCacheHits`, `tilePendingSkips`, `tileRenderMs`, `zoom.blockedEvents`, `zoom.worstFrameMs`.
- Browser timings: `browserMetrics.pdfOpen.summary.byName["pdf.open"]` and
  `browserMetrics.cachedBeforeRefresh.summary.byName["tab.switch"]`.
- Screenshot proof: warm state, post-tab-switch state, high-zoom ink proof, and reload state.

## Thresholds

Hard fail gates:

- `consoleErrors`, `maxDepthErrors`, `effectDependencyWarnings`, and `failedRequests` must be 0 in every measured section.
- Cached Home/walkthrough and walkthrough/walkthrough switches must not trigger `detailsRequests` or `floorAssetRequests` after warm-up.
- Passive replay sections must not trigger `serverActions`.
- `wheelDispatchFailures` must be 0 when an active viewer box is found.
- `pageCounterOscillations` must be 0.
- `chromeFailures` must be empty for top bar, tabs, toolbar, zoom controls, recording toggle, Share, and floor rail in active-viewer sections.
- The final high-zoom settle and reload screenshots must show visible PDF ink, not a blank or shimmer-only viewport.
- `pdf.open` must be recorded and stay under `STRESS_MAX_PDF_OPEN_MS`
  (default 15000 ms).
- Cached `tab.switch` must record at least 20 samples and keep p95 under
  `STRESS_MAX_CACHED_TAB_SWITCH_MS` (default 750 ms).

Performance watch gates:

- Establish two clean runs for each fixture before treating timing gates as strict.
- For the existing 15-page PDF baseline, keep interactive-section `worstFrameMs` at or below 250 ms and `frameSpikesOver250ms` at 0.
- Treat `renderMs.p95` or `viewerPerfSummary.tileRenderMs.p95` regressions over 25% from that fixture's two-run baseline as a failure to triage.
- Treat any increase from 0 to nonzero cached-switch `rscRequests`, `detailsRequests`, or `floorAssetRequests` as a failure.
- Treat repeated `blankCanvasSamples.blank > 0` after high-zoom settle as a failure unless the screenshot proves visible old content stayed mounted.

Reference historical report: `docs/original-viewer-pdf-stress-report-2026-05-06.md`.

## Follow-Up Ownership Lanes

- Harness/docs owner: keep this plan current, archive fixture ids and run outputs, and avoid production viewer edits.
- Dependency/tooling owner: decide whether Playwright becomes a declared dev dependency and whether `viewer-stress-replay.mjs` gets an npm script.
- Fixture/data owner: create or maintain non-production large walkthrough fixtures and a developer account allowed by `WALKTHROUGH_DEVELOPER_EMAILS`.
- Viewer PDF helpers owner: add the missing focused test for full-page sharp bitmap object URL cleanup and render cancellation.
- Viewer shell owner: handle tab persistence, chrome visibility, and cached-switch regressions if metrics fail.
- Viewer canvas/PDF owner: handle blanking, shimmer, render timing, tile lifecycle, and PDF memory regressions if metrics fail.
- Pin/stroke owner: handle pin count, annotation count, imported annotation, and stroke-specific regressions if metrics fail.

## Current Blockers For A Required Stress Command

- The authenticated replay requires Supabase service-role env and seeded walkthrough ids.
- Playwright is used by the existing script but is not declared as a direct repo dependency; install it manually with `npm install --no-save playwright` for Tier 2 replay.
- Large fixture data is not represented by a no-secret local fixture generator.
- Full-page sharp bitmap cleanup/cancellation is not yet covered by a focused helper test.

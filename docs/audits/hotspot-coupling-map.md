# Hotspot Coupling Map

Date: 2026-05-30
Issue: KAL-137
Scope: docs-only map of the current `docs/parallel-work-readiness.md` hotspot
list. Runtime code was inspected read-only.

## How To Use This Map

Use this as the assignment preflight before splitting Linear issues across
agents. The goal is not to remove every hotspot. Split only when two active
issues would otherwise need the same file at the same time, or when a small
compatibility-preserving extraction creates a stable ownership lane.

For new Linear work, copy `docs/linear-agent-ready-issue-template.md` into the
issue description so each agent has explicit ownership and verification rules.

Assignment labels below mean:

- Safe to parallelize: assign different helpers/modules to different agents.
- Serialize: one owner edits the hotspot at a time.
- Split first: do a small extraction before assigning parallel feature work.
- Avoid for now: do not spend split effort unless an issue already needs it.

## Summary

| Hotspot | Current assignment strategy | Next split only if it unlocks work |
| --- | --- | --- |
| `apps/web/src/app/actions/*.ts` | Safe to parallelize across action domains; serialize within one domain module. | Split a large domain module into workflow helpers only when two issues target that same module. |
| `apps/web/src/app/actions.ts` | Avoid for now. Compatibility facade only. | None. Keep it as exports only. |
| `apps/web/src/lib/walkthrough-read-model/details*.ts` | Serialize `details.ts` orchestration and payload-shape work; parallelize stable helpers/tests. | Extract typed detail slice loaders from `details.ts` if multiple read-model performance issues land together. |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx` | Split first for new page/navigation/search work; serialize transform/session shell work. | Extract a viewer page-navigation hook for rail/search/page-jump state and DOM queries. |
| `apps/web/src/components/viewer/pdf-renderer.tsx` | Serialize renderer lifecycle work; parallelize pure PDF helpers. | Extract visible-page/preload/settle registration into a hook if document lifecycle and raster scheduling need parallel owners. |
| `apps/web/src/components/viewer/pdf-base-scale-page.tsx` | Serialize page lifecycle work; parallelize overlay, bitmap, imported-annotation, and tile helpers. | Avoid new split unless two issues need the retained React-PDF page lifecycle. |
| `apps/web/src/components/viewer/use-pdf-high-fidelity-tiles.ts` | Serialize hook lifecycle work; parallelize tile planning/lifecycle helpers. | Avoid for now unless adding a second tile scheduling strategy. |
| `apps/web/src/components/viewer/pin-layer/pin-state.ts` | Split first before parallel reducer work. | Move selection/panel reducer branches behind helper modules, matching the existing node/media split. |
| `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx` | Split first for parallel placement and marquee/selection work. | Extract placement and marquee hooks while keeping current props and dispatch actions. |
| `apps/web/src/components/viewer/pin-layer/popup.tsx` | Serialize popup shell work; parallelize tab panels and upload/notes/audio hooks. | Extract tab/stage cleanup state only if multiple popup-shell issues collide. |
| `apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx` | Serialize sidebar shell work; parallelize `pin-sidebar-panel.tsx` presentation work. | Extract sidebar drafts/autosave and sidebar media upload hooks if those issue lanes collide. |
| `apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx` | Split first for parallel overlay pointer work and annotation state work. | Move `PageStrokeOverlay` and page portal targeting into focused files. |
| `apps/web/src/components/tab-shell/tab-shell.tsx` | Serialize direct shell composition edits; parallelize hydration, activation, and viewer-cache work in their extracted hooks. | Avoid new splits unless two active issues both need the shell composition file. |

## Detailed Map

### `apps/web/src/app/actions/*.ts`

- Concerns still present: server write paths are split by domain, but each
  domain module still owns validation, auth/ownership checks, Supabase writes,
  storage side effects, return shapes, and `revalidatePath` policy for that
  workflow.
- Shared assumptions: all modules share `createClient()`, auth identity,
  database table contracts, storage bucket paths, and client-visible action
  result types. There is no React state, but action return shapes are imported
  directly by client components and hooks.
- Issue types likely to collide: two issues in the same domain module, storage
  path changes that span upload/media/node cleanup, schema/RLS changes paired
  with UI work, and revalidation policy changes for viewer actions.
- Already-safe helper boundaries: domain modules under
  `apps/web/src/app/actions/`; the root `actions.ts` barrel; existing helper
  functions inside larger modules such as upload quota, organization lookup,
  and storage verification.
- Recommended assignment strategy: Safe to parallelize across different action
  domain modules. Serialize issues that touch the same `*-actions.ts` file.
- Next split: if two active issues both target one large action module, extract
  pure helpers or workflow-specific files behind the same exported action names.
  Do not combine that with schema/RLS changes.

### `apps/web/src/app/actions.ts`

- Concerns still present: compatibility export surface for older imports.
- Shared assumptions: new code should import from specific domain modules, but
  removing or renaming exports here can break existing compatibility imports.
- Issue types likely to collide: adding logic here, changing export order during
  broad action refactors, or deleting exports before call sites migrate.
- Already-safe helper boundaries: all real logic lives under
  `apps/web/src/app/actions/`.
- Recommended assignment strategy: Avoid for now. Treat this file as exports
  only and keep edits serialized.
- Next split: none. The desired state is a stable barrel with no logic.

### `apps/web/src/lib/walkthrough-read-model/details*.ts`

- Concerns still present: `details.ts` still orchestrates the owner-detail
  payload: base walkthrough lookup, parallel child reads, floor asset signing,
  node/template/media/note mapping, audio range loading, transcript text/cue
  loading, action items, and annotation grouping.
- Shared assumptions: `WalkthroughDetails` shape, `recordingStartedAtById`,
  signed URL policy, Supabase query error reporting, transcript storage
  downloads, and `annotationsByPage` all converge in the final return object.
- Issue types likely to collide: payload-shape changes, performance/lazy-load
  work, signed URL batching, transcript/audio changes, annotation windowing,
  template/node-type filtering, and route loader changes.
- Already-safe helper boundaries: `details-audio.ts`,
  `details-transcripts.ts`, `details-annotations.ts`, `details-errors.ts`,
  `details-mappers.ts`, and focused mapper tests.
- Recommended assignment strategy: Serialize `details.ts` orchestration and any
  change to the final payload shape. Parallelize helper-only work when the
  helper interface stays stable.
- Next split: extract typed slice loaders for floors/assets, nodes/templates,
  media/notes, and transcripts/annotations from `details.ts` while keeping
  `getWalkthroughDetails()` as the compatibility surface. Do this only when
  multiple read-model performance issues need active work at the same time.

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- Concerns still present: top-level viewer state, title save status, active
  tool, node dock selection, audio session, transform/session persistence,
  page counts, rail search state, active page, PDF renderer registry, chrome,
  portal root ids, and canvas-layer prop composition still meet here.
- Shared state/refs/effects/callbacks/DOM assumptions: `viewportRef`,
  `zoomLayerRef`, `transformRef`, `layerNaturalRef`, `viewportSizeRef`,
  `pinLayerDispatchRef`, `playbackSeekRef`, pan/zoom rAF timers, session write
  timers, `document.querySelector` for `[data-page-key]` and
  `[data-testid="asset-canvas"]`, and the global
  `walkthrough:viewer-interaction` event.
- Issue types likely to collide: pan/zoom behavior, page jumps, search-result
  jumps, active page tracking, viewer session persistence, PDF renderer
  readiness, floor rail integration, top-bar/title behavior, node dock
  selection, and right-rail/sidebar layout.
- Already-safe helper boundaries: `use-viewer-tool-state.ts`,
  `use-node-dock-selection.ts`, `use-pdf-renderer-registry.ts`,
  `use-viewer-audio-session.ts`, `use-active-page-observer.ts`,
  `use-viewer-initial-centering.ts`, `use-viewer-wheel-navigation.ts`,
  `use-viewer-drag-pan.ts`, `use-viewer-zoom-controls.ts`,
  `viewer-session.ts`, `viewer-transform.ts`, `viewer-dom-navigation.ts`,
  `viewer-sheet-navigation.ts`, `walkthrough-viewer-canvas-layer.tsx`, and
  `walkthrough-viewer-empty-state.tsx`.
- Recommended assignment strategy: Split first for new page navigation,
  search, or rail issues. Serialize transform/session/viewport shell work.
  Parallelize leaf hook or chrome component work when props do not change.
- Next split: extract `useViewerPageNavigation` for `pdfPageCounts`,
  `searchResults`, `activeSearchResultId`, `sheetEntries`, `handleJump`,
  `handleJumpToSearchResult`, and `handlePageNumberChange`. That would let
  rail/search/page-jump issues avoid editing the viewer shell.

### `apps/web/src/components/viewer/pdf-renderer.tsx`

- Concerns still present: React-PDF `Document` lifecycle, page count, load
  errors, page base scale state, rendered-page window state, visible-page
  tracking, preloading, and parent renderer registration are still one module.
- Shared state/refs/effects/callbacks/DOM assumptions: `pagesRef`,
  `visibleIndicesRef`, `latestTargetRasterScaleRef`, `viewportRef`,
  `onReady`, `onPagesLoadedRef`, `IntersectionObserver`, scroll listener,
  `window` listener for `walkthrough:viewer-interaction`, and document queries
  for `[data-page-key^="${floorId}:"]` and `[data-page-key="${floorId}:idx"]`.
- Issue types likely to collide: PDF load/error handling, worker setup,
  visible-page preloading, zoom-settle raster scheduling, renderer handle
  registration, page list composition, and search-result page props.
- Already-safe helper boundaries: `pdf-page-window.ts`,
  `pdf-renderer-model.ts`, `pdf-renderer-pages.tsx`, `pdf-render-math.ts`,
  and `pdf-render-queue.ts`.
- Recommended assignment strategy: Serialize `pdf-renderer.tsx` lifecycle
  changes. Parallelize helper math/model/test work.
- Next split: extract a hook for visible-page observation, preloading,
  `preparePage`, and `commitSettle` registration. Keep `PdfRendererHandle`
  stable so `walkthrough-viewer` and `AssetCanvas` do not move.

### `apps/web/src/components/viewer/pdf-base-scale-page.tsx`

- Concerns still present: one page module still owns retained React-PDF
  `<Page>` rendering, natural/original size capture, page-near-viewport state,
  full-page sharp bitmap hook wiring, high-fidelity tile hook wiring, imported
  annotation loading, search overlay composition, and exported PDF constants.
- Shared state/refs/effects/callbacks/DOM assumptions: `pdfPageRef`,
  `pageShellRef`, natural/original size state, `isPageNearViewport`,
  `IntersectionObserver`, `data-page-key`, `data-page-index`,
  `data-pdf-sharp-page-bitmap`, and the `onLoadSuccess` handoff that feeds
  page refs, layout metrics, original raster caps, and imported annotations.
- Issue types likely to collide: React-PDF render changes, page sizing, sharp
  bitmap lifecycle, high-fidelity tile composition, imported annotation
  behavior, search highlight overlays, and changes to exported constants used
  by `pdf-renderer.tsx`.
- Already-safe helper boundaries: `pdf-base-scale-model.ts`,
  `pdf-base-scale-overlays.tsx`, `use-pdf-sharp-page-bitmap.ts`,
  `use-pdf-high-fidelity-tiles.ts`, `use-pdf-imported-annotations.ts`,
  `pdf-imported-annotation-overlay*.ts(x)`, and tests for those helpers.
- Recommended assignment strategy: Serialize page lifecycle changes. Safe to
  parallelize hook/helper/overlay work when the props into this file remain
  stable.
- Next split: avoid for now. If two issues both need this file, extract the
  retained React-PDF page lifecycle and size capture into a hook, leaving this
  module as composition plus constants.

### `apps/web/src/components/viewer/use-pdf-high-fidelity-tiles.ts`

- Concerns still present: the hook owns high-fidelity tile state, object URL
  lifecycle, render generation invalidation, queue tickets, PDF render tasks,
  viewer-interaction debounce, visible-region measurement, and perf telemetry.
- Shared state/refs/effects/callbacks/DOM assumptions:
  `highFidelityTilesRef`, `tileRenderGenerationRef`, local `queuedRenders` and
  `renderTasks`, debounce timers, `pageShellRef`, `pdfPageRef`, `URL` object
  URL APIs, `document.createElement("canvas")`, page/viewport
  `getBoundingClientRect()`, and the global `walkthrough:viewer-interaction`
  event.
- Issue types likely to collide: render cancellation, object URL cleanup, tile
  planning integration, telemetry, interaction-idle timing, and PDF.js render
  failure handling.
- Already-safe helper boundaries: `pdf-high-fidelity-tiles.ts` for tile
  planning, `pdf-high-fidelity-tiles-lifecycle.ts` for tile replacement and
  cleanup helpers, `pdf-render-queue.ts`, `pdf-render-math.ts`, and focused
  tests for planning/lifecycle/queue behavior.
- Recommended assignment strategy: Serialize hook lifecycle changes. Parallelize
  pure planning/lifecycle helper changes with tests.
- Next split: avoid for now. Only extract a scheduler/controller if there is a
  concrete second implementation or multiple active issues need cancellation
  and telemetry work independently.

### `apps/web/src/components/viewer/pin-layer/pin-state.ts`

- Concerns still present: the reducer still owns selection, marquee-selected
  annotations, open popup ids, drawer/sidebar mutex, active tool, drag state,
  fresh-node focus, delete/audio modal ids, optimistic positions, recent notes,
  optimistic nodes/titles, toolbar loadout lock, media upload lifecycle,
  delete tombstones, and playback highlighting.
- Shared state/refs/effects/callbacks/DOM assumptions: no DOM here, but the
  `PinLayerAction` union is shared across `PinLayer`, `PinOverlay`, `Popup`,
  `PinSidebar`, global workspace, media/audio carousels, TipTap toolbar, smart
  delete, and playback. Many UI invariants depend on reducer side effects such
  as "opening drawer closes sidebar" and "opening popup closes other popups".
- Issue types likely to collide: any new action or state field, selection
  semantics, popup/sidebar/drawer mutex behavior, media upload lifecycle,
  optimistic node/title/note behavior, smart delete, and playback highlight
  changes.
- Already-safe helper boundaries: `pin-state-media.ts`,
  `pin-state-nodes.ts`, and their focused tests.
- Recommended assignment strategy: Split first before assigning parallel
  reducer work. Serialize direct edits to the action union and switch.
- Next split: move selection/popup/panel branches into helper modules, matching
  the existing node/media reducer helper pattern. Keep `PinLayerAction`,
  `PinLayerState`, and `pinReducer()` exported from this file.

### `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx`

- Concerns still present: pin placement, optimistic create, default node title,
  placement clamping, cursor/pointer routing, empty-canvas selection clearing,
  marquee selection, annotation hit testing, pin rendering, pin drag handoff,
  eraser click routing, and playback seek wiring are all in one component.
- Shared state/refs/effects/callbacks/DOM assumptions: `marqueeDragRef`,
  overlay pointer capture, `state.activeTool`, `state.dragPinId`,
  `state.optimisticPositions`, `state.selectedPinIds`, `state.openPopupIds`,
  `dispatch`, `onPinMount`, `onEraserClick`, `onPlaybackSeek`, `tapToCanonical`,
  `[data-page-key]`, `[data-pin-id]`, parent page wrapper annotation paths, and
  window events for node placement/create failure.
- Issue types likely to collide: place-node behavior, node-type placement,
  marquee/selection behavior, annotation selection, eraser interaction, pin
  cursor/pointer-events fixes, drag integration, and default naming.
- Already-safe helper boundaries: `pin-coords.ts`, `node-default-title.ts`,
  `marquee-selection.ts`, `pin.tsx`, `pin-layer-styles.ts`, and
  `createNodeAction`.
- Recommended assignment strategy: Split first if parallel work includes both
  placement and marquee/selection changes. Safe to parallelize helper-only
  geometry tests and pin visual work.
- Next split: extract `usePinPlacement` for `placeNodeAt` and optimistic create,
  and `usePinMarqueeSelection` for drag state, hit testing, and selection
  commits. Keep `PinOverlayProps` stable.

### `apps/web/src/components/viewer/pin-layer/popup.tsx`

- Concerns still present: popup shell owns stage routing, active tab state,
  floating position wiring, hidden media/audio inputs, notes/media/audio hook
  orchestration, media-upload cleanup on tab change, toolbar loadout pass
  through, and media lightbox state.
- Shared state/refs/effects/callbacks/DOM assumptions: `activeTab`,
  `lightboxIndex`, `fileInputRef`, `audioFileInputRef`, floating portal root
  from `usePopupFloatingPosition`, `dispatch`, `freshFocus`,
  `pendingMediaUploads`, `recentNoteText`, and `playbackSeekRef`. The hidden
  inputs must stay mounted across stages so icon-row clicks do not lose the
  file picker event.
- Issue types likely to collide: stage transitions, tab defaults, notes/audio/
  media tab switching, hidden input behavior, lightbox behavior, popup size and
  position, toolbar loadout pass-through, and upload cleanup.
- Already-safe helper boundaries: `popup-model.ts`, `popup-pill-head.tsx`,
  `popup-tab-strip.tsx`, `popup-tab-panels.tsx`,
  `use-popup-floating-position.ts`, `use-popup-media-upload.ts`,
  `use-popup-audio-upload.ts`, `use-popup-notes.ts`, and carousel helpers.
- Recommended assignment strategy: Serialize shell changes in `popup.tsx`. Safe
  to parallelize work in tab panels and focused hooks when shell props stay
  stable.
- Next split: extract popup tab/stage state and tab-change cleanup into a hook
  only if multiple popup-shell issues are active. The existing tab panel and
  hook boundaries are otherwise sufficient.

### `apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx`

- Concerns still present: sidebar shell owns title and notes drafts, derived
  state for node changes, debounced notes saves, title saves, media upload
  orchestration, upload confirmation, lightbox state, portal targeting, and the
  root CSS variable that pushes the viewer canvas.
- Shared state/refs/effects/callbacks/DOM assumptions: `sidebarState`,
  `debounceTimer`, `fileInputRef`, `lightboxIndex`, `portalTarget`,
  `document.getElementById(portalRootId)`, `document.documentElement`
  `--pin-sidebar-width`, `dispatch`, `updateNodeAction`,
  `upsertNodeNotesAction`, `uploadPinMedia`, signed-read URL action, and
  `walkthrough.*` custom events.
- Issue types likely to collide: notes autosave, title draft persistence,
  media upload/retry/delete, sidebar close behavior that reopens the popup,
  portal/root layout, and lightbox behavior.
- Already-safe helper boundaries: `pin-sidebar-panel.tsx`,
  `pin-draft-persistence.ts`, shared editor/image upload helpers, carousel
  helpers, and media action/upload helpers.
- Recommended assignment strategy: Serialize shell changes in `pin-sidebar.tsx`.
  Safe to parallelize presentation-only changes in `pin-sidebar-panel.tsx`.
- Next split: extract `usePinSidebarDrafts` and `usePinSidebarMediaUpload` if
  autosave/title work and media-upload work need parallel owners. Keep
  `PinSidebarPanel` props stable while doing it.

### `apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx`

- Concerns still present: top-level stroke layer owns annotation hydration logs,
  active-tool logs, annotation optimistic state, server action orchestration,
  live-stroke state, page enumeration, per-page SVG overlay pointer handling,
  annotation selection/erase rendering, page measurement, viewport proximity,
  and portal targeting.
- Shared state/refs/effects/callbacks/DOM assumptions: `effectiveByPage`,
  `selectedAnnotationIds`, `liveStroke`, `svgRef`, `pointCounterRef`,
  `pageRect`, `isNearViewport`, pointer capture, parent page wrapper
  measurement, viewport lookup by `[data-testid="viewer-viewport"]`, page
  wrapper lookup by `[data-page-key]`, and a `MutationObserver` on
  `document.body`.
- Issue types likely to collide: pen/highlighter pointer behavior, eraser and
  select behavior, annotation state/action persistence, portal mounting,
  viewport culling, path rendering style, and performance work for many pages.
- Already-safe helper boundaries: `stroke-layer-model.ts`,
  `use-live-stroke-state.ts`, `use-stroke-annotation-state.ts`,
  `use-stroke-annotation-actions.ts`, and `stroke-path.ts`.
- Recommended assignment strategy: Split first if pointer/render work and
  annotation state/action work must happen in parallel. Safe to parallelize
  helper/model tests.
- Next split: move `PageStrokeOverlay` to its own file and extract page portal
  targeting into a reusable page-wrapper hook. That lets draw-state changes and
  overlay pointer/render changes proceed independently.

### `apps/web/src/components/tab-shell/tab-shell.tsx`

- Concerns still present: tab state wiring, home route caching, mounted-viewer
  visibility, and shell layout still converge in the shell.
- Shared state/refs/effects/callbacks/DOM assumptions: `tabRef`,
  `cachedHomeChildren`, mounted viewer visibility, and the return contracts of
  `useTabShellHydration`, `useTabActivation`, and
  `useWalkthroughViewerRegistry`.
- Issue types likely to collide: direct shell layout/composition edits, changes
  to hook return contracts, home cache visibility, and mounted-viewer rendering.
- Already-safe helper boundaries: `tab-state.ts`, `tab-shell-payload.ts`,
  `use-home-stat-deltas.ts`, `use-disable-native-zoom.ts`,
  `use-tab-shell-preferences.ts`, `use-tab-shell-hydration.ts`,
  `use-tab-activation.ts`, `use-walkthrough-viewer-registry.ts`, `TabStrip`,
  and `RestorePrompt`.
- Recommended assignment strategy: serialize direct shell edits; assign
  hydration, activation/history, preference, and viewer-cache work to their
  extracted hooks.
- Next split: avoid for now unless two active issues both need shell
  composition. If that happens, extract a narrow layout/presentation module
  without changing hook contracts.

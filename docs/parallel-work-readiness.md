# Parallel Work Readiness

This repo can support parallel work, but only when agents own disjoint areas.
The main risk is not the monorepo shape; it is a small set of oversized files
that many unrelated issues currently touch.

## Current Risk Level

Moderate, with much better slice ownership than before. Parallel agents are
safe for isolated shared helpers, tests, documentation, domain-specific server
actions, individual viewer leaf components, PDF helper modules, pin workflow
leaf components, and mobile storage/sync work. Parallel agents are still risky
when issues touch the same action domain, the same read-model detail submodule,
the viewer shell, reducer-heavy pin state, or shared upload/settings shells.

## Completed Readiness Work

- Server actions were split into domain modules under
  `apps/web/src/app/actions/`. Keep `apps/web/src/app/actions.ts` as a
  compatibility barrel; new code should import from the specific domain module.
- The list/template/detail read paths were split into
  `apps/web/src/lib/walkthrough-read-model/`; `walkthroughs.ts` is now a
  compatibility barrel for read-model exports.
- Upload/template pure helpers and leaf components now live under
  `apps/web/src/components/upload/home/` and
  `apps/web/src/components/upload/templates/`.
- Template icon upload MIME/HEIC detection now lives in
  `apps/web/src/components/upload/templates/template-icon-upload.ts`.
- Template appearance dirty-checking and save payload mapping now live in
  `apps/web/src/components/upload/templates/template-appearance-model.ts`.
- Template optimistic client-state merging and cleanup now lives in
  `apps/web/src/components/upload/templates/template-client-state.ts`.
- Template appearance editor UI now lives in
  `apps/web/src/components/upload/templates/template-appearance-editor.tsx`.
- Template appearance editor state, icon-only locking, section toggles, dirty
  detection, cancel, and reset now live in
  `apps/web/src/components/upload/templates/use-template-appearance-editor-state.ts`.
- Template icon upload orchestration, optimistic preview state, HEIC decode,
  signed URL upload, refresh, and input reset now live in
  `apps/web/src/components/upload/templates/use-template-icon-upload.ts`.
- Template editor selection, create/rename/create-category actions, optimistic
  category insertion, appearance patches, save orchestration, and refreshes now
  live in
  `apps/web/src/components/upload/templates/use-template-editor-actions.ts`.
- Settings billing plan picker orchestration, plan-card UI, and plan metadata
  are split across `settings-plan-picker.tsx`,
  `settings-plan-picker-cards.tsx`, and `settings-plan-picker-model.ts`.
- Settings controls orchestration, form/persistence helpers, and shared field
  primitives are split across `settings-controls.tsx`,
  `settings-controls-model.ts`, and `settings-controls-primitives.tsx`.
- Home orchestration, home index UI, settings navigation, settings sections,
  and settings controls are split across `home-tab-content.tsx` and
  `apps/web/src/components/upload/home/*`.
- Pin popup staging helpers now live in
  `apps/web/src/components/viewer/pin-layer/popup-model.ts`.
- Viewer session persistence now lives in
  `apps/web/src/components/viewer/viewer-session.ts`.
- Viewer transform type, bounds, wheel normalization, and raster target math
  now live in `apps/web/src/components/viewer/viewer-transform.ts`.
- Viewer active-tool state, keyboard shortcuts, temporary space-pan, and
  readonly shortcut filtering now live in
  `apps/web/src/components/viewer/use-viewer-tool-state.ts`.
- PDF render scheduling now lives in
  `apps/web/src/components/viewer/pdf-render-queue.ts`.
- PDF render constants, DPR policy, raster caps, quality labels, and
  cancellation detection now live in
  `apps/web/src/components/viewer/pdf-render-math.ts`.
- PDF high-fidelity tile geometry, region keys, raster sizing, and quality
  planning now live in
  `apps/web/src/components/viewer/pdf-high-fidelity-tiles.ts`.
- PDF page-window preload, viewport intersection, visible-area selection, and
  settle-target planning now live in
  `apps/web/src/components/viewer/pdf-page-window.ts`.
- PDF page rendering, page-owned sharp bitmap state, imported annotation
  rendering, search highlight rendering, and page shimmer UI now live in
  `apps/web/src/components/viewer/pdf-base-scale-page.tsx`.
- PDF base-page layout/raster helper logic and page overlay composition are
  split into `pdf-base-scale-model.ts` and `pdf-base-scale-overlays.tsx`.
- PDF high-fidelity tile lifecycle, tile render queue cancellation, object URL
  cleanup, interaction debounce, and tile swap state now live in
  `apps/web/src/components/viewer/use-pdf-high-fidelity-tiles.ts`.
- PDF high-fidelity tile lifecycle helper logic now lives in
  `apps/web/src/components/viewer/pdf-high-fidelity-tiles-lifecycle.ts`.
- PDF full-page sharp bitmap lifecycle, render queue cancellation, timeout
  handling, object URL cleanup, and fidelity telemetry now live in
  `apps/web/src/components/viewer/use-pdf-sharp-page-bitmap.ts`.
- PDF imported annotation mapping and overlay interaction now live in
  `apps/web/src/components/viewer/pdf-imported-annotations.ts` and
  `apps/web/src/components/viewer/pdf-imported-annotation-overlay.tsx`.
- PDF imported annotation overlay rendering and geometry/model helpers are
  split into `pdf-imported-annotation-overlay-components.tsx` and
  `pdf-imported-annotation-overlay-model.ts`.
- PDF imported annotation one-shot loading, retry guard, selection, and overlay
  state now live in
  `apps/web/src/components/viewer/use-pdf-imported-annotations.ts`.
- PDF renderer page-list composition and pure rendered-page/base-scale helpers
  are split into `pdf-renderer-pages.tsx` and `pdf-renderer-model.ts`.
- Floor-rail PDF text/thumbnail helpers now live in
  `apps/web/src/components/viewer/floor-rail-pdf.ts`.
- Floor-rail sheets/thumbnail UI now lives in
  `apps/web/src/components/viewer/floor-rail-sheets-panel.tsx`.
- Floor-rail thumbnail state, PDF/page-text caches, cache reset, and thumbnail
  visibility loading now live in
  `apps/web/src/components/viewer/use-floor-rail-thumbnails.ts`.
- Floor-rail search UI now lives in
  `apps/web/src/components/viewer/floor-rail-search-panel.tsx`, with shared
  rail SVGs in `apps/web/src/components/viewer/floor-rail-icons.tsx`.
- Floor-rail bookmark tree, storage parsing, drop-position math, and reorder
  helpers now live in `apps/web/src/components/viewer/floor-rail-model.ts`.
- Floor-rail bookmark UI, localStorage persistence, create-folder modal, and
  bookmark drag/drop orchestration now live in
  `apps/web/src/components/viewer/floor-rail-bookmarks-panel.tsx`.
- Global workspace transcript/meeting-note helpers now live in
  `apps/web/src/components/viewer/pin-layer/global-workspace-model.ts`.
- Global workspace rail chrome and tab switching now live in
  `apps/web/src/components/viewer/pin-layer/global-workspace-rail.tsx`.
- Global workspace recording selection helpers and pager UI now live in
  `apps/web/src/components/viewer/pin-layer/global-workspace-model.ts` and
  `apps/web/src/components/viewer/pin-layer/global-workspace-recording-pager.tsx`.
- Global workspace timed transcript UI now lives in
  `apps/web/src/components/viewer/pin-layer/global-workspace-transcript.tsx`.
- Global workspace media upload, retry, deletion filtering, visible media
  merging, carousel, and lightbox UI now live in
  `apps/web/src/components/viewer/pin-layer/global-workspace-media-tab.tsx`.
- Global workspace Summary/meeting-notes edit, copy, save, and section
  rendering now live in
  `apps/web/src/components/viewer/pin-layer/global-workspace-meeting-notes-tab.tsx`.
- Global workspace notes draft hydration, autosave debounce, optimistic note
  state, and note-count events now live in
  `apps/web/src/components/viewer/pin-layer/use-global-workspace-notes.ts`.
- Global workspace audio/transcript action orchestration now lives in
  `apps/web/src/components/viewer/pin-layer/use-global-workspace-audio.ts`,
  with its UI in
  `apps/web/src/components/viewer/pin-layer/global-workspace-audio-tab.tsx`.
- Global workspace audio URL loading, recording deletion, transcription action
  state, and transcript edit state are further split into focused
  `use-global-workspace-*` hooks.
- Viewer sheet/search navigation helpers now live in
  `apps/web/src/components/viewer/viewer-sheet-navigation.ts`.
- Viewer PDF renderer registration, page preparation, and debounced raster
  settling now live in
  `apps/web/src/components/viewer/use-pdf-renderer-registry.ts`.
- Viewer node-dock template/category selection now lives in
  `apps/web/src/components/viewer/use-node-dock-selection.ts`.
- Viewer audio session state now lives in
  `apps/web/src/components/viewer/use-viewer-audio-session.ts`.
- Viewer active-page observation now lives in
  `apps/web/src/components/viewer/use-active-page-observer.ts`.
- Viewer page/search DOM navigation math now lives in
  `apps/web/src/components/viewer/viewer-dom-navigation.ts`.
- Viewer initial centering and viewport/layer measurement now lives in
  `apps/web/src/components/viewer/use-viewer-initial-centering.ts`.
- Viewer wheel zoom/pan navigation now lives in
  `apps/web/src/components/viewer/use-viewer-wheel-navigation.ts`.
- Viewer drag-pan navigation now lives in
  `apps/web/src/components/viewer/use-viewer-drag-pan.ts`.
- Viewer zoom control actions now live in
  `apps/web/src/components/viewer/use-viewer-zoom-controls.ts`.
- Viewer zoom controls are split into model helpers, fit dropdown, page
  control, percent control, and SVG primitives across `zoom-controls-*` files.
- Viewer empty-state upload UI and canvas layer composition are split out of
  `walkthrough-viewer.tsx` into `walkthrough-viewer-empty-state.tsx` and
  `walkthrough-viewer-canvas-layer.tsx`.
- Viewer transform/session orchestration, live DOM transform writes, delayed
  React sync, zoom mode state, pan-frame monitoring, and debounced session
  persistence now live in
  `apps/web/src/components/viewer/use-viewer-transform-session.ts`.
- Recording-toggle elapsed-time math, optimistic completed-record mapping, and
  rendered control strip are split into `recording-toggle-model.ts` and
  `recording-toggle-view.tsx`.
- Share-modal expiry/revoke helpers and section rendering are split into
  `share-modal-model.ts` and `share-modal-sections.tsx`.
- Popup compact-pill title UI now lives in
  `apps/web/src/components/viewer/pin-layer/popup-pill-head.tsx`.
- Popup full-stage tab strip UI now lives in
  `apps/web/src/components/viewer/pin-layer/popup-tab-strip.tsx`.
- Popup floating positioning, portal lookup, scale factors, and transform
  origin now live in
  `apps/web/src/components/viewer/pin-layer/use-popup-floating-position.ts`.
- Popup media upload file selection, optimistic dispatch, signed URL fetch,
  retry, dismiss, and global-media linking now live in
  `apps/web/src/components/viewer/pin-layer/use-popup-media-upload.ts`.
- Popup audio recording, audio file upload, pending audio preview, object URL
  cleanup, microphone errors, and audio confirmation state now live in
  `apps/web/src/components/viewer/pin-layer/use-popup-audio-upload.ts`.
- Popup node-notes draft hydration, note-count events, optimistic note state,
  debounce, save, and focus requests now live in
  `apps/web/src/components/viewer/pin-layer/use-popup-notes.ts`.
- Popup full-stage Notes/Audio/Media tab bodies now live in
  `apps/web/src/components/viewer/pin-layer/popup-tab-panels.tsx`.
- Per-pin media carousel indexing/filtering helpers and slide rendering are
  split into `media-carousel-model.ts` and `media-carousel-slides.tsx`.
- Per-pin audio carousel wrapper, player rendering, and index/waveform helpers
  are split across `audio-carousel.tsx`, `audio-carousel-players.tsx`, and
  `audio-carousel-model.ts`.
- Pin-state optimistic node and media-upload reducer branches are split into
  `pin-state-nodes.ts` and `pin-state-media.ts`.
- PinLayer page/model helpers, DOM element registry, dispatch ref, selection
  events, smart-delete queue, and portal targeting are split across
  `pin-layer-model.ts`, `use-pin-element-registry.ts`,
  `use-pin-layer-dispatch-ref.ts`, `use-pin-layer-selection-events.ts`,
  `use-pin-layer-smart-delete.ts`, and `page-wrapper-portal.tsx`.
- Pin sidebar presentation now lives in
  `apps/web/src/components/viewer/pin-layer/pin-sidebar-panel.tsx`; the shell
  keeps draft, save, upload, and portal side effects.
- TipTap toolbar button models, toolbar button rendering, and YouTube insert
  popover UI are split across `tiptap-toolbar-model.ts`,
  `tiptap-toolbar-buttons.tsx`, and `tiptap-video-insert-button.tsx`.
- Stroke-layer page/annotation/stroke helpers, optimistic annotation state,
  server action flow, and live-stroke state are split across
  `stroke-layer-model.ts`, `use-stroke-annotation-state.ts`,
  `use-stroke-annotation-actions.ts`, and `use-live-stroke-state.ts`.
- Node dock ordering, overflow layout, glyph fallback, tile UI, and template
  dropup UI are split across `node-dock-model.ts`, `node-dock-tile.tsx`, and
  `node-dock-template-dropup.tsx`.
- Tab-shell walkthrough payload merge signatures and optimistic node-type
  registry patching now live in
  `apps/web/src/components/tab-shell/tab-shell-payload.ts`.
- Tab-shell home stat delta event mapping and listeners now live in
  `apps/web/src/components/tab-shell/use-home-stat-deltas.ts`.
- Tab-shell browser-native zoom suppression and preference synchronization now
  live in `use-disable-native-zoom.ts` and `use-tab-shell-preferences.ts`.
- Tab-shell storage/deep-link hydration and tab activation/history/event
  orchestration now live in
  `apps/web/src/components/tab-shell/use-tab-shell-hydration.ts` and
  `apps/web/src/components/tab-shell/use-tab-activation.ts`.
- Walkthrough detail loading is split across `details.ts`,
  `details-errors.ts`, `details-mappers.ts`, `details-audio.ts`,
  `details-transcripts.ts`, and `details-annotations.ts`.
- Signed storage URL expiry metadata, owned-path refresh validation, and viewer
  asset URL cache refresh helpers now live in `storage-urls.ts`,
  `asset-url-refresh.ts`, and
  `apps/web/src/components/tab-shell/walkthrough-viewer-registry-asset-urls.ts`.
- App-level walkthrough browser events now go through typed helpers in
  `apps/web/src/lib/walkthrough-events.ts`, including payloadless viewer and
  node-dock signals. Do not add raw `window.addEventListener("walkthrough...")`
  or `window.dispatchEvent(new Event("walkthrough..."))` call sites.
- Public share read-model assembly starts floor-asset and media signed URL
  work together so the shared storage signer can batch paths in one turn.
- Runtime-only local transcription filesystem paths are marked so Turbopack no
  longer traces the whole project during production build.
- Speech-to-text provider orchestration now lives in
  `apps/web/src/lib/cloud-transcription-providers.ts`, with provider adapters
  split into `deepgram-transcription-provider.ts` and
  `assemblyai-transcription-provider.ts`.
- The default handoff gate is `npm run verify`.

## Hotspot Files

These files should have explicit ownership before anyone edits them:

| File | Risk |
| --- | --- |
| `apps/web/src/app/actions/*.ts` | Write paths are split by domain, but multiple issues in the same domain still conflict. |
| `apps/web/src/app/actions.ts` | Compatibility facade only. Do not add new logic here. |
| `apps/web/src/lib/walkthrough-read-model/details*.ts` | Detail loading is split, but query/mapping/audio/transcript/annotation changes still need one read-model owner. |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx` | Viewer composition, chrome wiring, and canvas props still converge here, but transform/session ownership is split out. |
| `apps/web/src/components/viewer/pdf-renderer.tsx` | PDF document lifecycle and renderer registration still share one owner, even though page-list/model helpers are split. |
| `apps/web/src/components/viewer/pdf-base-scale-page.tsx` | React-PDF base page rendering and page-owned sharp bitmap state still share one page module. |
| `apps/web/src/components/viewer/use-pdf-high-fidelity-tiles.ts` | Tile lifecycle is partially split, but render scheduling/object URL state is still hook-owned. |
| `apps/web/src/components/viewer/pin-layer/pin-state.ts` | Reducer branches are partially split, but all pin workflow state transitions still converge here. |
| `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx` | Pin placement, marquee, cursor, and overlay interactions still share one component. |
| `apps/web/src/components/viewer/pin-layer/popup.tsx` | Popup shell still owns stage routing, hidden upload inputs, and lightbox state. |
| `apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx` | Sidebar shell still owns draft, save, upload, and portal side effects. |
| `apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx` | Stroke rendering is split from helpers, but pointer/render orchestration still shares one component. |
| `apps/web/src/components/tab-shell/tab-shell.tsx` | Shell layout, restore prompt, cached home content, and mounted viewer composition still converge here; hydration and activation are split out. |

## Ownership Map

Use this map when turning Linear issues into agent assignments:

| Agent lane | Primary files |
| --- | --- |
| Server actions | One `apps/web/src/app/actions/*-actions.ts` module per agent; avoid adding imports from `@/app/actions` |
| Read model | `apps/web/src/lib/walkthrough-read-model/*`, `apps/web/src/lib/walkthroughs.ts` barrel, owner/share route loaders |
| Home/upload shell | `home-tab-content.tsx`, `home-index.tsx`, `new-walkthrough-panel.tsx`, `empty-home-hero.tsx` |
| Settings | `settings-view.tsx`, `settings-*-section.tsx`, `settings-controls.tsx` |
| Templates/node appearance | `templates-panel.tsx`, `node-dock.tsx`, node-type action paths |
| Viewer shell | `walkthrough-viewer.tsx`, `walkthrough-viewer-*`, `viewer-top-bar.tsx`, viewer hooks |
| Viewer canvas | `asset-canvas.tsx`, `pdf-renderer.tsx`, `pdf-renderer-*`, `image-renderer.tsx`, `heic-renderer.tsx`, `stroke-layer/*` |
| Viewer PDF helpers | `pdf-render-math.ts`, `pdf-high-fidelity-tiles*.ts`, `pdf-page-window.ts`, `pdf-render-queue.ts`, `pdf-base-scale-*`, `pdf-imported-*`, focused tests |
| Pin workflow | One pin-layer leaf/module family per agent: `pin-state*`, `popup*`, `pin-sidebar*`, `media-carousel*`, `audio-carousel*`, `global-workspace*`, etc. |
| Tab shell | `tab-shell.tsx` for shell composition only; hydration changes in `use-tab-shell-hydration.ts`, route/history activation changes in `use-tab-activation.ts`, viewer cache changes in `use-walkthrough-viewer-registry.ts` |
| Meeting/transcript model | `global-workspace-model.ts`, transcript action tests |
| Audio/transcription | recording controls, playback, audio actions, transcription orchestrator, one provider adapter per agent |
| Tab/navigation | `components/tab-shell/*`, tab events, route gate |
| Dev/debug tooling | `apps/web/src/components/dev/**`; safe beside product UI only when it does not change shared viewer/upload/tab-shell props, env, or gates |
| Mobile offline | `apps/mobile/src/storage/*`, `apps/mobile/src/sync/*`, capture screen |
| Database/RLS | `supabase/migrations/*`, storage policies, RPCs |
| Shared package | `packages/shared/src/*` |

## Safe Parallel Batches

- Shared pure helpers and tests can run beside UI work.
- Documentation, AGENTS rules, and CI scripts can run beside code extraction.
- Stripe/email/transcription library work can run beside viewer UI work.
- Mobile storage/sync work can run beside web viewer work if shared types are not changed.
- Pin leaf components can run in parallel if each agent owns one component file and tests.
- Pricing/STT work should reference `docs/pricing-and-stt-strategy.md` as the
  contract before editing pricing, provider, worker, schema, or UI slices.

## Serialize Or Split First

Do not run multiple agents at once on these until the hotspot is split:

- Multiple server mutation issues in the same `apps/web/src/app/actions/*-actions.ts` module.
- Multiple read-side feature issues in the same `details-*.ts` submodule.
- Home/settings plus upload-flow work in `home-tab-content.tsx`.
- Viewer transform plus PDF rendering plus pin placement in
  `walkthrough-viewer.tsx`; use the extracted viewer hooks/canvas layer when
  possible.
- Template CRUD plus node appearance plus icon upload in `templates-panel.tsx`
  and the same `upload/templates/*` state hook.
- Multiple pin reducer changes in `pin-state.ts`; split or sequence reducer
  work even when UI work can run in parallel.
- Supabase schema/RLS changes that span the same tables.

## Extraction Roadmap

1. Continue reducing `walkthrough-viewer.tsx` only around top-level ownership:
   viewer chrome, mode wiring, and route/session orchestration. Canvas layer,
   empty state, session, navigation, active-page observation, DOM navigation,
   initial centering, wheel navigation, drag-pan, and zoom controls are already
   isolated.
2. Continue splitting pin workflow by reducer/event family. `pin-layer.tsx`,
   popup panels, media/audio carousels, sidebar presentation, smart delete,
   selection events, element registry, and portal targeting are isolated; the
   next useful split is deeper `pin-state.ts` reducer domains or `pin-overlay`
   pointer orchestration.
3. Continue splitting PDF only where ownership is still coupled:
   `pdf-renderer.tsx` document lifecycle, `pdf-base-scale-page.tsx` base page
   rendering, and `use-pdf-high-fidelity-tiles.ts` tile lifecycle. Most pure
   math/model/overlay/page-list helpers are already isolated.
4. Continue splitting `stroke-layer.tsx` if multiple drawing/render issues need
   to run in parallel; model, optimistic state, server action flow, and
   live-stroke state are already isolated.
5. Keep `tab-shell.tsx` focused on shell composition. Hydration, activation,
   viewer registry, preference sync, native zoom suppression, and home-stat
   delta events are already isolated; only split further when two active issues
   would otherwise need the shell at the same time.
6. Keep all new app-level browser events in `walkthrough-events.ts`; add typed
   payloads or signals there before wiring listeners.
7. Keep build-health work isolated from feature refactors; production build
   should stay warning-free.
8. Align mobile outbox operations with typed shared entities instead of
   arbitrary table names.

## Agent Assignment Template

For Linear issues assigned to agents, use
`docs/linear-agent-ready-issue-template.md`.

Every agent-ready issue must state allowed edit paths, forbidden hotspots,
dependencies, success criteria, verification command, and handoff expectations.

## Current Gates

- `npm run test:web` passes the web Vitest suite.
- `npm run test:shared` passes the shared Vitest suite.
- `npm run verify` is the default handoff gate and should pass before handoff.
- `npm run verify:lint` is the stricter handoff gate and should pass before
  broad refactor handoff.

---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: executing
stopped_at: Phase 03.5 closed (combined Phase 03 + 03.5 reconciliation; both phases marked DONE_WITH_CONCERNS — formal Plan 09 checkpoint walk not exhaustively executed; one new migration added for a Phase 1 captured_at_ms bigint widening surfaced during 03.5-09d audio testing). Next: Phase 4 (Mobile Canvas + Pin Parity).
last_updated: "2026-04-30T00:00:00.000Z"
last_activity: 2026-04-30
progress:
  total_phases: 6
  completed_phases: 3
  total_plans: 25
  completed_plans: 25
  percent: 50
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-04-25)

**Core value:** Stand in a building, drop a pin on a floor plan exactly where you are looking, and have audio + media + notes attached to that exact spot — without breaking the live conversation and without needing perfect connectivity.
**Current focus:** Phase 4 — Mobile Canvas & Pin Parity

## Current Position

Phase: 4 (Mobile Canvas & Pin Parity) — NOT STARTED
Plan: 0 of TBD
Status: Phase 03.5 complete (DONE_WITH_CONCERNS — see 03.5-RECONCILIATION.md); ready to open Phase 4
Last activity: 2026-04-30 — Plan 03.5-11 complete (combined Phase 03 + 03.5 reconciliation; STATE + ROADMAP advanced)

Progress: [█████░░░░░] 50%  (3 of 6 phases complete; Phase 4 next)

## Performance Metrics

**Velocity:**

- Total plans completed: 25 (Phase 1: 6, Phase 2: 5 + 25 fix-plan addendums tracked as deltas, Phase 3: 9, Phase 3.5: 11)
- Average duration: —
- Total execution time: —

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1. Foundations & Spikes | 6/6 | — | — |
| 2. Web Viewer Shell + Format Support | 5/5 (+ 25 fix-plan addendums) | — | — |
| 3. Web Pin Layer, Popup, Sidebar & Notes Drawer | 9/9 | — | — |
| 3.5. Notes Editor + Popup Polish (INSERTED) | 11/11 | — | — |
| 4. Mobile Canvas & Pin Parity | 0/TBD | — | — |
| 5. Audio Lifecycle, Sync Engine & File Uploads | 0/TBD | — | — |
| 6. Concerns Triage & Demo-Ready Gate | 0/TBD | — | — |

**Recent Trend:**

- Last 5 plans: 03.5-07, 03.5-08, 03.5-09 (informal walk + 13 fix-patch commits 09a..09m), 03.5-10, 03.5-11
- Trend: Phase 03.5 closed at HEAD `897445d` (Plan 10 strip) + this commit (Plan 11 reconciliation). Phase 03 reconciled at the same close per D-20 — both phases marked DONE_WITH_CONCERNS (formal Plan 09 checkpoint walk not exhaustively executed; functional behavior confirmed by user during 09a..09m polish work).

*Updated after each plan completion*

## Accumulated Context

### Roadmap Evolution

- 2026-04-29: Phase 3.5 (Notes Editor + Popup Polish) inserted after Phase 3 (URGENT — discovered while exercising Phase 3 popup/notes; locks final web shape before mobile parity in Phase 4 mirrors it).
- 2026-04-30: Phase 3 + Phase 3.5 closed together at Plan 03.5-11 per D-20 (combined reconciliation). Both DONE_WITH_CONCERNS — see RECONCILIATION files.

### Decisions

Decisions are logged in PROJECT.md Key Decisions table. Recent decisions affecting current work:

- Pre-roadmap: Web viewer first, then mobile parity, then concerns (drives Phase 2/3 ahead of Phase 4, with Phase 6 as the final gate).
- Pre-roadmap: Native PDF rendering on both web and mobile (`react-pdf` web, `react-native-pdf` mobile) — Phase 1 spike validates the mobile gesture-overlay approach before the rest of mobile commits to it.
- Pre-roadmap: Coordinates stored as `{ pageIndex, xPct, yPct }` in `packages/shared/src/coords.ts` — load-bearing for web↔mobile parity; Phase 1 must lock the math before any pin work persists.
- Pre-roadmap: Single-popup default + shift+click multi; ⤢ expand to sidebar / ⇲ collapse back; click-empty-canvas closes all popups (Phase 3 success criteria reflect this).
- Pre-roadmap: Internal-use milestone — target is "demo without embarrassment", not "ready for paying customers". Coarse granularity, no premature optimization.
- Phase 02 close: Viewer architecture is locked — virtual canvas + adaptive DPR + per-page settle re-rasterize + `usePanDrag(ref, enabled, onPan)`. Phase 03 must reuse, not replace.
- Phase 03 Plan 01: Phase 3 schema migration applied to linked Supabase project. `public.nodes` now has `page_index/x_pct/y_pct`, `media_assets.kind` accepts 'audio', `create_node_with_auto_name` RPC live (SECURITY INVOKER, walkthrough-wide auto-numbering), `nodes_walkthrough_page_idx` partial index in place. Legacy `x`/`y` columns kept (NOT NULL dropped); CONC-04 (Phase 6) owns final cleanup.
- Phase 03 Plan 03: Soft-delete used for node/notes/media_assets rows (not hard-delete) to match Phase 1 SyncableEntity convention and preserve Phase 5 sync audit trail.
- Phase 03 Plan 03: Storage cleanup in deleteNodeAction/deleteMediaAction is best-effort — logs on error, never rolls back soft-delete (orphaned objects recoverable by a later sweeper).
- Phase 03 Plan 03: getWalkthroughDetails notes query uses walkthrough.owner_id (already fetched) for belt-and-suspenders filter rather than a second auth.getUser() call inside Promise.all.
- Phase 03 Plan 04: pinReducer pre-declares all 13 action types including Plans 05/07 actions (POPUP_OPENED/CLOSED, SIDEBAR_OPENED/CLOSED, DRAWER_TOGGLED) so no later plan needs to extend the discriminated union.
- Phase 03 Plan 04: PinLayer uses createPortal + rAF-retry PortalToPageWrapper to mount PinOverlay into each [data-page-key] wrapper — avoids needing to know the zoom transform; pins positioned via percent-of-page (left/top = xPct*100% / yPct*100%).
- Phase 03 Plan 05: justDoubleClickedRef pattern (350ms) suppresses post-dblclick onClick so it doesn't close a just-opened popup (RESEARCH.md Pitfall 4).
- Phase 03 Plan 05: onPinMount callback + pinElementRefsMap in PinLayer chosen over React context for pin DOM refs — simpler, no Provider, same performance.
- Phase 03 Plan 05: FRESH_NODE_CONSUMED dispatched via setTimeout(0) after mount to give one render cycle for freshFocus=true to reach the title input before the flag clears (D-04).
- Phase 03 Plan 06: isNotesEmpty JSON.parse wrapped in try/catch — parse error returns false (treat as having content, show confirm dialog rather than silently deleting data).
- Phase 03 Plan 06: walkthrough-viewer.tsx not modified — nodeMedia/nodeAudio/nodeNotes default to {} in PinLayerProps; Plans 07/08 will wire real data when media carousel and notes sections ship.
- Phase 03 Plan 06: PIN_OVERLAY_CLASS base kept as pointer-events-none; eraser cursor (cursor-pointer pointer-events-auto) overrides via cursorClass three-way branch in PinOverlay.
- Phase 03 Plan 07: dispatchRef MutableRefObject pattern chosen over React.forwardRef/useImperativeHandle — simpler, PinLayer remains a plain function component, walkthrough-viewer dispatches DRAWER_TOGGLED via the ref.
- Phase 03 Plan 07: setContent uses { emitUpdate: false } (TipTap 3.x API) — boolean false is no longer accepted as the second argument; fixed TypeScript TS2559 error.
- Phase 03 Plan 07: PinSidebar uses React-19 idiomatic prop sync (lastSeenNodeId check during render) to reset local title/notes state when nodeId changes without a useEffect.
- Phase 03 Plan 07: NotesDrawer mounts TipTap editor only when open=true to save memory and avoid stale content on re-open.
- Phase 03 Plan 08: AudioCarousel uses rAF loop for scrub bar — avoids setInterval drift, naturally rate-limited to display refresh.
- Phase 03 Plan 08: media-carousel.tsx uses plain <img> not Next.js <Image> — Supabase signed URLs use dynamic hostnames not pre-configurable in next.config domains.
- Phase 03 Plan 08: Option-3 disabled card uses <div role=group aria-disabled=true> — <section> maps to "region" role which does not support aria-disabled per ARIA spec.
- Phase 03 Plan 08: Add media uploads are fire-and-forget (void + warn in dev) — server revalidatePath in attachMediaAction drives UI update; no optimistic local state needed for Phase 3.
- Phase 03.5 Plan 04 (D-14, D-15): Block-level images use a strict-sync sizing model — `widthPct` is THE single source of truth for render; `attrs.width` is force-nulled by parseHTML/renderHTML overrides on `ResizableImage`. ResizableNodeView corner-handle drag writes `attrs.width` (px) transiently; a useEffect derives widthPct + clears attrs.width atomically.
- Phase 03.5 Plan 04: Drawer image upload deferred per RESEARCH §B Risk #2 / A1 — walkthrough-scoped notes have no nodeId for `pin-media.ts`. Drawer's `<TipTapEditor>` mounts WITHOUT `imageUploadHandler`, which conditionally hides the toolbar image button AND skips FileHandler registration entirely.
- Phase 03.5 Plan 04: `ImageUploadHandler` accepts `(editor, files, pos)` instead of `(files, pos)` — editor instance supplied per-invocation by TipTapEditor (toolbar) or FileHandler (paste/drop), avoiding the lifecycle race where `useEditor({immediatelyRender:false})` returns null on first render.
- Phase 03.5 Plan 04: New Server Action `getSignedReadUrlForMediaAssetAction({mediaAssetId})` returns 24h signed-read URL for a media asset; does NOT call `revalidatePath` (Phase 03 optimistic chassis). Used by the new `uploadPinMediaForEditor` helper in `pin-media.ts`.
- Phase 03.5 Plan 07 (D-13, D-16b, D-17): Custom drawing canvas NodeView ships pen/highlighter/eraser with native color picker + opacity slider (defaults yellow #fde047 @ 40%); strokes persist as raster bake-in via `canvas.toDataURL("image/png")` → `node.attrs.dataUrl`, debounced 250ms on pointerup (Pitfall 4). Tool controls live INSIDE the NodeView card per RESEARCH A3 — Plan 03's placeholder Draw-loadout controls were deleted; toolbar Draw row reduces to a single Done button.
- Phase 03.5 Plan 07: DoS gates are two-axis — 200KB dataURL byte cap (`MAX_DATAURL_BYTES`) plus 500-stroke per-canvas cap (`MAX_STROKE_COUNT`); both surface via `[draw:bake-rejected]` warns with `bytes/cap` or `reason:"stroke-count-cap"` payloads. Plan 11 should consider widening the notes.text column if real drawings approach the byte cap (RESEARCH A7 follow-up).
- Phase 03.5 Plan 07: TipTap Commands module augmentation pattern (`declare module "@tiptap/core"`) used to declare `insertDrawingCanvas` so the toolbar Draw button calls `editor.chain().focus().insertDrawingCanvas().run()` cleanly without handcrafting the insertContent payload.
- Phase 03.5 Plan 07: Pointerleave wired to the same `up` handler as pointerup so a stroke ending outside the canvas still settles. Without this, dragging off the edge leaves drawing=true and a stale path extends on the next pointermove inside the canvas.
- Phase 03.5 Plan 11 (D-20): Combined Phase 03 + Phase 03.5 reconciliation written together at 03.5 close. Both phases marked DONE_WITH_CONCERNS — formal Plan 09 checkpoint walk in `03-VERIFICATION-WALK.md` was authored but not executed checkpoint-by-checkpoint; user confirmed functional behavior during 03.5-09a..09m polish work and at HEAD `897445d`. One unauthorized boundary touch: net-new migration `20260430132038_widen_captured_at_ms_to_bigint.sql` (Phase 1 schema bug surfaced during 09d audio testing).

### Pending Todos

None — Phase 03.5 closed. Next: Phase 4 (Mobile Canvas & Pin Parity) discussion + plan.

### Blockers/Concerns

- Phase 1 Spike A (mobile gesture overlay on `react-native-pdf`) is MEDIUM-confidence and gates Phase 4. If the overlay strategy fails on real devices, mobile pin UX needs a redesign — flag as a real go/no-go before opening Phase 4.
- Phase 1 Spike B (tus-js-client + RN + Supabase resumable endpoint, custom SQLite `urlStorage`) gates Phase 5 file-upload work. Vendor-claimed RN support but Supabase docs are silent — verify on real device before the rest of Phase 5 builds on it.
- Phase 3 D-46 typecheck concern RESOLVED: `npx tsc --noEmit` exits 0 after Plan 03-02. The reported error at walkthrough-viewer.tsx:1004 was already resolved in a prior Phase 2 fix-plan addendum; Plan 03-02 confirmed clean.
- Phase 03.5 close concern: formal Plan 09 checkpoint walk in `03-VERIFICATION-WALK.md` was authored but NOT executed checkpoint-by-checkpoint. Functional confirmation only. If a stricter audit is later required, the walk script is intact and can be executed against the HEAD surface.

## Deferred Items

Items acknowledged and carried forward (out of scope for this milestone per PROJECT.md / REQUIREMENTS.md):

| Category | Item | Status | Deferred At |
|----------|------|--------|-------------|
| Drawing | Pen + highlighter strokes saving as vector data with edit-after-place | v2 | Phase 03.5 (raster bake-in shipped as v1 in Plan 07) |
| Notes | Stylus / freehand input in notes drawer | v2 | Roadmap creation |
| Sync | Periodic background sync + exponential-backoff retries | v2 | Roadmap creation |
| Sharing | Public share links, expiry, access logs | v2 | Roadmap creation |
| Product | Transcription, action items, playback timeline, movement tracking, templates, AI smart linking, billing, multi-tenant polish | Out of scope | PROJECT.md |
| Brownfield | 0-floor walkthrough cleanup migration | Phase 6 (alongside CONC-04) | Phase 02 close |
| Perf | Real-device PDF render perf gate | Phase 6 | Phase 02 close |
| UI | Dark-gray surface tokens (`feedback_dark_gray_ui.md`) | Later UI-polish phase or Phase 6 | Phase 03.5 close |
| Notes | Drawer image upload (no nodeId for walkthrough-scoped notes) | Follow-up plan | Phase 03.5 Plan 04 (RESEARCH §A1) |
| Notes | Inline video FILE upload (vs URL embed) | Phase 5 | Phase 03.5 Plan 05 (D-10) |
| Drawing | Drawio extension flag-ON full diagrams.net parity | v2 (or never per demo signal) | Phase 03.5 Plan 08 |

## Session Continuity

Last session: 2026-04-30
Stopped at: Plan 03.5-11 complete (combined Phase 03 + 03.5 reconciliation; STATE + ROADMAP advanced past Phase 03.5; both phases marked DONE_WITH_CONCERNS — formal Plan 09 checkpoint walk not exhaustively executed; one new migration `20260430132038_widen_captured_at_ms_to_bigint.sql` surfaced during 09d audio testing as concern documented in 03.5-RECONCILIATION.md)
Resume file: .planning/phases/03.5-notes-editor-popup-polish/03.5-RECONCILIATION.md
Next: Phase 4 (Mobile Canvas & Pin Parity) — open a new phase via `/gsd:discuss-phase` against `.planning/phases/04-mobile-canvas-pin-parity/` (does not exist yet). Mirror the restored sidebar (D-22) + tabbed compact popup (D-01 + 03.5-09g pivot) shapes; preserve sub-linear pin scaling + popupScale = min(zoom,1) math.

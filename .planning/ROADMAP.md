# Roadmap: Walkthrough

## Overview

This milestone takes the existing brownfield monorepo (auth + upload-first home + form-style detail page + placeholder mobile canvas) to a real, demoable, end-to-end walkthrough capture system: a full-screen web viewer that natively renders PDFs and images, a mobile capture screen with tap-to-place pins on the same coordinate model, continuous master audio tied to per-pin time ranges, an offline-first sync engine that no longer silently overwrites field captures, and a final hardening pass on background audio + RLS so the user can demo the product without it being embarrassing. Every phase is goal-backward: it lists what a non-technical user must be able to *see* or *do* before the phase is allowed to close.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3, 4, 5, 6): Planned milestone work
- Decimal phases (e.g. 2.1): Reserved for urgent insertions — none planned at creation time

- [ ] **Phase 1: Foundations & Spikes** - Lock the coordinate model, the typed outbox, and the two real-device spikes that gate everything downstream; visually confirm the legacy PDF preview still works before we replace it
- [ ] **Phase 2: Web Viewer Shell + Format Support** - Replace the form-style detail page with a real full-screen viewer that natively renders multi-page PDFs and PNG/JPG/HEIC images, with auto-save and "saved Xm ago"
- [x] **Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer** - Tap-to-place pins, drag, single/multi popup with shift+click, expand-to-sidebar, click-empty-closes, and a global notes drawer
- [x] **Phase 3.5: Notes Editor + Popup Polish (INSERTED)** - Rich-text TipTap editor (marks, lists, checklists, tables, images, drawing extension), default compact popup (mockup B stage 2), highlighter, and toolbar contextual loadouts before mobile parity locks the final shape
- [ ] **Phase 4: Mobile Canvas & Pin Parity** - Render the active floor on mobile, tap-to-place at real coordinates, pinch/pan, and the same pin/popup behavior as web
- [ ] **Phase 5: Audio Lifecycle, Sync Engine & File Uploads** - audio_recordings created at start (not stop), version-aware sync with conflict records, two-phase metadata-then-file uploads via tus with separate queues, and a minimal conflict UI
- [ ] **Phase 6: Concerns Triage & Demo-Ready Gate** - Real-device background-audio QA on iOS and a non-Pixel Android, RLS rewrite + composite index + advisor in CI, and a coordinate-convention backfill so legacy `(50,50)` placeholder pins don't render in the wrong spot

## Phase Details

### Phase 1: Foundations & Spikes
**Goal**: Settle the load-bearing coordinate model, ship the typed outbox skeleton, and prove the two riskiest mobile bets (gesture overlay on react-native-pdf; tus + RN + Supabase end-to-end) on real hardware — before any pin or upload code is written on top of them. Also visually confirm the legacy PDF preview still works in a real browser before we delete that page in Phase 2.
**Depends on**: Nothing (first phase)
**Requirements**: FND-01, FND-02, FND-03, FND-04, CONC-01
**Success Criteria** (what must be TRUE):
  1. The user can place a pin on web, open the same walkthrough on mobile, and see the pin in the same spot on the page (within half a percent of page width) — proving the shared coordinate math works on both platforms.
  2. On a real iPhone *and* a real Android phone, the user can tap on a PDF page and see a pin land exactly where their finger touched, and pinch-zoom or pan without accidentally dropping a pin.
  3. The user can start uploading a roughly 10-megabyte photo from the phone, force-kill the app mid-upload, reopen, and see the upload pick up where it left off rather than starting over.
  4. The user opens the existing legacy walkthrough detail page in a real browser and visually confirms the PDF preview renders (so the Phase 2 swap is replacing something that worked, not papering over an existing bug).
**Plans**: 6 plans

Plans:
- [ ] 01-01-coords-contract-PLAN.md - FND-01: pure-TS rotation-aware px<->canonical helpers + Node x/y -> pageIndex/xPct/yPct swap
- [ ] 01-02-outbox-contract-PLAN.md - FND-02: 32-variant typed outbox discriminated union with assertNever exhaustiveness
- [ ] 01-03-expo-prebuild-PLAN.md - FND-03/04 prerequisite: install 6 mobile deps, register 3 config plugins, npx expo prebuild --clean (autonomous: false; iOS build path + Android device decision)
- [ ] 01-04-conc-01-legacy-screenshot-PLAN.md - CONC-01: Chrome screenshot of legacy /walkthroughs/[id] PDF preview (autonomous: false)
- [ ] 01-05-spike-fnd-03-gesture-overlay-PLAN.md - FND-03: hardware spike of transparent gesture overlay on react-native-pdf (autonomous: false)
- [ ] 01-06-spike-fnd-04-tus-resumable-PLAN.md - FND-04: hardware spike of tus-js-client + custom SqliteUrlStorage resumable upload (autonomous: false)

### Phase 2: Web Viewer Shell + Format Support
**Goal**: Replace the form-style walkthrough detail page with the real full-screen viewer the user actually demos: top bar, left rail of floors, floating toolbar, zoom controls, continuous-scroll page-by-page rendering, auto-save with a "saved Xm ago" indicator, and full upload-format support (PDF single + multi-page, PNG, JPG/JPEG, HEIC) with originals preserved and SVG cleanly rejected.
**Depends on**: Phase 1
**Requirements**: VIEW-01, VIEW-02, VIEW-03, VIEW-04, VIEW-05, VIEW-06, VIEW-07, VIEW-08, VIEW-09, FMT-01, FMT-02, FMT-03, FMT-04, FMT-05, SAVE-01, SAVE-02
**Success Criteria** (what must be TRUE):
  1. The user opens a walkthrough and sees a full-screen viewer (top bar with title and recording dot, left rail of floors with thumbnails, floating toolbar, zoom controls) instead of the old form-style page.
  2. The user can upload a multi-page PDF, a PNG, a JPG, or an iPhone HEIC photo and see it render correctly in the viewer; each PDF page shows up as its own "floor" in the left rail.
  3. The user can scroll continuously through every page of a PDF, click any thumbnail in the left rail to jump to that floor, and use the zoom controls (plus, minus, fit-page, fit-width) without the page jumping or breaking.
  4. The user uploads an SVG and gets a clear rejection message rather than a broken viewer; the original uploaded file (PDF, PNG, JPG, or HEIC) stays exactly as uploaded in storage.
  5. The user makes a change in the viewer (e.g. renames the walkthrough), sees the "saved Xm ago" indicator update, refreshes the page, and the change is still there — without ever clicking a Save button.
**Plans**: 5 plans
**UI hint**: yes

Plans:
- [ ] 02-PLAN-01-foundations-heic-schema.md — Wave 1: HEIC schema migration + shared types + globals.css + next.config + react-pdf/heic-decode deps + pdf-worker postinstall (FMT-02 schema half, VIEW-05/07 prerequisites)
- [ ] 02-PLAN-02-upload-pipeline-rebuild.md — Wave 2: signed-URL upload-flow + 3 new Server Actions (CONC-01 root-cause fix) + dropzone/progress/banner/overlay + Home tab content + page.tsx rewrite (FMT-01/02/04/05, VIEW-01 home)
- [ ] 02-PLAN-03-tab-shell.md — Wave 2: Drawboard-style tab shell + restore prompt + avatar menu + layout.tsx async wrap (D-01..04 user decisions)
- [ ] 02-PLAN-04-viewer-shell-renderers.md — Wave 3: WalkthroughViewer + top bar + inline title + saved indicator + share modal + floor rail + toolbar + zoom + PDF/image/HEIC renderers + walkthroughs/[id]/page.tsx rewrite (VIEW-01..09, SAVE-01/02, FMT-03)
- [ ] 02-PLAN-05-acceptance-verification.md — Wave 4: HEIC bundle-split check + 12 CONTEXT.md ACs + traceability + 02-VERIFICATION.md (autonomous: false — manual visual smoke required)

### Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer
**Goal**: Make the viewer interactive: tap-to-place pins at exact coordinates, drag them with the label and any open popup following, click to open a popup with editable title and conditional media/audio/notes sections, single-popup-by-default with shift+click for multi, click-empty-canvas to close all popups, an expand-to-sidebar / collapse-back flow, draft persistence so accidental closes never lose typed work, and a separate global notes drawer.
**Depends on**: Phase 2
**Requirements**: PIN-01, PIN-02, PIN-03, PIN-04, PIN-05, PIN-06, PIN-07, PIN-08, PIN-09, POP-01, POP-02, POP-03, POP-04, POP-05, POP-06, POP-07, POP-08, NOTE-01, NOTE-02
**Success Criteria** (what must be TRUE):
  1. With the place-node tool active, the user taps anywhere on a page and a pin appears exactly at the tap location with a label below it; tapping a different pin closes the previous popup; shift-clicking a pin opens its popup without closing others.
  2. The user can drag a pin to a new spot, and the pin's label and any open popup follow the drag continuously without lag or jumping.
  3. The user clicks a pin, sees a popup with an editable title plus only the sections that have content (media, audio, notes), edits the title, accidentally clicks empty canvas, reopens the pin, and the edit they were typing is still there as a draft.
  4. The user clicks the expand button (⤢) on a popup and the same pin's data slides into a roomier right sidebar; clicking the collapse button (⇲) on the sidebar puts the popup back at the pin; clicking the sidebar's close button does *not* auto-reopen the popup.
  5. The user clicks the notes tool in the toolbar and a global notes drawer slides in from the right (separate from the per-pin sidebar); they can type plain notes that save to the walkthrough without a Save button.
**Plans**: 9 plans
**UI hint**: yes

Plans:
- [x] 03-01-PLAN.md — Wave 1: Phase 3 schema migration (page_index/x_pct/y_pct, media_assets.kind audio, create_node_with_auto_name RPC) + MediaKind extension + supabase db push (DONE 2026-04-28)
- [x] 03-02-PLAN.md — Wave 2: Install TipTap + Floating UI; light-surface tokens in globals.css; Phase 2 sweeps (banner removal D-11, ZoomControls typecheck D-46, usePanDrag widening D-45, Sheets rename D-40) (DONE 2026-04-28)
- [x] 03-03-PLAN.md — Wave 2: 9 new Server Actions in actions.ts (createNodeAction, updateNodeAction, deleteNodeAction, upsertNodeNotesAction, upsertWalkthroughNotesAction, createSignedUploadUrlForPinMediaAction, attachMediaAction/attachAudioAction, deleteMediaAction/deleteAudioAction); walkthroughs.ts data layer extension; pin-media.ts + pin-audio.ts upload helpers
- [x] 03-04-PLAN.md — Wave 3: pin-layer module — pin-coords, pin-state reducer, pin-drag (Pointer Events), Pin component, PinOverlay, PinLayer mount inside zoomLayer (PIN-01..03, PIN-05, PIN-07, PIN-08) (DONE 2026-04-28)
- [x] 03-05-PLAN.md — Wave 4: Popup with Floating UI auto-flip + arrow + portal; popup-header (editable title, ⤢, ×); popup-drag (200px clamp); pin-hover-tooltip (300ms); pin-draft-persistence (localStorage) (PIN-04, PIN-06, PIN-09, POP-01, POP-06, POP-07, POP-08) (DONE 2026-04-28)
- [x] 03-06-PLAN.md — Wave 5: Smart-delete dialog (eraser tool + keyboard Delete/Backspace; verbatim copy; backdrop disabled; cascade via deleteNodeAction) (DONE 2026-04-28)
- [x] 03-07-PLAN.md — Wave 6: TipTap editor (compact + full toolbars); per-pin notes in popup + sidebar; PinSidebar slide-in (380px); NotesDrawer slide-in (360px); sidebar↔drawer mutex (POP-02 partial, POP-03, POP-04, POP-05, NOTE-01, NOTE-02) (DONE 2026-04-28)
- [x] 03-08-PLAN.md — Wave 7: Add media (multi-file picker → uploadPinMedia → carousel); Add audio modal (record now + upload mp3 + greyed link-master); audio-recorder.ts; media-carousel + audio-carousel (POP-02 fully) (DONE 2026-04-28)
- [x] 03-09-PLAN.md — Wave 8: Verification (21 ACs from CONTEXT.md + traceability table for 19 reqs + boundary audit + manual checkpoint) → 03-VERIFICATION.md (automated gates G1–G6 PASS at Phase 03 close 2026-04-28; formal manual checkpoint walk in 03-VERIFICATION-WALK.md was authored but not exhaustively executed — user confirmed functional behavior during 03.5-09a..09m polish work; see 03-RECONCILIATION.md DONE_WITH_CONCERNS)

### Phase 3.5: Notes Editor + Popup Polish (INSERTED)
**Goal**: Land the rich notes editor and the popup-polish work the user discovered while exercising Phase 3 — TipTap marks (bold/italic/underline/strikethrough/highlight), bullet/numbered/checklist lists, rich tables with a contextual toolbar loadout, block-level resizable images, inline video, drawing via `radans/tiptap-drawio-extension` behind a feature flag with a custom-canvas pen/highlighter/eraser fallback, and a default popup that opens as stage-2 of `popup-mockup-B.html` (compact card, no forced title, grows section-by-section). Lock the final web shape *before* mobile parity in Phase 4 so mobile mirrors a stable target.
**Depends on**: Phase 3
**Requirements**: TBD (carried from Phase 3 polish backlog + new NOTE/POP requirements added during planning)
**Success Criteria** (what must be TRUE):
  1. The user clicks a pin and sees the new compact popup (title input + 4-icon row: notes / audio / media / delete) with no forced title; empty title falls back to the auto-name (e.g. "Node 7"); sections appear only as content is added.
  2. In notes (popup or sidebar or drawer), the user can apply bold, italic, underline, strikethrough, and a real text highlight; create bullet lists, numbered lists with style variants (1, A, a, I, i), and interactive checklists; insert and edit a table; the toolbar swaps to a Table loadout when the cursor enters a cell.
  3. The user can paste, drop, or upload an image into notes and see it render as a block-level resizable image (no inline emoji-sized variant); inline video plays back on web.
  4. The user opens the drawing tool and either draws via the diagrams.net embed (when the extension flag is on) or via the custom canvas pen/highlighter/eraser fallback; the highlighter is also available on the canvas as a low-opacity pen stroke.
  5. The 17 outstanding manual UI checkpoints from `.planning/phases/03-web-pin-layer-popup-sidebar-notes-drawer/03-VERIFICATION.md` are walked and signed off as part of this phase, and the diagnostic `console.log` seams ([pin:*], [popup:*], [diag:*], [notes:*], [tiptap:*]) are stripped at phase close.

**Plans**: 11 plans
**UI hint**: yes

Plans:
- [x] 03.5-01-sidebar-restoration-PLAN.md — Wave 1: Restore per-node sidebar (D-21..D-25); re-wire popup ⤢ to expand-to-sidebar; sidebar↔drawer mutex tests; D-24 × reopens popup
- [x] 03.5-02-tiptap-extensions-PLAN.md — Wave 2: Install + wire TipTap Highlight, Underline, TaskList, TaskItem, TableKit, CustomBulletList/OrderedList listStyle (D-04..D-09)
- [x] 03.5-03-toolbar-loadouts-PLAN.md — Wave 3: Loadout-aware toolbar (Default/Table/Draw); auto-swap on cell-enter; Done returns; reducer TOOLBAR_LOADOUT_SET / DONE (D-11)
- [x] 03.5-04-block-images-PLAN.md — Wave 4: Block-level resizable images via ResizableImage NodeView (TipTap 3.22 native); strict widthPct sizing model; FileHandler paste/drop; drawer image button hidden (D-14, D-15, A1)
- [x] 03.5-05-inline-video-PLAN.md — Wave 5: Inline video URL embed via @tiptap/extension-youtube; toolbar URL prompt; responsive iframe CSS (D-10)
- [x] 03.5-06-compact-popup-PLAN.md — Wave 5: Three-stage popup rendering — compact-mid (stage 2) is the new D-01 default; computeStage helper; PopupIconRow; section-by-section reveal (D-01, D-02, D-03)
- [x] 03.5-07-drawing-canvas-PLAN.md — Wave 6: Custom drawing canvas TipTap NodeView; pen/highlighter/eraser; color picker + opacity slider; raster bake-in to dataURL; DoS gates (D-13, D-16b, D-17)
- [x] 03.5-08-drawio-flag-spike-PLAN.md — Wave 6: Gated dynamic-import wrapper for radans/tiptap-drawio-extension (NEXT_PUBLIC_ENABLE_DRAWIO=1); spike-and-bail (D-12)
- [x] 03.5-09-phase03-checkpoint-walk-PLAN.md — Wave 8: Author 17-checkpoint walk script + execute against assembled Phase 03.5 surface (walked informally during 09a..09m polish; 13 fix-patch commits shipped — pin-sidebar viewport binding, captured_at_ms bigint, audio mic-meter, Floating UI flip, tabbed popup stage-3, lightbox, audio scrubber, upload retry, in-carousel synthetic slides) (D-18)
- [x] 03.5-10-strip-diagnostic-logs-PLAN.md — Wave 9: Strip diagnostic console.log seams + allocation blocks at phase close (D-19)
- [x] 03.5-11-combined-reconciliation-PLAN.md — Wave 9: Combined Phase 03 + Phase 03.5 reconciliation (D-20); STATE + ROADMAP advance past Phase 03.5

### Phase 4: Mobile Canvas & Pin Parity
**Goal**: Replace the placeholder mobile canvas with the real one — render the active floor (PDF page or image) using native rendering, support pinch + pan + tap-to-place at exact page coordinates using the same shared coordinate math as web, and reach pin/popup behavior parity (drag, click-to-popup, multi-popup equivalent, click-empty-closes, conditional media/audio/notes sections sized for touch).
**Depends on**: Phase 1 (gesture-overlay spike must be green); can run in parallel with Phase 3
**Requirements**: MOB-01, MOB-02, MOB-03, MOB-04, MOB-05
**Success Criteria** (what must be TRUE):
  1. The user opens a PDF or image walkthrough on the phone and sees the actual floor plan rendered on the capture screen, not a gray placeholder.
  2. The user taps anywhere on the floor and a pin lands exactly where they touched (no more drift to the bottom-right corner from the legacy `(50,50)` placeholder).
  3. The user can pinch-zoom into a corner of the floor, pan around with one finger, and place a pin — without the pinch accidentally placing pins or the tap accidentally panning.
  4. The user can drag a placed pin, tap it to open a popup with the same media/audio/notes sections seen on web (sized for touch), and use the equivalent of click-empty-closes to dismiss popups.

**Plans**: TBD
**UI hint**: yes

### Phase 5: Audio Lifecycle, Sync Engine & File Uploads
**Goal**: Wire continuous master audio into a real lifecycle (recordings row created at start with `ended_at = null`; updated at stop; per-node `audio_ranges` linking to the recording; SQLite heartbeat so a crashed mid-walk recording can be recovered on next launch), upgrade the offline outbox to version-aware upserts that create `sync_conflicts` rows instead of silently overwriting, ship a Postgres trigger as the safety net, and route photo / video / master-audio file uploads through tus-js-client on a *separate* queue from metadata so a 50 MB video never blocks cheap row syncs. Includes a minimal "pick local or remote" conflict UI and a small "Uploading X of Y" progress banner on mobile.
**Depends on**: Phase 4 (mobile capture must be flowing real data); Phase 1 (typed outbox + tus spike)
**Requirements**: AUD-01, AUD-02, AUD-03, AUD-04, AUD-05, AUD-06, SYNC-01, SYNC-02, SYNC-03, SYNC-04, SYNC-05, SYNC-06, SYNC-07, SYNC-08, SYNC-09
**Success Criteria** (what must be TRUE):
  1. The user taps "Start walkthrough", places several pins during the walk, taps "Stop", and afterwards sees one master recording with the right start time and duration, plus one audio segment per pin pointing into that recording — including if the app is force-killed in the middle of the walk (the user is prompted to recover the interrupted session on next launch).
  2. The user edits the same node on web and on offline mobile, the mobile device reconnects, and instead of one edit silently overwriting the other, the user sees a simple "two versions exist, pick one" prompt and can choose which one wins.
  3. The user captures a photo or short video on the phone while offline; when the phone reconnects, a small "Uploading 3 of 12" banner appears, files upload in chunks, a force-kill mid-upload picks up where it left off (not back at zero), and the rest of the metadata syncs without waiting for the big video to finish.
  4. AUD-05 / AUD-06 only: the user records continuously for 30 minutes on a real iPhone with the screen locked (including an interrupting phone call), and on a non-Pixel Android with the screen off, and the resulting audio file's duration matches wall-clock within roughly 10 seconds. (Real-device QA is fully owned by Phase 6 below; this phase plumbs the data path that Phase 6 then hardens.)
**Plans**: TBD
**UI hint**: yes

### Phase 6: Concerns Triage & Demo-Ready Gate
**Goal**: Final hardening before the user demos: run the real-device background-audio tests on iOS and a non-Pixel Android (the tests called out in AUD-05 / AUD-06 are owned here, with `Info.plist` and `AndroidManifest.xml` snapshotted into git), rewrite the shared-walkthrough RLS policies to wrap `auth.uid()` / `auth.jwt()` in `(select ...)` plus add a covering composite index, run Supabase advisor in CI to prove zero security warnings, and ship the schema migration that backfills `version = 1` and zeroes out any legacy `(50,50)` pins so the new coordinate convention doesn't render them in misleading places.
**Depends on**: Phase 5
**Requirements**: CONC-02, CONC-03, CONC-04
**Success Criteria** (what must be TRUE):
  1. On a real iPhone, the user records continuously for at least 30 minutes with the screen locked, takes an interrupting phone call mid-recording, taps Stop, and the resulting audio file is intact and roughly the right duration.
  2. On a real non-Pixel Android phone (Samsung or Xiaomi), the user records for at least 30 minutes with the screen off, returns, taps Stop, and the audio duration matches wall-clock within about 10 seconds.
  3. The Supabase advisor runs as part of CI and reports zero security warnings on the rewritten shared-walkthrough policies; listing many walkthroughs is noticeably faster than before, with no sluggishness as the database grows.
  4. After the milestone migration runs, no walkthrough in the database shows a stray pin floating at the bottom-right corner of a page from the old `(50,50)` placeholder behavior — and every existing row that gained a `version` column has `version = 1` so future edits sync cleanly.
**Plans**: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6. Phases 2/3 (web) and Phase 4 (mobile) can parallelize once Phase 1 locks; Phase 5 waits for Phase 4 because the sync engine and audio lifecycle become urgent only when real captures are flowing; Phase 6 is the final gate.

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundations & Spikes | 0/TBD | Not started | - |
| 2. Web Viewer Shell + Format Support | 0/5 | Planned | - |
| 3. Web Pin Layer, Popup, Sidebar & Notes Drawer | 9/9 | Complete | 2026-04-30 |
| 3.5. Notes Editor + Popup Polish (INSERTED) | 11/11 | Complete | 2026-04-30 |
| 4. Mobile Canvas & Pin Parity | 0/TBD | Not started | - |
| 5. Audio Lifecycle, Sync Engine & File Uploads | 0/TBD | Not started | - |
| 6. Concerns Triage & Demo-Ready Gate | 0/TBD | Not started | - |

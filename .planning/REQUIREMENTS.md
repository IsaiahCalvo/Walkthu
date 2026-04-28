# Requirements: Walkthrough

**Defined:** 2026-04-25
**Core Value:** The user can stand in a building, drop a pin on a floor plan
exactly where they are looking, and have audio + media + notes attached to that
exact spot — without breaking the live conversation and without needing perfect
connectivity.

## v1 Requirements

Requirements for this milestone. Each maps to a roadmap phase. All are
**Active hypotheses** until shipped and validated against real walkthroughs.

### Foundations (cross-cutting)

- [ ] **FND-01**: Pin coordinates persist as `{ pageIndex, xPct, yPct }` in
  shared math (`packages/shared/src/coords.ts`) so web and mobile produce
  identical positions for the same pin.
- [ ] **FND-02**: A typed outbox (`packages/shared/src/outbox.ts`) describes
  every offline mutation by entity, payload shape, and version field.
- [ ] **FND-03**: Mobile real-device spike confirms a transparent gesture
  overlay on top of `react-native-pdf` captures pixel-precise tap coordinates
  and composes pinch + pan via `Gesture.Race()`.
- [ ] **FND-04**: Mobile real-device spike confirms `tus-js-client` uploads a
  ~10 MB photo end-to-end to Supabase Storage and resumes after a force-kill
  using a SQLite-backed url storage.

### Web viewer (replaces the form-style detail page)

- [ ] **VIEW-01**: Walkthrough detail route renders a full-screen viewer
  instead of the existing form layout.
- [ ] **VIEW-02**: Top bar shows walkthrough title, meta line (page count, node
  count, "saved Xm ago"), recording-status indicator, share button, done button.
- [ ] **VIEW-03**: Left rail lists every page of the floor plan / image
  upload, each as a "floor" with a thumbnail and node count, click-to-jump.
- [ ] **VIEW-04**: Center canvas is continuous scroll, page-by-page, in
  document order.
- [ ] **VIEW-05**: PDFs render natively via `react-pdf` with no SSR errors and
  no Turbopack worker errors.
- [ ] **VIEW-06**: Image uploads (PNG, JPG/JPEG) render directly as a single
  page each.
- [ ] **VIEW-07**: HEIC uploads render correctly on the web viewer (lazy
  decode, no main-bundle impact).
- [ ] **VIEW-08**: Floating side toolbar contains: select / pan, place node,
  notes, pen, highlighter, photo, video. Pen and highlighter buttons exist and
  toggle state but drawing logic is stubbed for this milestone.
- [ ] **VIEW-09**: Zoom controls support `+`, `-`, fit-page, and fit-width.

### Web pin layer

- [x] **PIN-01**: With the place-node tool active, tapping a page drops a pin
  at the exact tap coordinates and saves them as `{ pageIndex, xPct, yPct }`.
- [ ] **PIN-02**: Pins render as a small circle with blue border, white fill,
  and a label below them. Active pins fill with blue.
- [x] **PIN-03**: Pins are draggable; the label and any open popup track the
  drag continuously.
- [ ] **PIN-04**: Clicking a pin opens its popup anchored next to the pin.
- [ ] **PIN-05**: Single-popup behavior is the default — clicking a different
  pin closes any other open popup.
- [ ] **PIN-06**: Shift + click on a pin opens its popup without closing other
  open popups (multi-popup mode).
- [ ] **PIN-07**: Clicking on empty canvas (not on a pin, popup, toolbar,
  sidebar, or drawer) closes all open popups.
- [ ] **PIN-08**: Clicking an already-open pin closes its popup.
- [x] **PIN-09**: Hovering a pin shows a small tooltip preview with title and
  media count (web only).

### Web popup + sidebar

- [x] **POP-01**: Popup header has an editable title input that auto-saves on
  blur.
- [x] **POP-02**: Popup body shows three conditional sections in order:
  media (photo/video thumbnails), audio (segment scrubber), notes (text).
  A section is shown only when it has content.
- [ ] **POP-03**: Popup header has an expand-to-sidebar button (`⤢`) that
  closes the popup and slides in the right sidebar with the same node's
  data, larger and roomier.
- [ ] **POP-04**: Sidebar header has a collapse-to-popup button (`⇲`) that
  closes the sidebar and re-opens the popup at the pin location.
- [ ] **POP-05**: Sidebar has its own close button. Closing the sidebar does
  not auto-reopen the popup.
- [ ] **POP-06**: Popups are draggable from the header so the user can move
  them off content they cover.
- [ ] **POP-07**: Popups stay on screen when near edges (auto-flip / shift via
  Floating UI middleware).
- [ ] **POP-08**: Popup edits draft-persist locally so accidental close does
  not lose unsaved work.

### Web notes drawer

- [ ] **NOTE-01**: The notes tool in the toolbar opens a global notes drawer
  from the right side, separate from the per-pin sidebar.
- [x] **NOTE-02**: Notes drawer supports plain typing and saves to the
  walkthrough record. Stylus / freehand drawing is deferred.

### Auto-save + status

- [ ] **SAVE-01**: All edits auto-save without a manual save button.
- [ ] **SAVE-02**: Top-bar meta shows a relative-time "saved Xm ago"
  indicator that updates after each save.

### Format support (upload pipeline)

- [ ] **FMT-01**: Upload accepts PDF (single or multi-page).
- [ ] **FMT-02**: Upload accepts PNG, JPG / JPEG, and HEIC.
- [ ] **FMT-03**: Multi-page PDFs map to multi-floor walkthroughs (one PDF
  page = one floor in the left rail).
- [ ] **FMT-04**: The original uploaded file is preserved unchanged in
  Supabase Storage as the source of truth.
- [ ] **FMT-05**: SVG is **not** accepted in this milestone (rejected at
  upload with a clear message).

### Mobile canvas (parity with web)

- [ ] **MOB-01**: Mobile capture screen renders the active floor asset using
  native PDF (PDFs) or native image (PNG / JPG / HEIC).
- [ ] **MOB-02**: Tapping the canvas places a node at exact tap coordinates
  using shared `pxToPagePercent` math (replaces the current fixed `(50,50)`).
- [ ] **MOB-03**: Pinch-zoom and pan work on the canvas, composed with
  tap-to-place via `Gesture.Race()` (no mis-fires).
- [ ] **MOB-04**: Pins on mobile drag, click-to-popup, shift-equivalent
  multi-select, and click-empty-closes match web behavior.
- [ ] **MOB-05**: Mobile pin popup shows the same conditional media / audio
  / notes sections as web, scaled for touch targets.

### Audio lifecycle (master recording → nodes)

- [ ] **AUD-01**: Tapping "Start walkthrough" creates an `audio_recordings`
  row immediately with `started_at` set and `ended_at = null`.
- [ ] **AUD-02**: Stopping the recording updates that same row with
  `ended_at` and `duration_ms`.
- [ ] **AUD-03**: A SQLite recording-state heartbeat survives an app crash
  and prompts the user to recover an interrupted session on next launch.
- [ ] **AUD-04**: Each node's audio segment is persisted as an `audio_ranges`
  row referencing the recording id, with start_ms / end_ms.
- [ ] **AUD-05**: Background recording works on iOS for at least 30 minutes
  with the screen locked, including surviving an interrupting phone call.
- [ ] **AUD-06**: Background recording works on a non-Pixel Android device
  (Samsung or Xiaomi) for at least 30 minutes with the screen off; resulting
  m4a duration matches wall-clock within ±10 seconds.

### Sync engine (offline → cloud)

- [ ] **SYNC-01**: Every offline mutation enters the typed outbox with a
  monotonic `version` field.
- [ ] **SYNC-02**: Sync upserts use a version-aware conditional update; on
  version mismatch a row is written to `sync_conflicts` instead of silently
  overwriting.
- [ ] **SYNC-03**: A Postgres trigger guards against direct writes that
  bypass the version check (safety net).
- [ ] **SYNC-04**: Photos, videos, and master audio files upload via
  `tus-js-client` with 6 MB chunks against Supabase's
  `/upload/resumable` endpoint.
- [ ] **SYNC-05**: A force-killed upload resumes from where it stopped after
  the app restarts (custom SQLite `urlStorage`).
- [ ] **SYNC-06**: File uploads run in a queue separate from metadata sync,
  so a 50 MB video upload never blocks cheap row upserts.
- [ ] **SYNC-07**: Two-phase enqueue: metadata row syncs first; then the
  associated file syncs against that row.
- [ ] **SYNC-08**: A minimal conflict UI exists: when `sync_conflicts` rows
  appear for a walkthrough, the user can pick local or remote per conflict.
- [ ] **SYNC-09**: A small "Uploading X of Y" progress banner appears on
  mobile while the file queue is non-empty.

### Concerns triage (clears the high-priority items in CONCERNS.md)

- [ ] **CONC-01**: The existing PDF preview fix on the legacy detail page is
  visually confirmed in a real browser before that page is replaced.
- [ ] **CONC-02**: Supabase RLS policies for shared walkthroughs are
  rewritten to wrap `auth.uid()` and `auth.jwt()` in `(select ...)` and a
  composite index covers the lookup pattern.
- [ ] **CONC-03**: Supabase advisor runs in CI and reports zero security
  warnings for shared-walkthrough policies after the rewrite.
- [ ] **CONC-04**: A schema migration sets `version = 1` for every existing
  row that gains a `version` column, and any existing nodes still pinned
  at fixed `(50, 50)` are zeroed out so they don't render in a misleading
  spot under the new coordinate convention.

## v2 Requirements

Acknowledged for the next milestone but not in this roadmap.

### Drawing primitives

- **DRAW-01**: Pen tool actually draws strokes on the canvas; strokes persist
  per page.
- **DRAW-02**: Highlighter tool draws translucent strokes; strokes persist.
- **DRAW-03**: Pen / highlighter strokes round-trip to mobile and back.

### Stylus + freehand notes

- **STYL-01**: Notes drawer accepts stylus input alongside typing, with
  auto-detect.
- **STYL-02**: User can select drawn strokes and link them to a node.

### Read-only viewer share polish

- **SHARE-01**: Public share links with explicit expiry.
- **SHARE-02**: Optional viewer access logs.

### Sync polish

- **SYNCV2-01**: Periodic background sync (e.g. every 5 minutes when online)
  in addition to on-demand.
- **SYNCV2-02**: Exponential-backoff retry on file uploads.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Stripe / billing / subscriptions | Original spec explicitly says do not implement |
| Transcription pipeline | Phase 2 in original spec; not this milestone |
| Action items extraction | Phase 2 in original spec |
| Playback timeline (synced audio + nodes + transcript scrubbing) | Phase 3 in original spec |
| Movement tracking (accelerometer / gyroscope / compass) | Phase 3 in original spec |
| Templates with custom node types and icons | Phase 4 in original spec |
| Smart linking / AI enhancements | Phase 4 in original spec |
| SVG floor plan input | Defer until a real user asks |
| Standalone PDF rasterization pipeline | Superseded by native-PDF-on-both decision |
| Public sign-up / multi-tenant polish | Internal use only this milestone |
| Real-time collaborative editing / presence | Out of scope for an offline-first single-user-at-a-time tool |
| 3D / BIM model views | Out of product scope |
| Voice commands during capture | Friction risk during live conversation |

## Traceability

Updated during roadmap creation 2026-04-25.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FND-01 | Phase 1 | Pending |
| FND-02 | Phase 1 | Pending |
| FND-03 | Phase 1 | Pending |
| FND-04 | Phase 1 | Pending |
| VIEW-01 | Phase 2 | Pending |
| VIEW-02 | Phase 2 | Pending |
| VIEW-03 | Phase 2 | Pending |
| VIEW-04 | Phase 2 | Pending |
| VIEW-05 | Phase 2 | Pending |
| VIEW-06 | Phase 2 | Pending |
| VIEW-07 | Phase 2 | Pending |
| VIEW-08 | Phase 2 | Pending |
| VIEW-09 | Phase 2 | Pending |
| PIN-01 | Phase 3 | Complete |
| PIN-02 | Phase 3 | Pending |
| PIN-03 | Phase 3 | Complete |
| PIN-04 | Phase 3 | Pending |
| PIN-05 | Phase 3 | Pending |
| PIN-06 | Phase 3 | Pending |
| PIN-07 | Phase 3 | Pending |
| PIN-08 | Phase 3 | Pending |
| PIN-09 | Phase 3 | Complete |
| POP-01 | Phase 3 | Complete |
| POP-02 | Phase 3 | Complete |
| POP-03 | Phase 3 | Pending |
| POP-04 | Phase 3 | Pending |
| POP-05 | Phase 3 | Pending |
| POP-06 | Phase 3 | Pending |
| POP-07 | Phase 3 | Pending |
| POP-08 | Phase 3 | Pending |
| NOTE-01 | Phase 3 | Pending |
| NOTE-02 | Phase 3 | Complete |
| SAVE-01 | Phase 2 | Pending |
| SAVE-02 | Phase 2 | Pending |
| FMT-01 | Phase 2 | Pending |
| FMT-02 | Phase 2 | Pending |
| FMT-03 | Phase 2 | Pending |
| FMT-04 | Phase 2 | Pending |
| FMT-05 | Phase 2 | Pending |
| MOB-01 | Phase 4 | Pending |
| MOB-02 | Phase 4 | Pending |
| MOB-03 | Phase 4 | Pending |
| MOB-04 | Phase 4 | Pending |
| MOB-05 | Phase 4 | Pending |
| AUD-01 | Phase 5 | Pending |
| AUD-02 | Phase 5 | Pending |
| AUD-03 | Phase 5 | Pending |
| AUD-04 | Phase 5 | Pending |
| AUD-05 | Phase 6 | Pending |
| AUD-06 | Phase 6 | Pending |
| SYNC-01 | Phase 5 | Pending |
| SYNC-02 | Phase 5 | Pending |
| SYNC-03 | Phase 5 | Pending |
| SYNC-04 | Phase 5 | Pending |
| SYNC-05 | Phase 5 | Pending |
| SYNC-06 | Phase 5 | Pending |
| SYNC-07 | Phase 5 | Pending |
| SYNC-08 | Phase 5 | Pending |
| SYNC-09 | Phase 5 | Pending |
| CONC-01 | Phase 1 | Pending |
| CONC-02 | Phase 6 | Pending |
| CONC-03 | Phase 6 | Pending |
| CONC-04 | Phase 6 | Pending |

**Coverage:**
- v1 requirements: 63 total
- Mapped to phases: 63 ✓
- Unmapped: 0 ✓

**Mapping notes:**
- AUD-05 and AUD-06 are the *real-device* background-recording proofs; they live in Phase 6 (the demo-ready gate) because real-device QA is the load-bearing work. The audio data plumbing they exercise (recording lifecycle, heartbeat, audio_ranges) is built in Phase 5 (AUD-01..04). Phase 5's success criterion #4 acknowledges this hand-off so the dependency is explicit.
- CONC-01 (visually confirm legacy PDF preview) lives in Phase 1 because it must happen *before* Phase 2 deletes the legacy detail page — once the page is gone, the verification target is gone too.
- SAVE-01 / SAVE-02 (auto-save + "saved Xm ago") live in Phase 2 because the top-bar meta and the viewer-wide save semantics are part of the shell, not the per-pin popup work in Phase 3.

---
*Requirements defined: 2026-04-25*
*Last updated: 2026-04-25 — roadmap traceability filled in (63/63 mapped across 6 phases)*

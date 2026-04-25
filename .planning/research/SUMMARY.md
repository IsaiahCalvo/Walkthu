# Project Research Summary

**Project:** Walkthrough — mobile-first walkthrough capture (web viewer + offline-first React Native field app)
**Domain:** Spatial/PDF annotation + continuous field-audio + offline-first sync (brownfield, milestone 2)
**Researched:** 2026-04-25
**Confidence:** HIGH overall (Context7-verified library docs, GitHub issues, Supabase official docs, plus existing codebase artifacts in `.planning/codebase/`). MEDIUM on two technical spikes called out below.

## Executive Summary

This milestone replaces the existing form-style walkthrough detail page with a real, full-screen viewer that natively renders PDFs, PNG/JPG/HEIC images, and overlays a pin/popup/notes/drawing layer — on both web (`react-pdf` 10) and mobile (`react-native-pdf` 7). It also wires the existing master-audio capture into a real `audio_recordings` lifecycle, hardens the offline outbox into a version-aware sync engine with two-phase metadata + tus file uploads, and clears the highest-leverage CONCERNS.md items (RLS perf, signed URL TTL, background-audio validation). Every other Phase-2/3/4 idea from the original spec — transcription, action items, movement tracking, playback timeline, templates, billing — is explicitly out of scope.

The recommended approach is opinionated and load-bearing: store pin coordinates as **page-percent** (`{ pageIndex, xPct, yPct }` with `xPct, yPct ∈ [0,1]`) in `packages/shared/src/coords.ts`, render with **per-app** PDF surfaces (browser canvas vs native bridge can't share an implementation), composite pins + drawings with **react-konva + perfect-freehand** on web and **react-native-skia + perfect-freehand** on mobile, and route every local mutation through a typed outbox with a `version` field on every entity so sync can be conditional and create `sync_conflicts` rows instead of silently last-write-wins. File uploads go through **tus-js-client** at Supabase's `/upload/resumable` endpoint with a hardcoded 6 MB chunk size and a custom SQLite-backed `urlStorage` so cross-session resume works on RN (which lacks `localStorage`).

The biggest risks cluster in three places: (1) **react-native-pdf gestures** — its `onPageSingleTap` only emits a page number, so we need a transparent `react-native-gesture-handler` overlay on top of the native viewer to capture pixel-precise taps; this needs a real-device spike before we commit the rest of mobile to it. (2) **Background audio on real iOS/Android** — Expo Go disables many OS audio policies, so a 30-min screen-locked recording with a simulated phone call must pass on a real iPhone and a non-Pixel Android before declaring done; the app must heartbeat its recording state to SQLite so a session that the OS killed silently can be detected and recovered. (3) **Coordinate model + Next 16 SSR + RLS perf**: ship the page-percent helpers and round-trip tests *before* any pin is persisted, wrap `react-pdf` in `next/dynamic({ ssr: false })` inside a `'use client'` module that also sets `pdfjs.GlobalWorkerOptions.workerSrc` (Turbopack's `new URL(...)` form is broken — use the unpkg CDN form or a postinstall copy into `public/`), and rewrite RLS policies to wrap `auth.uid()` in `(select auth.uid())` so subqueries become InitPlan instead of per-row.

## Key Findings

### Recommended Stack

The stack is mostly already pinned by the brownfield (Next 16.2.4 + React 19, Expo SDK 55 + RN 0.85, Supabase, tus-js-client). New for this milestone is the rendering and drawing/pin layer, plus the gesture-handler overlay strategy on mobile. Versions were verified against the npm registry on 2026-04-25; `react-native-pdf 7.0.4` (released 2026-03-19) is required because it's the new-architecture rebuild and SDK 55 forces new-arch on.

**Core technologies:**
- **react-pdf 10.1.0** + **pdfjs-dist 5.6.205** — web PDF rendering (per-page canvas + overlay-friendly layout). Don't separately install `pdfjs-dist`; let react-pdf pin it.
- **react-native-pdf 7.0.4** + **react-native-blob-util 0.24.7** + **@config-plugins/react-native-pdf 13.0.0** — mobile native PDF rendering. Requires custom dev client; cannot run in Expo Go.
- **react-konva 19.2.3 / konva 10.2.5** (web) + **react-native-skia** (mobile) — pin layer + drawing layer compositing, both backed by **perfect-freehand 1.2.3** for stroke geometry so storage is point arrays not bitmaps.
- **expo-audio 55.0.14** with `enableBackgroundRecording: true` config-plugin — continuous master audio with iOS `UIBackgroundModes=["audio"]` and Android `foregroundServiceType="microphone"` injected at prebuild.
- **react-native-gesture-handler 2.31.1** + **react-native-reanimated 4.3.0** — pinch/pan/tap composition (`Gesture.Race()`, not `Simultaneous`) on a transparent overlay sized to the PDF surface, since react-native-pdf doesn't emit pixel-precise tap coords.
- **tus-js-client 4.3.1** — resumable uploads to Supabase Storage at `/upload/resumable` with hardcoded 6 MB chunks, `removeFingerprintOnSuccess: true`, plus a custom SQLite-backed `urlStorage` to make cross-session resume work on RN.
- **heic2any 0.0.4** (web, lazy-imported only when a HEIC is dropped) and **expo-image-manipulator 55.0.15** (mobile, JPEG-encode at capture) — HEIC support without forcing a 500KB-2.7MB WASM decoder into the main bundle.

**Coordinate model — the load-bearing decision:** persist pins as `{ pageIndex: number, xPct: 0..1, yPct: 0..1 }` against the source page geometry. Survives zoom, rotation, DPR, and is identical math on web and mobile. Never store pixels, never store viewport coords, never store PDF points (PDFs and images need one model and PDF points don't apply to images).

### Expected Features

The product's table-stakes are the same as every plan-pin competitor (OpenSpace, Fieldwire, Bluebeam, Procore, Punchlist): continuous-scroll multi-page PDFs, native rendering, zoom/pan, tap-to-place pin, drag-to-reposition, popup-on-click with content slots, single-popup default + multi via shift-click, click-empty closes popups, left thumbnail rail, auto-save with "saved Xm ago", and offline-first capture. The **differentiator** vs every competitor surveyed is **continuous master audio + per-pin audio-segment references** (`audio_ranges` linking a node to a `[start_ms, end_ms]` window of the master recording) — none of OpenSpace, Fieldwire, Bluebeam, Procore, CompanyCam, Drawboard PDF, Magicplan, or Punchlist ship this.

**Must have (table stakes for this milestone — failure if missing):**
- Full-screen viewer shell replacing the form-style detail page (web)
- Continuous-scroll multi-page PDF render via react-pdf (web)
- Native PDF + native single-page image (PNG/JPG/HEIC) render (web AND mobile)
- Tap-to-place pin at exact page-percent coords (replaces the current fixed `(50,50)`)
- Drag pin with label + popup following
- Click pin → popup (editable title, media slot, audio-segment slot, notes slot); single-popup default; shift-click multi; click-empty closes; popup ⤢ expand-to-sidebar / ⇲ collapse-back
- Top bar with title/meta/recording-dot/share/done; left rail with per-page thumbnails + node count + click-to-jump; floating side toolbar (select, place, notes, photo, video; pen + highlighter buttons present even if drawing logic stubbed); zoom +/-/fit
- Auto-save with "saved Xm ago" indicator (no manual save button)
- Mobile pan/zoom + pin/popup parity
- Persist `audio_recordings` row to remote (created at start, not stop — survives mid-walk crash)
- Sync engine: version-aware upsert + `sync_conflicts` row creation + two-phase file upload integration via tus
- Real-device QA on iPhone and Android for background audio
- RLS perf review for shared-walkthrough selects

**Should have (small effort, real polish — recommend adding this milestone):**
- Fit-to-width zoom preset alongside fit-page
- Hover-preview on pin (web, tooltip with title + media count)
- Undo (and redo if cheap) for: pin place, pin drag, pin delete — local stack, current session only
- Sync progress banner ("Uploading 3 of 12") — no ETA

**Defer to v1.x or later (explicitly out of scope this milestone):**
- Pen + highlighter actually drawing (toolbar buttons exist; storage and replay come later)
- Pin clustering, search, filter/sort, page rotation, EXIF GPS preservation
- Transcription (Phase 2), action items extraction (Phase 2), playback timeline (Phase 3), movement tracking (Phase 3), templates with custom node types (Phase 4), AI smart linking (Phase 4)
- Public share links (expiry/password/watermark/access logs) — internal use only
- Real-time collaborative editing, live cursor presence, 3D/BIM, voice commands, public sign-up/multi-tenant, Stripe — anti-features for this product

### Architecture Approach

The new code slots into the existing monorepo without reshaping it: `packages/shared` gains pure math (`coords.ts`, `pins.ts`, `outbox.ts` typed registry, extended `types.ts`), and each app gets its own per-app `PdfPageSurface`/`ImagePageSurface`/`PinLayer`/`PopupLayer` rendering components that share the *interface* (props in, dimension events out) but not the implementation — `react-pdf` browser canvas and `react-native-pdf` native bridge cannot share code. The shared package is a hard boundary: no React, no React Native, no DOM, no native modules — only types, math, and pure functions.

**Major components:**
1. **`packages/shared/src/coords.ts`** (NEW) — `pagePercentToPx`, `pxToPagePercent`, `clamp01`, rotation-aware. Round-trip + edge-case tests are the lock that says "the coordinate model is settled and pin sync may now be tested."
2. **`packages/shared/src/outbox.ts`** (NEW) — typed `OutboxOperation` union over `nodes | audio_recordings | audio_ranges | media_assets | notes`, each carrying `version: number` so sync can be conditional.
3. **`apps/web/src/components/viewer/`** (NEW dir) — `WalkthroughViewer`, `TopBar`, `FloorRail`, `FloatingToolbar`, `ZoomControls`, `ScrollCanvas`, `PdfPageSurface`, `ImagePageSurface`, `PinLayer`, `Pin`, `PopupLayer`, `Popup`, `ExpandedSidebar`. Server Components read; Server Actions mutate; client state is pure UI.
4. **`apps/mobile/src/features/capture/`** (UPDATE) — replace placeholder canvas with `PdfPageSurface` + `PanZoomCanvas` (gesture-handler wrapper sized to PDF rect that catches taps the native viewer doesn't expose pixel coords for) + `PinLayer` + `Pin` + `Popup`.
5. **`apps/mobile/src/sync/`** — `syncQueue.ts` upgraded to version-aware upsert + conflict creation; `resumableUpload.ts` implemented with tus-js-client; new `fileSync.ts` runs as a *separate* queue from metadata so a 50 MB video doesn't stall cheap row syncs.

Five architectural patterns underpin the whole design: typed outbox with versioned entities, version-aware upsert with explicit conflict creation, two-phase metadata-then-file sync with separate queues, continuous-scroll page rendering with overlay coordinate alignment, and per-app rendering primitives sharing one shared math module.

### Critical Pitfalls

1. **react-pdf SSR explodes the App Router page** — `'DOMMatrix is not defined'` / `'Promise.withResolvers is not a function'` if a Server Component imports `react-pdf` or a Client Component is hydrated without `next/dynamic({ ssr: false })`. Avoidance: single Client Component file with `'use client'`, imported via `next/dynamic({ ssr: false })`, with `pdfjs.GlobalWorkerOptions.workerSrc` set in the same module (use the unpkg CDN form or a postinstall copy into `public/` — Turbopack's `new URL(...)` form is broken per react-pdf #1856 / Next.js #66839).
2. **react-native-pdf only emits page-number on tap, not (x, y)** — naive use means you cannot place a pin at the tap position. Avoidance: render `<Pdf>` with internal gestures disabled and place a transparent `react-native-gesture-handler` overlay sized to the same rect; compose `Gesture.Pan()` and `Gesture.Pinch()` with `Gesture.Race()` (NOT `Simultaneous`) to disambiguate from tap-to-place. **This is the highest-risk technical spike** — do it on a real device before committing the rest of mobile to it.
3. **Coordinate drift web↔mobile from mixed coordinate spaces** — at least five spaces are in play (PDF user space, PDF.js viewport, canvas device space, DOM event space, native view space) and rotation flips the y-axis. Avoidance: ONE canonical persisted coord (page-percent), TWO pure conversion functions in `packages/shared` with snapshot tests covering rotation 0/90/180/270, never persist pixels/viewport coords/PDF points, round percentages to 4 decimals.
4. **iOS suspends the app and silently kills the master recording** — without `UIBackgroundModes=["audio"]` and `setAudioModeAsync({allowsBackgroundRecording: true})` plus the expo-audio config plugin, a 45-min walk can yield a 12-second m4a with no error. Avoidance: config plugin + snapshot the generated `Info.plist` in git, explicit `AVAudioSessionInterruption` `Began`/`Ended` handlers (Expo issue #31964 — `Ended` doesn't fire reliably; resume manually on foreground), and a per-recording-state-change SQLite heartbeat so a killed session can be detected and recovered on next launch.
5. **Last-write-wins sync silently overwrites field captures** — current `syncQueue.ts` uses bare `.upsert()` with no version check. Avoidance: `version BIGINT` column on every client-edited entity (HLC-style is safer than `Date.now()`), upsert becomes `WHERE id = ? AND version <= ?` and creates a `sync_conflicts` row on 0-rows-affected, plus a Postgres trigger as the safety net.

(Full pitfall set in `PITFALLS.md` covers Android Doze + foreground service, Supabase RLS InitPlan wrapping, tus + RN cross-session resume needing custom SQLite urlStorage with 6 MB chunks and 24-hour URL expiry detection, hydration mismatches from browser extensions, and popup off-screen / lost-work UX. Pitfall-to-phase mapping is included so each phase has clear Acceptance Criteria for what it must verifiably prevent.)

## Implications for Roadmap

The architecture research already produced a build-order dependency graph (`ARCHITECTURE.md` § "Build Order Implications"). Phases below mirror that graph and align with the user's Key Decision "Web viewer first, then mobile parity, then concerns." Concerns are interleaved into the phases that touch the relevant code paths rather than batched at the end.

### Phase 0: Spikes & Foundations (must come first; nothing else tests without these)

**Rationale:** Two technical risks (mobile gesture overlay; tus + RN end-to-end) and one load-bearing decision (coords) gate everything downstream. Cheap to do first, expensive to do later.

**Delivers:**
- `packages/shared/src/coords.ts` + tests (round-trip pass at rotation 0/90/180/270; clamp; NaN guard)
- `packages/shared/src/types.ts` updated: `Node` gains `pageIndex`; new `AudioRecording`, `AudioRange`
- `packages/shared/src/outbox.ts` typed registry + tests
- **Spike A:** mobile `react-native-pdf` + transparent `react-native-gesture-handler` overlay → confirm pixel-precise tap and pinch/pan compose with `Gesture.Race()` on a real device (one iPhone, one Android)
- **Spike B:** `tus-js-client` uploads a ~10 MB photo from RN to Supabase Storage `/upload/resumable` end-to-end with 6 MB chunks; force-kill mid-upload and confirm resume after implementing custom SQLite `urlStorage`

**Addresses:** the "load-bearing" feature dependency (page-relative coord model) and the two highest-risk technical spikes from PITFALLS.md.

**Avoids:** Pitfalls #2 (gesture conflicts), #3 (coordinate drift), #8 (tus cross-session resume gap).

### Phase 1: Web Viewer Shell + Native PDF/Image Render

**Rationale:** "The web viewer is the one screen the user actually sees" (Key Decision). With coords locked from Phase 0, the web viewer can proceed in parallel with Phase 2 mobile work.

**Delivers:**
- `apps/web/src/components/viewer/WalkthroughViewer.tsx` and the rest of the per-app viewer dir (`TopBar`, `FloorRail`, `FloatingToolbar`, `ZoomControls`, `ScrollCanvas`, `PdfPageSurface`, `ImagePageSurface`)
- `react-pdf` rendering wrapped in `next/dynamic({ ssr: false })` from a `'use client'` module that sets `pdfjs.GlobalWorkerOptions.workerSrc` correctly under Turbopack
- HEIC handling on web via lazy `await import('heic2any')` only when a HEIC is dropped
- Continuous-scroll multi-page render with virtualization deferred (naive render is fine for internal-use scale)
- `apps/web/src/app/walkthroughs/[id]/page.tsx` swaps form layout for `<WalkthroughViewer />`

**Uses:** `react-pdf` 10.1.0, `pdfjs-dist` 5.6.205, `heic2any` 0.0.4 (lazy).

**Avoids:** Pitfalls #1 (SSR explosion), #9 (hydration mismatches from browser extensions — `suppressHydrationWarning` on `<html>`/`<body>`, no `Date.now()` in render, signed URLs computed server-side and passed as props).

### Phase 2: Web Pin Layer + Drag + Popup + Sidebar

**Rationale:** Pin work depends on Phase 1's surface; the popup-with-expand-to-sidebar and shift-click-multi behaviors are the differentiating UX from the mockups.

**Delivers:**
- `PinLayer` + `Pin` (react-konva Stage with separate Layers for pins and strokes)
- Tap-to-place at real coords (replaces fixed `(50,50)`); drag-with-popup-following
- `PopupLayer` + `Popup` (Floating UI with `flip()` / `shift()` / `size()` middleware so popups don't fall off-screen)
- Single-popup default + shift-click multi; click-empty closes; popup ⤢ → `ExpandedSidebar`, sidebar ⇲ → popup
- Per-pin draft persistence (no work lost on accidental popup close)
- Server Actions: `upsertNodeAction` with version check
- Auto-save with "saved Xm ago" indicator

**Avoids:** Pitfall #10 (popup off-screen / lost work — Floating UI + draft persistence + popup max-height capped at `min(50vh, viewport - 16px)`).

### Phase 3: Mobile Canvas + Pin Parity

**Rationale:** With Phase 0 Spike A confirming the gesture overlay works, mobile can implement the same UX as web sharing the same `coords.ts` math. Can run in parallel with Phase 2.

**Delivers:**
- `apps/mobile/src/features/capture/PdfPageSurface.tsx`, `ImagePageSurface.tsx`, `PanZoomCanvas.tsx` (gesture-handler overlay), `PinLayer.tsx`, `Pin.tsx`, `Popup.tsx`
- Tap-to-place at real coords using shared `pxToPagePercent`
- Drag, pan, pinch-zoom (composed with `Gesture.Race()`)
- Pin/popup parity with web

**Avoids:** Pitfall #2 (gesture conflicts), Pitfall #3 (coordinate drift — same `coords.ts` math both platforms).

### Phase 4: Sync Engine Upgrade + Audio Lifecycle

**Rationale:** With pin/audio data flowing from real captures, version-aware upsert + conflict records become urgent. The audio_recordings-row-at-start fix unblocks the differentiator value.

**Delivers:**
- `version BIGINT` column added to `nodes`, `audio_recordings`, `audio_ranges`, `media_assets`, `notes` (HLC-style monotonic)
- `apps/mobile/src/sync/syncQueue.ts` upgraded: `upsertWithVersionCheck` + automatic `sync_conflicts` row creation; Postgres trigger safety net
- `audio_recordings` row created at recording **start** with `ended_at: null`; updated at stop. Per-state-change SQLite heartbeat for crash recovery prompt on next launch.
- `audio_ranges` rows reference `recording_id` and sync independently
- Minimal conflict UI ("X edits exist in two places, pick one")

**Implements:** Architecture Patterns 1, 2, and the audio lifecycle data flow (`ARCHITECTURE.md` § "Master audio + audio_ranges flow").

**Avoids:** Pitfall #6 (last-write-wins data loss), Pitfall #4/#5 (audio recovery from interrupted sessions).

### Phase 5: File Upload Integration (tus + Two-Phase Sync)

**Rationale:** Phase 0 Spike B already de-risked tus + RN + Supabase. This phase wires it into capture flows for photos, videos, and the master audio file.

**Delivers:**
- `apps/mobile/src/sync/resumableUpload.ts` implemented with tus-js-client (6 MB chunks, custom SQLite `urlStorage`, `removeFingerprintOnSuccess: true`, retry delays, 24-hour URL expiry / 410 Gone detection)
- `apps/mobile/src/sync/fileSync.ts` as a **separate queue** from metadata sync (so 50 MB video doesn't stall cheap upserts)
- Two-phase enqueue for `media_assets`, `audio_recordings` file, video files: metadata row syncs first (cheap, instant), then the file (slow, chunkable, resumable)
- Sync progress banner: "Uploading 3 of 12" — no ETA
- Weekly Supabase scheduled function to clean up tus orphans older than 7 days
- Viewer handles "file not yet available" gracefully (loading skeleton, not error)

**Uses:** `tus-js-client` 4.3.1; Supabase Storage `/upload/resumable` endpoint at `https://{projectRef}.storage.supabase.co/storage/v1/upload/resumable`.

**Avoids:** Pitfall #8 (tus cross-session resume), Pitfall #6 (file orphans accumulating).

### Phase 6: Concerns Triage — Background Audio + RLS + Validation

**Rationale:** These are the remaining CONCERNS.md items that don't naturally fit earlier phases. Real-device QA cannot be skipped before declaring demo-ready.

**Delivers:**
- expo-audio config plugin with `enableBackgroundRecording: true`; verify `Info.plist` (`UIBackgroundModes=["audio"]` + `NSMicrophoneUsageDescription`) and `AndroidManifest.xml` (`<service android:foregroundServiceType="microphone">` + `RECORD_AUDIO` + `FOREGROUND_SERVICE_MICROPHONE`) post-prebuild — snapshot both into git
- Real-device tests: 30-min recording with screen lock + simulated phone call on real iPhone; 30-min screen-off recording on a non-Pixel Android (Samsung or Xiaomi); m4a duration matches wall-clock ±10s
- RLS rewrite: wrap `auth.uid()` and `auth.jwt()` in `(select ...)` for `walkthroughs_shared_select` and `walkthrough_shares_invitee_select`; add composite index on `walkthrough_shares (walkthrough_id, invitee_user_id) WHERE revoked_at IS NULL`; parallel storage policies for shared-walkthrough viewers; CI-run Supabase advisor
- Visual confirmation of the existing PDF preview fix in a real browser (dev claims it's done; this verifies)

**Avoids:** Pitfalls #4, #5 (background audio kills), #7 (RLS scale).

### Phase Ordering Rationale

- **Phase 0 is the trunk.** `coords.ts` and the typed outbox both gate every later phase. The two spikes (A: mobile gesture overlay; B: tus + RN end-to-end) are the highest-risk technical bets in the milestone and cheap to fail-fast.
- **Phases 1 + 2 (web) and Phase 3 (mobile) parallelize** once Phase 0 is locked. Web is the "one screen the user sees" so it's the primary track; mobile parity uses identical shared math.
- **Phase 4 (sync upgrade + audio lifecycle) waits for Phase 3** because pin data needs to be flowing from real mobile captures before version-aware sync's value is observable.
- **Phase 5 (file uploads) waits for Phase 4** because two-phase sync requires the metadata-first/file-second split to be implemented in the queue.
- **Phase 6 (concerns triage) is the final gate** to declare demo-ready: real-device audio QA cannot be batch-tested earlier, and RLS perf rewrites benefit from being done after all the schema migrations from Phase 4 are in.

### Research Flags

Phases likely needing deeper research during planning (`/gsd-research-phase`):

- **Phase 0 Spike A (mobile gesture overlay):** `react-native-pdf` does not officially document the gesture-overlay pattern. We have the recipe from Context7 + community issues but it's MEDIUM confidence on real-device behavior. Spike on real devices, document findings before Phase 3 starts.
- **Phase 0 Spike B (tus + RN + Supabase):** Supabase docs do not officially confirm RN support for the resumable endpoint. The tus-js-client README claims RN support and the package is already in mobile deps. Spike with a 5-10 MB photo before counting on it. Custom `urlStorage` for SQLite is a small but novel piece — research a known pattern before implementing.
- **Phase 4 (HLC version field):** Hybrid Logical Clock is the safest version semantics across clock skew but is more complex than monotonic counters. Worth a quick research read on simple HLC implementations before rolling our own; falling back to `(server_now, local_counter)` is acceptable if HLC is overkill for this scale.

Phases with standard, well-documented patterns (skip research):

- **Phase 1 (web viewer shell):** `react-pdf` Next.js integration is documented in the README; the `next/dynamic({ ssr: false })` recipe is standard. PITFALLS.md already captured the Turbopack worker workaround.
- **Phase 2 (web pin/popup):** `react-konva` declarative pattern + Floating UI for popup positioning are well-established.
- **Phase 5 (tus client wiring):** Once Spike B is green, the client wiring is mechanical (Supabase docs show the exact endpoint, headers, metadata shape, 6 MB chunk size).
- **Phase 6 (RLS rewrite):** Supabase official docs give the exact `(select auth.uid())` recipe and the composite-index pattern is standard SQL.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All versions verified via Context7 + npm registry on 2026-04-25; react-native-pdf 7.0.4 caveats sourced from GitHub issues; one MEDIUM spot is RN tus support (vendor-claimed but Supabase docs are silent — Spike B addresses) |
| Features | HIGH for table-stakes (every competitor surveyed converges); MEDIUM for the small set of recommended polish adds (subjective product calls); HIGH for anti-features (explicitly out of scope per PROJECT.md and original spec phases) |
| Architecture | HIGH | Built directly on existing `.planning/codebase/` artifacts (STACK, STRUCTURE, CONCERNS); `coords.ts` and outbox-typed-registry are clean greenfield additions; pin lifecycle and audio lifecycle data flows are explicit and testable |
| Pitfalls | HIGH on PDF/SSR/audio/RLS/tus/hydration (Context7 + GitHub issues + Supabase docs); MEDIUM on coordinate-system bugs (synthesised from PDF.js semantics + this codebase's existing percentage-coord intent); MEDIUM on UX pitfalls (drawn from mockups + general patterns) |

**Overall confidence:** HIGH.

### Gaps to Address

- **Mobile gesture overlay on real devices:** Resolved by Phase 0 Spike A. If the overlay strategy fails, the fallback is the bounded "place pin in confirm-mode" UX which is meaningfully worse — flag as a real go/no-go.
- **tus-js-client + RN + Supabase end-to-end:** Resolved by Phase 0 Spike B. Custom SQLite `urlStorage` is the bit most likely to need iteration; document the API once it works.
- **HEIC decoder memory pressure on mobile browsers:** `heic2any` is ~500KB-2.7MB WASM and may be heavy on phones browsing the web app. PITFALLS.md notes `libheif-js` directly is the fallback if profiling shows it. Defer until profiling shows pain.
- **Conflict UI scope:** PROJECT.md punts a full conflict resolution UI; this synthesis recommends shipping a minimal "two versions exist, pick one" modal in Phase 4 to honor the milestone's "demo without embarrassment" target. Validate with the user during Phase 4 planning.
- **Continuous-scroll PDF performance at >25 pages:** Naive render is fine for internal use; if a real upload exceeds ~30 pages add `react-window` virtualization or react-pdf's lazy mode. Flag a page-count threshold check at upload (warn at >100 pages).
- **Realtime + RLS interplay:** Realtime uses a different code path for filter evaluation. Out of scope this milestone (no Realtime subscriptions yet) but flag for any future "live updates" feature.
- **Schema migrations for `version` column on existing rows:** Phase 4 must include a backfill for rows that exist in Phase 1 (set `version = 1`) and a one-time fix for any rows still using the fixed `(50,50)` placeholder (zero-out or backfill `pageIndex`/`xPct`/`yPct` so they don't render at the bottom-right corner under the new convention).

## Sources

### Primary (HIGH confidence)
- Context7 `/wojtekmaj/react-pdf` — v10 Document/Page setup, worker config, annotation layer, Next.js SSR caveats
- Context7 `/wonday/react-native-pdf` — props, callbacks, confirmed `onPageSingleTap` page-only behavior
- Context7 `/websites/expo_dev_versions_sdk` — `setAudioModeAsync({allowsBackgroundRecording})`, plugin properties, iOS/Android background semantics
- Context7 `/steveruizok/perfect-freehand` — getStroke options, SVG/Canvas render
- Context7 `/konvajs/react-konva` — declarative Stage/Layer; undo/redo on canvas pattern
- Context7 `/tus/tus-js-client` — RN upload pattern, chunkSize, cross-session limitations
- Context7 `/supabase/supabase-js` — direct upload + signed URL APIs
- npm registry verification (2026-04-25) for all pinned versions
- Supabase docs: resumable uploads (6 MB chunk, 24h URL expiry), storage access control, RLS performance & best practices, `auth_rls_initplan` advisor lint
- Expo SDK 55 changelog (expo-av removal; new architecture mandatory)
- Existing `.planning/codebase/` artifacts: STACK.md, ARCHITECTURE.md, STRUCTURE.md, CONCERNS.md
- `.planning/PROJECT.md`, `App Description.txt` (user-authored milestone scope, UX direction, Key Decisions)

### Secondary (MEDIUM-HIGH confidence)
- react-pdf issues #1855, #1856, #1873, #773 (Next 16 / Turbopack worker resolution; SSR dynamic import)
- Next.js issue #66839 (Turbopack `new URL` worker resolution)
- react-native-pdf issues #329, #942 (gesture conflicts; new-arch compatibility)
- react-native-gesture-handler issues #2332, #2616 (pinch + ScrollView composition)
- Vercel discussion #72035 (ColorZilla / hydration in Next 15+ React 19)
- expo issues #31964, #30792 (AVAudioSessionInterruption Ended unreliable)
- Supabase storage issue #563 (TUS uploads fail beyond 6 MB without exact chunk size)
- Android Developers — foreground service types (microphone); restrictions on background-start
- Nutrient blog — RN PDF dev-client requirement; normalized coordinate-space precedent

### Tertiary (MEDIUM confidence — needs validation)
- Sachith Dassanayake — offline sync conflict resolution patterns crash course (Apr 2026)
- ObjectBox — customizable conflict resolution for offline-first apps
- John Resig — sub-pixel problems in CSS
- Apryse — PDF coordinate systems

### Competitor scans (HIGH for "what they ship", LOW for internal implementation details)
- OpenSpace, Fieldwire, Bluebeam Revu, Procore, CompanyCam, Drawboard PDF, Magicplan, Punchlist, PlanGrid/Autodesk Build (per-product help docs and feature pages — full list in `FEATURES.md`)

---
*Research completed: 2026-04-25*
*Ready for roadmap: yes*

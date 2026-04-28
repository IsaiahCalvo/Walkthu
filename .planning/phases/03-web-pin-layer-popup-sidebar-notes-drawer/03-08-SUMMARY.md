---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "08"
subsystem: web-viewer-media-audio-carousel
tags: [media, audio, carousel, mediarecorder, modal, popup, sidebar, pin-layer]
dependency_graph:
  requires:
    - "03-03 (uploadPinMedia, uploadPinAudio, deleteMediaAction, deleteAudioAction Server Actions)"
    - "03-05 (popup chrome, POPUP_BTN_GHOST_CLASS, popup-styles, popup-header)"
    - "03-07 (pin-sidebar.tsx, pin-layer.tsx, pin-state.ts reducer pre-declared actions)"
    - "share-modal-behavior.ts (isClickOutsideDialog — audio modal backdrop close)"
  provides:
    - "audio-recorder.ts: startAudioRecording() + formatDuration() — MediaRecorder wrapper with webm/mp4 codec ladder"
    - "carousel-styles.ts: 12 class constants, 56px compact + 80px full thumb sizes"
    - "media-carousel.tsx: <MediaCarousel> chevron slide-deck for photo+video (D-29 null-on-empty, deleteMediaAction)"
    - "audio-carousel.tsx: <AudioCarousel> with play/pause + rAF scrub bar + deleteAudioAction"
    - "audio-attach-modal-styles.ts: 12 class constants for 3-option modal"
    - "audio-attach-modal.tsx: record/upload/link-master(greyed Phase 5) modal, showModal lifecycle, isClickOutsideDialog"
    - "pin-state.ts extended: AUDIO_MODAL_OPENED/CLOSED actions + audioModalPinId field"
    - "popup.tsx wired: Add media (hidden input, uploadPinMedia, max 10), Add audio (AUDIO_MODAL_OPENED), MEDIA+AUDIO carousel sections"
    - "pin-sidebar.tsx wired: mirrors popup with thumbSize=full (80px); same section order MEDIA->AUDIO->NOTES"
    - "pin-layer.tsx wired: mounts AudioAttachModal; passes nodeMedia/nodeAudio to Popup and PinSidebar"
    - "POP-02 fully realized: popup + sidebar show persistent Add buttons + conditional MEDIA/AUDIO/NOTES sections"
  affects:
    - plans: [03-09]
      reason: "Plan 09 verifies acceptance of the full Phase 3 surface including media/audio carousels and modal"
tech_stack:
  added: []
  patterns:
    - "MediaRecorder codec ladder: webm;codecs=opus → mp4 → browser-default (RESEARCH.md Common Operation 3)"
    - "Track.stop() on stream in 'stop' event handler and cancel() — releases mic indicator (RESEARCH.md pitfall)"
    - "requestAnimationFrame scrub bar loop (audio-carousel.tsx) — no setInterval polling during playback"
    - "useTransition for deleteMediaAction/deleteAudioAction — non-blocking carousel delete"
    - "showModal/<dialog> lifecycle useEffect — mirrors share-modal.tsx pattern"
    - "isClickOutsideDialog backdrop click detection — reuse from share-modal-behavior.ts"
    - "role=group for aria-disabled on disabled option card — jsx-a11y compatible"
    - "D-29 empty-section guard: components return null when items.length === 0"
    - "Optimistic file picker: void uploadPinMedia().then(warn on dev) — uploads fire and forget; server revalidatePath drives re-fetch"
key_files:
  created:
    - apps/web/src/components/viewer/pin-layer/audio-recorder.ts
    - apps/web/src/components/viewer/pin-layer/carousel-styles.ts
    - apps/web/src/components/viewer/pin-layer/media-carousel.tsx
    - apps/web/src/components/viewer/pin-layer/audio-carousel.tsx
    - apps/web/src/components/viewer/pin-layer/audio-attach-modal-styles.ts
    - apps/web/src/components/viewer/pin-layer/audio-attach-modal.tsx
  modified:
    - apps/web/src/components/viewer/pin-layer/pin-state.ts
    - apps/web/src/components/viewer/pin-layer/popup.tsx
    - apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.test.ts
decisions:
  - "AudioCarousel uses rAF loop (requestAnimationFrame) for scrub bar updates during playback — avoids setInterval timer drift and is naturally rate-limited to display refresh"
  - "AudioCarousel renders hidden <audio> element with JS-controlled play/pause rather than browser native controls — matches UI-SPEC custom control design"
  - "media-carousel.tsx uses plain <img> not Next.js <Image> — signed Supabase URLs use dynamic hostnames not pre-configurable in next.config domains; warning accepted"
  - "Option-3 disabled card uses <div role=group aria-disabled=true> not <section aria-disabled> — <section> maps to 'region' role which does not support aria-disabled per ARIA spec"
  - "Add media uploads are fire-and-forget (void + warn in dev) — server revalidatePath in attachMediaAction drives the UI update; no optimistic local state needed for Phase 3"
  - "AudioAttachModal uses onCancel e.preventDefault() to intercept Escape key and run handleClose() which cancels any in-progress recording before closing"
metrics:
  duration_seconds: 603
  completed_date: "2026-04-28"
  tasks_completed: 3
  tasks_total: 3
  files_created: 6
  files_modified: 5
status: DONE
---

# Phase 3 Plan 08: Media Carousel + Audio Modal Summary

**One-liner:** MediaRecorder wrapper with webm/mp4 codec ladder, slide-deck carousels for photo/video/audio (56px popup / 80px sidebar), three-option audio attach modal (record/upload/greyed-Phase5), all wired into popup, sidebar, and pin-layer — POP-02 fully realized.

## Objective

Build the media + audio sections of the popup and sidebar: carousels, the audio modal with three paths, and the MediaRecorder wrapper. This plan completes POP-02 — the popup and sidebar body now show persistent Add buttons plus conditional MEDIA / AUDIO / NOTES sections.

## Status

**DONE.** All 3 tasks complete. `npx tsc --noEmit` exits 0. 64 vitest tests pass. 6 new files, 5 modified. Zero new ESLint errors introduced by Plan 08 (pre-existing errors in pin-hover-tooltip.tsx and the arrowRef/pinElementRefsMap patterns are from Plans 05/07).

## What Shipped

### Task 1 — Carousel primitives + audio recorder

**`audio-recorder.ts`**:
- `startAudioRecording()` — async, returns `AudioRecorderHandle` with `stop()`, `cancel()`, `getElapsedMs()`
- Codec ladder: `audio/webm;codecs=opus` → `audio/mp4` → browser default (RESEARCH.md Common Operation 3)
- `stream.getTracks().forEach(t => t.stop())` in the `stop` event handler — releases mic indicator immediately
- `formatDuration(ms)` — zero-padded `MM:SS`, no hours, minute overflow (e.g. `3661000ms` → `"61:01"`)

**`carousel-styles.ts`** — 12 exported Tailwind class constants:
- `CAROUSEL_THUMB_COMPACT_CLASS`: 56×56px (popup)
- `CAROUSEL_THUMB_FULL_CLASS`: 80×80px (sidebar)
- Chevron classes (28×28px circular buttons), pagination label, hover-× delete button
- Audio-specific: `AUDIO_PLAY_BTN_CLASS` (accent bg), `AUDIO_SCRUB_BAR_CLASS`, `AUDIO_SCRUB_FILL_CLASS`, `AUDIO_DURATION_LABEL_CLASS`

**`media-carousel.tsx`** — `<MediaCarousel items thumbSize onDeleted>`:
- Chevrons `‹` / `›` only shown when `items.length > 1`
- Pagination counter `{i+1} / {N}` below when `items.length > 1`
- Hover-`×` delete via `deleteMediaAction({ mediaAssetId })` in `useTransition`
- Supports `kind === "photo"` (img) and `kind === "video"` (video muted playsInline)
- Returns `null` when `items.length === 0` (D-29)

**`audio-carousel.tsx`** — `<AudioCarousel items onDeleted>`:
- Same chevron + pagination chrome as MediaCarousel
- Each item: hidden `<audio>` + custom play/pause button + rAF scrub bar + `elapsed / total` label
- `formatDuration` from audio-recorder.ts for time display
- Delete via `deleteAudioAction({ audioId })` in `useTransition`
- Returns `null` when `items.length === 0` (D-29)

**`pin-layer.test.ts`** extended — 9 new tests (64 total):
- `formatDuration`: 0ms, 65000ms, 3661000ms, 59999ms
- `carousel-styles`: COMPACT_CLASS contains "56px", FULL_CLASS contains "80px"
- `pinReducer`: AUDIO_MODAL_OPENED sets audioModalPinId, AUDIO_MODAL_CLOSED clears it, INITIAL_PIN_STATE.audioModalPinId is null

### Task 2 — Audio attach modal + reducer extension

**`audio-attach-modal-styles.ts`** — 12 exported class constants for the 360px dialog:
- Modal chrome: surface-card, 12px radius, 40px shadow, backdrop blur
- Option cards: surface-section, 8px radius, border, transition-colors
- Recording active: `RECORDING_DOT_CLASS` (destructive color + animate-pulse), `RECORDING_ELAPSED_CLASS`

**`audio-attach-modal.tsx`** — `<AudioAttachModal open nodeId onClose onAttached>`:
- `useEffect` manages `dialog.showModal()` / `dialog.close()` lifecycle (share-modal.tsx pattern)
- 250ms interval ticker updates `elapsedMs` while recording
- Option 1 (Record now): `startAudioRecording()` → recording state → `stop()` → `uploadPinAudio()`
- Option 2 (Upload mp3): hidden file input with `accept="audio/mpeg,audio/mp4,audio/wav"` → `uploadPinAudio()`
- Option 3 (Link to master): `<div role="group" aria-disabled="true">` + "Available after Phase 5."
- `onCancel` prevents default + runs `handleClose()` (Escape key cleans up recording)
- `onClick` backdrop: `isClickOutsideDialog()` from share-modal-behavior.ts
- Permission error: surfaces "Microphone access blocked. Allow it in your browser settings to record here." in `role="alert"` paragraph

**`pin-state.ts`** extended:
- `audioModalPinId: string | null` added to `PinLayerState`
- `AUDIO_MODAL_OPENED { pinId }` and `AUDIO_MODAL_CLOSED` added to `PinLayerAction`
- `INITIAL_PIN_STATE.audioModalPinId = null`
- Reducer cases: `AUDIO_MODAL_OPENED` sets, `AUDIO_MODAL_CLOSED` clears

### Task 3 — Wire Add media + Add audio + carousels into popup, sidebar, pin-layer

**`popup.tsx`** rewritten:
- `nodeMedia: MediaRecord[]` and `nodeAudio: MediaRecord[]` props added
- Hidden `<input type="file" accept="image/*,video/*" multiple>` ref — click triggered by "Add media" button
- `onFilesSelected`: slices to max 10 files (UI-SPEC default), calls `uploadPinMedia` fire-and-forget
- "Add audio" button dispatches `AUDIO_MODAL_OPENED { pinId: node.id }`
- Conditional `<MediaCarousel thumbSize="compact">` when `nodeMedia.length > 0`
- Conditional `<AudioCarousel thumbSize="compact">` when `nodeAudio.length > 0`
- Section ordering: Add media → MEDIA section → Add audio → AUDIO section → Add notes / NOTES (UI-SPEC)

**`pin-sidebar.tsx`** rewritten:
- `nodeMedia: MediaRecord[]` and `nodeAudio: MediaRecord[]` props added
- Same Add media file picker + Add audio dispatch wiring as popup
- `<MediaCarousel thumbSize="full">` (80×80px) and `<AudioCarousel>` (no explicit thumbSize)
- Same section ordering as popup; NOTES section always shown (sidebar shows editor permanently, D-31)

**`pin-layer.tsx`** extended:
- Imports and mounts `<AudioAttachModal>` with `open={state.audioModalPinId !== null}`, `nodeId={state.audioModalPinId}`, `onClose/onAttached → AUDIO_MODAL_CLOSED`
- `<Popup>` now receives `nodeMedia={nodeMedia[pinId] ?? []}` and `nodeAudio={nodeAudio[pinId] ?? []}`
- `<PinSidebar>` now receives `nodeMedia={nodeMedia[sidebarPinId] ?? []}` and `nodeAudio={nodeAudio[sidebarPinId] ?? []}`

## Tasks Completed

| # | Name | Commit | Files |
|---|------|--------|-------|
| 1 | audio-recorder + carousel-styles + media-carousel + audio-carousel + tests | `3dfbe85` | 5 files (4 new + test extended) |
| 2 | audio-attach-modal + styles + pin-state extended + tests | `26faf7c` | 4 files (3 new + test extended) |
| 3 | Wire Add media + Add audio + carousels into popup + sidebar + pin-layer | `b4b51d2` | 3 files modified |
| — | a11y + lint cleanup (aria-disabled role, unused eslint-disable) | `8508649` | 3 files (minor fix) |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - A11y] aria-disabled on `<section>` fails jsx-a11y/role-supports-aria-props**
- **Found during:** Task 2 ESLint check
- **Issue:** `<section>` maps to ARIA role "region" which does not support `aria-disabled`. ESLint reported `jsx-a11y/role-supports-aria-props` warning.
- **Fix:** Changed Option 3 card from `<section aria-disabled="true">` to `<div role="group" aria-disabled="true">`. The "group" role supports `aria-disabled` per the ARIA spec. Acceptance criteria preserved ("Option 3 has `aria-disabled=true`").
- **Files modified:** `audio-attach-modal.tsx`
- **Commit:** `8508649`

**2. [Rule 1 - Lint] Unused eslint-disable-next-line directives**
- **Found during:** Task 3 ESLint check
- **Issue:** The `eslint-disable-next-line no-console` comment added above `console.warn` in popup.tsx and pin-sidebar.tsx triggered "Unused eslint-disable directive" warnings — this project's ESLint config does not have the `no-console` rule active.
- **Fix:** Removed the unused directive lines in both files.
- **Files modified:** `popup.tsx`, `pin-sidebar.tsx`
- **Commit:** `8508649`

## Known Stubs

None. All carousel components render real data from `nodeMedia`/`nodeAudio` passed from `pin-layer.tsx`, which populates them from `getWalkthroughDetails()` (Plan 03). The audio modal wires all three paths: record (live MediaRecorder), upload (file picker), and link-master (greyed with "Available after Phase 5." — intentional Phase 5 stub, not a data stub).

## Threat Flags

All new surface is covered by the plan's `<threat_model>` (T-03-08-01 through T-03-08-08). No additional unplanned surface introduced:
- T-03-08-04 mitigated: `Array.from(files).slice(0, 10)` hard-caps file iteration in popup.tsx and pin-sidebar.tsx
- T-03-08-06 mitigated: Carousel `×` calls `deleteMediaAction`/`deleteAudioAction` directly — NOT the pin-level smart-delete dialog
- T-03-08-03 accepted: Browser gates `getUserMedia` behind permission prompts; UI-SPEC verbatim copy surfaced on denial

## Self-Check: PASSED

- `apps/web/src/components/viewer/pin-layer/audio-recorder.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/carousel-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/media-carousel.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/audio-carousel.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/audio-attach-modal-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/audio-attach-modal.tsx` — FOUND
- Commit `3dfbe85` — FOUND in git log
- Commit `26faf7c` — FOUND in git log
- Commit `b4b51d2` — FOUND in git log
- Commit `8508649` — FOUND in git log
- `npx tsc --noEmit` — exits 0
- `npx vitest run src/components/viewer/pin-layer/` — 64 passed
- DO NOT CHANGE list honored: coords.ts, use-pan-drag.ts, pdf-renderer.tsx, asset-canvas.tsx, viewer-hotkeys.ts — untouched

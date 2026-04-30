# Phase 03.5 — Deferred items (out of scope, found during execution)

## ESLint react-hooks/refs errors (pre-existing at baseline 02e649d)

- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx:277` — `pinElementRefsMap.current.get(pinId)` during render
- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx:313` — `pinElementRefsMap.current.get(n.id)` during render
- `apps/web/src/components/viewer/pin-layer/popup.tsx:233` — `notesInitLoggedRef.current` during render

These are confirmed pre-existing at the Phase 03.5 baseline (commit 02e649d) and
were NOT introduced by 03.5-01. The pattern is intentional in pin-layer.tsx —
refs are bumped via `setPinRefVersion` to force a re-render that picks up the
new ref. Suggest converting to state or a `useSyncExternalStore` in a follow-up
polish plan.

Total: 11 errors + 2 warnings reported by `eslint src/components/viewer/pin-layer/`
across multiple files; only the 2 in pin-layer.tsx are in this plan's touch
surface, but were not introduced by it.

## DEFERRED FEATURE — OneNote-style infinite canvas notes (sidebar/drawer rich editor)

**Surfaced during Plan 09 walk (2026-04-30).**

User asked whether the per-node sidebar's notes editor (and the global drawer's
notes editor) could behave like Microsoft OneNote — a true infinite 2-D canvas
where the user can click anywhere to start a text block AND draw freehand
strokes anywhere on the same surface, with both forms of input coexisting on
the same canvas.

**Why this is a separate phase, not a 03.5 polish item:**

Phase 03.5 ships a *linear rich-text editor* (TipTap/ProseMirror) — text flows
top-to-bottom in a document. The drawing canvas (Plan 07) is a single fixed-
size NodeView embedded inside that document, not an arbitrary-position layer.
A OneNote-style infinite canvas requires:

- A different document model (positioned text blocks + stroke layers in 2-D
  space, not a linear ProseMirror doc).
- A new persistence schema (text blocks + stroke groups with `(x, y)`
  coordinates), not the existing `node.notes.text` JSON blob.
- A pan/zoom viewport for the canvas itself.
- New input routing (cursor decides "place text block" vs "draw stroke" based
  on tool).
- Mobile parity rethink — Phase 4 currently mirrors web's TipTap surface;
  switching to infinite canvas changes the mobile contract too.

**Carry-forward instructions for the next milestone:**

When a follow-up phase (likely v2) takes this on:

1. Design a new schema for "freeform notes" — separate from the current
   `node.notes.text` (TipTap JSON). Text blocks + stroke groups with positions.
2. Decide whether infinite-canvas notes REPLACE the linear editor everywhere or
   coexist (per-node toggle / per-walkthrough setting).
3. Reuse Plan 07's stroke capture (`tiptap-drawing-node.tsx` + `tiptap-drawing-
   canvas-tools.ts`) — the pen / highlighter / eraser logic translates; only
   the persistence target changes.
4. Mobile parity (Phase 4) needs to ship the same surface or fall back to
   linear text — flag in roadmap before Phase 4 plans.

Until then: the linear TipTap editor in the sidebar/drawer is the v1
deliverable. Phase 03.5 close does NOT block on this.

## Phase 03.5-09 walk — outstanding bugs (need fix-plans before Plan 10)

### Audio recording rejected — `audio/webm;codecs=opus` MIME mismatch (HIGH)

**Symptoms (2026-04-30 walk):** User clicks RECORD on the audio attach modal,
mic permission accepted, MM:SS timer starts. After a few seconds clicking
Stop & save (or before reaching it) — no audio uploaded, no scrubber appears.

**Root cause:** `apps/web/src/components/viewer/pin-layer/audio-recorder.ts:23`
returns `mimeType: "audio/webm;codecs=opus"` from Chrome (and Firefox/Edge).
`apps/web/src/lib/pin-audio.ts:13-20` `ALLOWED_AUDIO_MIME` set contains only
`"audio/webm"` (no codecs suffix). So `uploadPinAudio` returns
`{ ok: false, code: "unsupported_format", reason: "Audio must be mp3, mp4/m4a,
wav, or webm." }` immediately, and the modal surfaces the error via
`setPermissionError` — but the user reports not seeing the error. May also be
hidden by the modal's layout / dismiss timing.

**Fix shape:** strip codecs suffix before the validation check OR add the full
`audio/webm;codecs=opus` (and `audio/mp4;codecs=mp4a.40.2`) variants to the
allowed set OR normalize MIME on the recorder side. Server side
`createSignedUploadUrlForPinMediaAction` should also accept the codec suffix.

### Photo upload completes server-side but no UI feedback (HIGH)

**Symptoms (2026-04-30 walk):** User clicks the media icon in the popup, picks
a photo via the system picker — appears to do nothing. No spinner, no carousel
update, no toast.

**Root cause hypothesis:** `popup.tsx onFilesSelected` (line 445) is fire-and-
forget (`void uploadPinMedia(...).then(...)`) with no optimistic state update
and no UI affordance. `attachMediaAction` does call `revalidatePath` server-
side, but the popup may close before re-render lands, OR the revalidation
isn't actually re-fetching `nodeMedia` into the carousel.

**Fix shape:** add diagnostic console seams around upload + attach; surface a
visible "uploading" state on the popup; optimistic-insert into the carousel
the moment the upload starts (mirroring the image NodeView pattern from
Plan 04); show a success/failure toast after the attachMediaAction resolves.
Verify carousel actually re-renders post-revalidate.

## VERIFIED — multi-popup feature confirmed removed (NOT a bug)

User asked during the walk whether shift+click multi-popup is gone. Confirmed:

- No `shiftKey` references anywhere in `apps/web/src/components/viewer/pin-layer/`.
- `pinReducer` `POPUP_OPENED` case at `pin-state.ts:191` creates
  `new Set<string>([action.pinId])` — a fresh set with one entry — enforcing
  the single-popup invariant unconditionally.
- The corresponding 18-checkpoint walk doc (`03-VERIFICATION-WALK.md` AC#1)
  step "shift+click a third pin → second popup stays open" is OBSOLETE and
  should be marked PASS-with-modification (not a regression).

# Handoff — 03.5-09 walk session, paused for next-session pickup

## Public share link manual test (SHARE-01 / SHARE-02)

5-step smoke test for the new public share-link feature. Run from a freshly
booted dev server (`cd apps/web && npm run dev`).

1. **Create**: log in as the owner, open any walkthrough, click **Share** in
   the top bar → "Public link" tab → pick "Expires in 7 days" → click
   **Create link**. The link auto-copies to clipboard; the row appears under
   "Active links" with view count 0.
2. **Open in incognito**: paste the URL into a private/incognito window.
   Verify the viewer renders (floor plan + pins visible) and:
   - Top bar shows the lock-icon **Read-only share view** banner with the
     creation date + "expires in 7 days".
   - Toolbar shows **only Select + Pan** (no place-node, no pen, no
     highlighter, no eraser, no photo, no recording).
   - Recording toggle / transcribe button / Share button are all GONE from
     the top bar.
   - Click a pin → popup opens read-only (title input disabled, audio
     scrubber works for playback). Add buttons hidden.
3. **Verify readonly is real**: try to drag a pin (should not move) and
   try to type a hotkey like `n` for place-node (should be a no-op — toolbar
   has no place-node button). Confirm `[share:readonly-mutation-blocked]`
   warning fires in the console for any blocked attempt.
4. **Revoke**: back in the owner browser, refresh the share modal, click
   **Revoke** on the active link. Row moves to "Show revoked / expired".
5. **Verify 404**: refresh the incognito tab — should now show the standard
   Next.js `notFound()` 404 page. Console has
   `[share:public-resolve-not-found]` for the dead token.

Expected diagnostic seams (all `[share:*]`, all stripped at next phase
close): `link-created`, `link-revoked`, `public-resolve-attempt`,
`public-resolve-success`, `public-resolve-not-found`,
`public-resolve-expired`, `readonly-mutation-blocked`.

---

**Last session:** 2026-04-30 (evening)
**Branch:** master
**HEAD:** `7d8ead4` — `feat(03.5-09k): blocky-waveform audio scrubber + WebM Infinity duration fix`
**Status:** Plans 01–08 DONE + committed. Plan 09 walk in progress, paused after a long iteration on the popup tabbed redesign + audio scrubber. Plans 10 (strip diagnostic seams) and 11 (combined Phase 03 + 03.5 reconciliation) still BLOCKED until 09 walk passes.

There are uncommitted user/linter modifications on top of `7d8ead4` in:
- `apps/web/src/components/viewer/pin-layer/audio-carousel.tsx` — user introduced an "uploading slide" + "recording slide" pattern within the carousel itself (new `recording` and `uploading` props, `UploadingPlayer` and `RecordingPlayer` components) so in-flight audio doesn't push the carousel UI down. **Do NOT revert or refactor this file in the next session — the user explicitly said they like it as-is.**
- `apps/web/src/components/viewer/pin-layer/audio-attach-modal.tsx`
- `apps/web/src/components/viewer/pin-layer/media-carousel.tsx`
- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx`
- `apps/web/src/components/viewer/pin-layer/popup.tsx`

Status: working tree dirty with these intentional edits. Verify with `git status` before any first edit. **Read each file fully before touching anything in the same area.**

## What landed this session (commit-by-commit since the previous handoff)

| Commit | What it shipped |
|--------|-----------------|
| `9e8a4f8` | `fix(03.5-09b)`: accept codec-tagged audio MIME (`audio/webm;codecs=opus`) — fixed silent recording rejection. Adds `normalizeAudioMime` helper. |
| `5fad35e` | `fix(03.5-09c)`: photo upload feedback — pendingMediaUploads optimistic chassis (status row + confirmedMedia merge). |
| `8d06de4` | `fix(03.5-09d)`: widen `media_assets.captured_at_ms` to bigint (migration `20260430132038_widen_captured_at_ms_to_bigint.sql`, pushed to linked Supabase project) + initial mic-level meter. |
| `37a83c4` | `fix(03.5-09e)`: pin-media storage path now starts with `${user.id}/...` so the storage RLS `walkthrough_assets_owner_insert` policy accepts it. Adds `[media-action:*]` diagnostic seams. |
| `45024b1` | `fix(03.5-09f)`: re-enable Floating UI `flip()` so tall popups snap below the pin near the top edge. |
| `998dce9` | `feat(03.5-09g)`: tabbed popup stage-3 (Notes / Audio / Media) + click-to-expand `MediaLightbox` with prev/next + 1×/1.5×/2× video speed. Replaced `notesEditing` boolean with `activeTab: PopupTab \| null`. |
| `fd5af19` | `feat(03.5-09h)`: icon-only popup tabs with hover tooltips, 240px fixed body height, Audio tab Record/Upload/Timestamp options. |
| `d803114` | `fix(03.5-09i)`: removed the empty-state "No photos or videos yet." copy + moved Audio actions to a single horizontal row. |
| `789ebca` | `fix(03.5-09j)`: removed `revalidatePath` from `attachMediaAction`, `deleteMediaAction`, and `deleteNodeAction` (replaced with optimistic `MEDIA_DELETED` / `NODE_DELETED` reducer tombstones in `pin-state.ts`); media tab order Add → uploads → carousel; lightbox bg switched from translucent blur → opaque `neutral-900` + checkerboard pattern around the image so transparent SVGs are legible. |
| `7d8ead4` | `feat(03.5-09k)`: AudioCarousel rewritten to mockup AE/3-blocky — chunky 24-bar waveform, click-anywhere-to-scrub, minimal play/pause glyph (no big circle), 1×/1.5×/2×/0.5× speed cycling, prev/counter/next at bottom, WebM `Infinity` duration fix via the `seek-to-1e9` + `durationchange` workaround. Adds `[audio:*]` diagnostic seams. Also commits the 5 audio-scrubber HTML mockups under `.claudehelper/audio-scrubber-mockups/`. |

Tests: 143/143 vitest green at `7d8ead4`. `npx tsc --noEmit` clean.

## Two items for the NEXT session (in priority order)

### 1. Failed photo upload — investigate the 502 and add retry on transport failures (HIGH)

**Symptom (from the latest log dump `Logs/2026-04-30T19-24-11-098/`):**
```
[upload:failed] {
  code: 'transport',
  localId: 'optimistic-98664baa-81da-46c2-b150-cc34f2dc04f1-1777576985556-31siql',
  reason: 'Upload failed: 502'
}
```
The XHR PUT to the Supabase Storage signed URL returned HTTP 502 (bad gateway). User retried the upload and it also failed (presumably the same 502 window).

**Root cause hypothesis:**
- 502 is a transient infrastructure failure on Supabase Storage's edge / upstream gateway — NOT a code bug, but the app currently has no retry path. `pin-media.ts:86-103` throws the moment `xhr.status` is non-2xx, the `[upload:failed]` warns, and the popup surfaces "Upload failed — Upload failed: 502" as a permanent inline error row that the user has to dismiss.
- The retry probably failed because the signed upload URL is single-use and the app fetched a new one only via re-clicking "Add" — but if the user retried from the same popup interaction, the same dead URL was used.

**Fix shape for next session (do NOT do this in this session, just plan):**
1. Add a retry-with-fresh-URL flow inside `uploadPinMedia` (apps/web/src/lib/pin-media.ts):
   - On transport error with status `5xx` or network error, automatically request a brand new signed upload URL via `createSignedUploadUrlForPinMediaAction`, then retry the PUT once.
   - Cap retries at 1 (so we don't loop on a real outage).
   - Log every retry under `[upload:retry]` so the dump shows the chain.
2. Update the popup's error row copy: instead of "Upload failed — {reason}", say "Upload failed (transient) — Click to retry" with a Retry button that re-fires the upload from the same File object. Requires holding the File in `pendingMediaUploads` state, OR passing it via a closure on the Retry button.
3. Verify the underlying media_assets row gets cleaned up correctly on a permanent failure — currently `createSignedUploadUrlForPinMediaAction` rolls back its insert only on signed-URL-creation failure, not on a downstream PUT failure. Need a `cleanupAbandonedMediaAsset` action OR move the row insert to `attachMediaAction`'s success path (delete current pre-insert pattern).

Files most relevant:
- `apps/web/src/lib/pin-media.ts` — the XHR PUT loop.
- `apps/web/src/components/viewer/pin-layer/popup.tsx` — `onFilesSelected` orchestrates the upload and dispatches reducer actions.
- `apps/web/src/components/viewer/pin-layer/pin-state.ts` — actions `MEDIA_UPLOAD_STARTED / FAILED / DISMISSED / CONFIRMED`. May want a new `MEDIA_UPLOAD_RETRY` action.
- `apps/web/src/app/actions.ts` — `createSignedUploadUrlForPinMediaAction` (line ~970+).

### 2. Pop-up "uploading" status visualization — apply the audio "in-carousel slide" pattern to media (MEDIUM)

**User's complaint (verbatim, this session's last message):**
> "When I go to Upload Media, I get a new line for each media that gets uploaded. Each media gets its own upload media line. It is like an indication that the media is getting uploaded, and that tends to push the media down, and it shouldn't."

**Where it shows up today:**
`apps/web/src/components/viewer/pin-layer/popup.tsx` Media tab body renders an `<ul>` of `pendingMediaUploads` rows BETWEEN the "Add photo or video" button and the `MediaCarousel`. Every concurrent upload adds another `<li>`, and the carousel slides downward by the height of those rows. With 3 files in flight the popup stays the same height (240px tab body), but the carousel itself is pushed below the visible area because of the stacked status rows.

**The user already shipped the right pattern for AUDIO** — see the modified `audio-carousel.tsx` at HEAD (uncommitted): when `recording` or `uploading` is set on `AudioCarousel`, a synthetic slide is appended at index `items.length`. The carousel auto-navigates to that slide. While in flight, the user sees a "Recording" or "Uploading recording" bar inside the carousel chrome — same width, same height, no extra row. Once the upload finalizes the prop clears and the slide is replaced by the real `MediaRecord`.

**Mirror this for photos/videos in MediaCarousel:**
1. Add a new prop to `MediaCarousel`: `pendingUploads?: ReadonlyArray<PendingMediaUpload>` (or similar shape — see `pin-state.ts` `PendingMediaUpload` type).
2. Inside the carousel's body, treat `items.length + pendingUploads.length` as the total. For the synthetic slides, render an `<UploadingThumb>` placeholder (matching the 56px / 80px thumb dimensions, with a centered spinner + filename or "Uploading…").
3. Carousel chrome (chevrons + counter) should already work since it iterates the merged total.
4. In `popup.tsx`, drop the `<ul>` of `pendingMediaUploads` from the Media tab body. Pass `pendingMediaUploads` through to `MediaCarousel` instead. Keep the failed-upload error row visible somehow — maybe a floating toast at the popup footer, OR an error overlay on the synthetic slide with a "Retry / Dismiss" pair.
5. Don't break the optimistic confirm path — when `MEDIA_UPLOAD_CONFIRMED` fires, the corresponding pending entry exits `pendingMediaUploads` and a new `MediaRecord` enters `confirmedMedia`. The user should see the synthetic slide morph into a real photo without the carousel jumping. Test this by intentionally throttling the network in DevTools.

Files relevant:
- `apps/web/src/components/viewer/pin-layer/media-carousel.tsx` — needs new `pendingUploads` prop + synthetic slide rendering.
- `apps/web/src/components/viewer/pin-layer/popup.tsx` Media tab body — drop the `<ul>`, pass `pendingMediaUploads` to the carousel instead.
- `apps/web/src/components/viewer/pin-layer/audio-carousel.tsx` — DO NOT MODIFY. Use it ONLY as a reference pattern. The user explicitly told me to leave it alone.

## Strict guardrails for the next session

- **DO NOT REFORMAT or refactor `audio-carousel.tsx`** beyond mirror-pattern reads. The user has it the way they want it.
- Read every file you're about to touch BEFORE editing — there are uncommitted user changes on top of HEAD that won't show in `git log`.
- Per `feedback_debug_when_asking_test.md`: every "please test" ask must include scoped `[upload:*]` / `[media-carousel:*]` console.log seams added FIRST so the next Ctrl+Shift+L dump can root-cause if anything is still broken.
- After any meaningful code change: `npx tsc --noEmit` (clean) + `npx vitest run` (143/143) before committing.
- Atomic commits per fix; commit messages prefixed with `fix(03.5-09l):` and `feat(03.5-09m):` (next two slots in the series).

## When the work is done — to advance Phase 03.5

1. Re-walk Plan 09 (`03-VERIFICATION-WALK.md`) — confirm media + audio + notes flows all clean.
2. Run **Plan 10** (`03.5-10-strip-diagnostic-logs-PLAN.md`) — strip every `[pin:*]`, `[popup:*]`, `[tiptap:*]`, `[sidebar:*]`, `[draw:*]`, `[image-resize:*]`, `[toolbar:*]`, `[notes:*]`, `[upload:*]`, `[media-action:*]`, `[audio:*]` seam.
3. Run **Plan 11** (`03.5-11-combined-reconciliation-PLAN.md`) — Phase 03 + 03.5 combined reconciliation, mark phase done.

## Files to read first in the next session (in this order)

1. This handoff (`.claudehelper/HANDOFF.md`).
2. `Logs/2026-04-30T19-24-11-098/terminal.log` line 2371 — the 502 failure context.
3. `apps/web/src/components/viewer/pin-layer/audio-carousel.tsx` (uncommitted) — for the "in-carousel slide" reference pattern.
4. `apps/web/src/lib/pin-media.ts` — current XHR PUT loop, where the retry needs to land.
5. `apps/web/src/components/viewer/pin-layer/popup.tsx` Media tab body (~line 740+) — where the upload status `<ul>` needs to be removed.
6. `apps/web/src/components/viewer/pin-layer/pin-state.ts` — reducer actions for media upload lifecycle.
7. `apps/web/src/components/viewer/pin-layer/media-carousel.tsx` — needs the new `pendingUploads` prop + synthetic slide.
8. `apps/web/src/app/actions.ts` `createSignedUploadUrlForPinMediaAction` (~line 970) — for the rollback-on-PUT-failure plan.

## Tree state

- Working tree DIRTY with intentional user/linter edits on the 5 files listed at top. **DO NOT** stash, reset, or `git checkout --` them.
- Vitest 143/143 green at `7d8ead4`. Have not re-run after the user's uncommitted edits.
- `npx tsc --noEmit` clean at `7d8ead4`. Re-verify after touching any of the 5 dirty files.
- Dev server runnable from `apps/web` via `npm run dev` (background ID was `bo2tlxj8g`, may have died with port-3000 conflict — restart with `cd apps/web && npm run dev`).
- Ctrl+Shift+L still captures console + network + dev-server log into `Logs/<timestamp>/`.

## Floor-plan drawing manual test (VIEW-08)

Diagnostic seam prefix: `[draw:canvas:*]` (stripped at next phase close per Plan 10).
Active seams:
- `[draw:canvas:hydrate]` — initial render, totalStrokes count.
- `[draw:canvas:tool-active]` — fires when user switches into pen / highlighter / eraser.
- `[draw:canvas:stroke-start]` — pointerdown captured, kind + start coords.
- `[draw:canvas:stroke-point]` — every 10th pointermove (rate-limited so the dump stays readable).
- `[draw:canvas:stroke-end]` — pointerup, point count + tempId before save.
- `[draw:canvas:stroke-saved]` — server confirmed insert, real annotationId in hand.
- `[draw:canvas:stroke-save-failed]` — rollback on save failure with reason.
- `[draw:canvas:erase-clicked]` / `[draw:canvas:erase-confirmed]` — eraser tool path.

5-step smoke:
1. Open a walkthrough with a PDF / image floor plan; toolbar's pen icon (P hotkey) should be enabled.
2. Click pen → cursor changes to crosshair → drag a stroke across the canvas. Confirm `[draw:canvas:stroke-start]` and `[draw:canvas:stroke-end]` fire, then `[draw:canvas:stroke-saved]` lands within ~500ms. The stroke renders at solid black 2px.
3. Click highlighter (H hotkey) → drag → confirm same lifecycle, but the rendered stroke is yellow `#fde047` at 40% opacity, 12px wide.
4. Reload the page. Strokes persist (verify with `[draw:canvas:hydrate]` showing totalStrokes ≥ 2).
5. Click eraser → click on one of the existing strokes → it disappears immediately. `[draw:canvas:erase-clicked]` then `[draw:canvas:erase-confirmed]` confirm the soft-delete. Reload — the deleted stroke stays gone; the other stays.

Files added this session:
- `supabase/migrations/20260430213000_canvas_annotations.sql` — `public.annotations` table + RLS (idempotent — a parallel agent had pushed an identical schema at `20260430203000` before this file landed).
- `apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx` — portal-style per-page SVG with pointer-event capture.
- `apps/web/src/components/viewer/stroke-layer/stroke-path.ts` — pure `pointsToSvgPath(points, w, h)` helper.
- `apps/web/src/components/viewer/stroke-layer/stroke-path.test.ts` — 8 vitest cases for the helper.

Files modified:
- `apps/web/src/app/actions.ts` — added `createAnnotationAction`, `updateAnnotationAction`, `deleteAnnotationAction` + their input/result types and a shared `validateStroke` helper. No `revalidatePath` (matches Phase 03.5 chassis).
- `apps/web/src/lib/walkthroughs.ts` — `getWalkthroughDetails` now fetches annotations and exposes `annotationsByPage: Record<\`${floorId}:${pageIndex}\`, AnnotationRecord[]>` on the returned `WalkthroughDetails`.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — mounts `<StrokeLayer>` next to `<PinLayer>` so it gets the same per-page portal targets.

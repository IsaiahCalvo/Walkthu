# Walkthrough AI Handoff

Date: 2026-04-25
Repo root: `C:\Users\icalvo\Documents\Codex\Walkthrough`
Purpose: detailed handoff for another AI model to continue the build without re-discovering the current state.

## 1. Executive Summary

This repo has already been converted into a Phase 1 monorepo for the walkthrough product:

- `apps/web`: Next 16 web companion for setup and review
- `apps/mobile`: Expo 55 mobile app for offline-first field capture
- `packages/shared`: shared types and helper logic
- `supabase`: schema, RLS, and storage migrations

The most recent product-direction change from the user is important:

- The creation flow should be upload-first.
- The user does not want to be forced to enter a walkthrough name before uploading.
- The initial file upload should behave more like Acrobat: upload/open first, organize later.
- Name should auto-derive from the uploaded filename.
- Address should be optional and editable later.
- The user found the separate startup field for "First floor name" or "Plan label" confusing and unnecessary.

That UX change has already been implemented on the web app home page.

The most recent bug being worked on was:

- User uploaded a PDF and did not see it in the walkthrough detail screen.

The likely root cause was fixed in code:

- floor assets now get signed URLs regardless of format
- PDF assets now render in the walkthrough detail page with an `iframe`

That fix has been built, linted, and typechecked, but it still needs a simple visual confirmation in the browser after refresh.

## 2. Hard Rules And Local Conventions

### 2.1 Next.js warning from AGENTS.md

This repo includes an explicit instruction:

- before changing Next.js code, read the relevant guide in `node_modules/next/dist/docs/`
- this Next version should not be treated like older training-data-era Next

This matters in practice because this repo uses:

- Next `16.2.4`
- `proxy.ts`, not old middleware conventions

Relevant web entrypoint:

- `apps/web/src/proxy.ts`

### 2.2 Git state warning

The git worktree is intentionally dirty because the original single-app layout was moved into a monorepo.

Current high-level git status pattern:

- root `src/` files deleted
- new `apps/`, `packages/`, and `supabase/` trees added
- root config files updated

Do not "clean up" by reverting these changes.

## 3. Current Product Scope

### 3.1 Goal

Build a mobile-first walkthrough system where:

- setup happens on desktop/web
- field capture happens on mobile
- capture is offline-first
- original media/audio remain source of truth
- sync happens back to Supabase

### 3.2 Phase 1 actually implemented

Current implementation is a real vertical slice, but still a Phase 1 scaffold, not a polished production app.

Implemented at least in baseline form:

- Supabase auth on web and mobile
- walkthrough creation from uploaded PDF/image
- walkthrough auto-naming from filename
- walkthrough detail page with editable name/address
- floor upload on detail page
- read-only viewer invite UI
- mobile cached walkthrough list
- local SQLite metadata storage
- local filesystem walkthrough folder layout
- master audio start/stop on mobile
- node placement on mobile
- typed notes on mobile
- copy/paste note helpers on mobile
- photo/video capture on mobile
- local outbox sync on mobile
- shared helper tests

Not implemented yet or only scaffolded:

- PDF rasterization pipeline for mobile canvas use
- real canvas pan/zoom with actual floor rendering on mobile
- stylus/freehand note editing UI
- transcript generation
- action items
- playback timeline
- movement tracking
- polished conflict UI
- full resumable upload integration in all flows
- real device validation for background recording

## 4. Repo Structure

Top-level layout:

```text
apps/
  mobile/
  web/
packages/
  shared/
supabase/
docs/
```

Key root files:

- `package.json`
- `README.md`
- `AGENTS.md`
- `.env.local`
- `web-dev-3001.out.log`
- `web-dev-3001.err.log`

## 5. Environment And Tooling

### 5.1 Root workspace scripts

Root `package.json` exposes:

- `npm run dev`
- `npm run dev:web`
- `npm run dev:mobile`
- `npm run build`
- `npm run lint`
- `npm run test`
- `npm run typecheck`

### 5.2 Package versions

Web:

- Next `16.2.4`
- React `19.2.4`
- `@supabase/ssr`
- `@supabase/supabase-js`

Mobile:

- Expo `55.0.17`
- React Native `0.85.2`
- `expo-audio`
- `expo-camera`
- `expo-file-system`
- `expo-sqlite`
- `tus-js-client`

Shared:

- TypeScript package with Vitest tests

### 5.3 Important caveat about typecheck

There is a known race if `next build` and `tsc --noEmit` run in parallel against the web app:

- `tsc` can fail temporarily because `.next/types/...` is being regenerated

If web typecheck looks broken unexpectedly:

1. run `npm run build -w @walkthrough/web`
2. then rerun `npm run typecheck -w @walkthrough/web` by itself

When run alone, web typecheck has passed.

## 6. Supabase State

### 6.1 Linked project

Supabase is already linked to:

- project: Walkthru's first one. Retired: Walkthru now uses the suite's shared database (see `docs/SIGN-IN.md`).

### 6.2 Applied migrations

Current migrations in `supabase/migrations`:

- `20260425153252_phase1_capture_schema.sql`
- `20260425162708_fix_phase1_advisor_warnings.sql`
- `20260425162838_tighten_invite_email_policies.sql`

These have already been applied to the linked remote project.

### 6.3 Verified Supabase outcomes from prior execution

Previously verified in this repo:

- migration list is in sync locally and remotely
- `walkthrough-assets` private bucket exists
- security advisor returned no security issues

Remaining non-blocking advisory noise was performance-oriented, not security-oriented:

- multiple permissive policies warning
- stubborn `auth_rls_initplan` suggestions on:
  - `walkthroughs_shared_select`
  - `walkthrough_shares_invitee_select`

No active security blocker was left from Supabase advisor output.

### 6.4 Schema shape

Main implemented tables:

- `profiles`
- `walkthroughs`
- `walkthrough_shares`
- `floors`
- `floor_assets`
- `node_types`
- `nodes`
- `notes`
- `note_links`
- `media_assets`
- `audio_recordings`
- `audio_ranges`
- `sync_operations`
- `sync_conflicts`

Future scaffolding tables already exist:

- `transcripts`
- `action_items`
- `movement_paths`
- `templates`

### 6.5 Storage bucket model

Private bucket:

- `walkthrough-assets`

Storage paths are built through shared helpers and follow this pattern:

```text
{ownerId}/{walkthroughId}/{kind}/{fileId}/v{version}/{filename}
```

Source of truth:

- `packages/shared/src/storage.ts`
- `apps/web/src/lib/floor-assets.ts`

## 7. Shared Package Status

Shared package path:

- `packages/shared`

Exports:

- `audio`
- `notes`
- `naming`
- `storage`
- `sync`
- `types`

Key files:

- `packages/shared/src/audio.ts`
- `packages/shared/src/notes.ts`
- `packages/shared/src/naming.ts`
- `packages/shared/src/storage.ts`
- `packages/shared/src/sync.ts`
- `packages/shared/src/types.ts`

Current helper responsibilities:

- audio range construction
- capture window calculation around media timestamps
- note-selection linking
- walkthrough local folder layout
- storage path generation
- sync conflict object generation
- filename-to-walkthrough-name derivation

Tests currently present:

- `audio.test.ts`
- `notes.test.ts`
- `storage.test.ts`
- `sync.test.ts`
- `naming.test.ts`

Important recent UX helper:

- `packages/shared/src/naming.ts`

Behavior:

- `"West Wing Level 1.pdf"` becomes `"West Wing Level 1"`
- empty file name falls back to `"Untitled walkthrough"`

## 8. Web App Status

Web app path:

- `apps/web`

### 8.1 Important entrypoints

- `apps/web/src/proxy.ts`
- `apps/web/src/app/layout.tsx`
- `apps/web/src/app/page.tsx`
- `apps/web/src/app/actions.ts`
- `apps/web/src/app/auth/page.tsx`
- `apps/web/src/app/auth/actions.ts`
- `apps/web/src/app/walkthroughs/[id]/page.tsx`
- `apps/web/src/lib/auth.ts`
- `apps/web/src/lib/walkthroughs.ts`
- `apps/web/src/lib/floor-assets.ts`
- `apps/web/src/utils/supabase/server.ts`
- `apps/web/src/utils/supabase/client.ts`
- `apps/web/src/utils/supabase/middleware.ts`

### 8.2 Home page current behavior

Current home page for signed-in users:

- lists walkthroughs
- shows a right-side create panel
- create panel is now upload-first
- only required field is the uploaded file

Current create panel copy is intentionally aligned to the user request:

- upload a PDF, floor plan image, or overhead shot
- auto-name from file
- rename and add address later
- preserve originals

File:

- `apps/web/src/app/page.tsx`

### 8.3 Create walkthrough action current behavior

`createWalkthroughAction` in `apps/web/src/app/actions.ts` now:

1. requires `floorPlan`
2. derives the walkthrough name from the file name
3. creates the walkthrough with `address: null`
4. inserts a default node type
5. uploads the initial floor plan
6. redirects directly to the walkthrough detail page

Important detail:

- initial `floorName` is set equal to the derived walkthrough name
- there is no separate startup naming step anymore

### 8.4 Walkthrough detail page current behavior

Detail page file:

- `apps/web/src/app/walkthroughs/[id]/page.tsx`

Current sections:

- summary header with counts
- floor asset review area
- details form
- add floor source form
- read-only sharing form
- basic synced content lists for nodes, media, notes

The details form is now the intended place to edit:

- walkthrough name
- address

### 8.5 PDF preview bug and current fix

The user previously uploaded a PDF and did not see it.

What was wrong:

- the detail page logic effectively behaved like only image assets were previewable
- the source upload existed in storage and the row existed in Supabase, but the preview flow did not expose it properly

What was changed:

1. `apps/web/src/lib/walkthroughs.ts`
   - now signs URLs for all floor assets, not only renderable images

2. `apps/web/src/app/walkthroughs/[id]/page.tsx`
   - added `AssetPreview`
   - PDFs render in an `iframe`
   - images still render with `next/image`
   - PDF preview also gets an `Open PDF` link

Current PDF preview implementation:

```text
iframe src = {signedUrl}#toolbar=1&navpanes=0&view=FitH
```

Important next step:

- visually confirm this in the browser after refresh

This is the highest-priority immediate UI validation item.

### 8.6 Hydration mismatch fix

There was a hydration warning caused by browser extensions mutating the DOM before React hydrated:

- extension-added attribute on `<html>`
- extension-added class on `<body>`

Fix already applied:

- `suppressHydrationWarning` added on root `html` and `body`

File:

- `apps/web/src/app/layout.tsx`

### 8.7 Current web caveats

1. `apps/web/src/app/walkthroughs/[id]/page.tsx` has visible encoding artifacts like `Â·` in strings.  
   This is cosmetic but should be cleaned up.

2. The detail page still has an "Add floor source" form that asks for:
   - floor name
   - level index

   This is reasonable for adding additional floors later, but the home page startup flow no longer asks for that upfront.

3. PDF preview exists on the review page, but there is still no rasterization worker producing mobile-friendly derived floor images.

## 9. Mobile App Status

Mobile app path:

- `apps/mobile`

### 9.1 Important mobile entrypoints

- `apps/mobile/src/App.tsx`
- `apps/mobile/src/features/auth/AuthScreen.tsx`
- `apps/mobile/src/features/dashboard/DashboardScreen.tsx`
- `apps/mobile/src/features/capture/CaptureScreen.tsx`
- `apps/mobile/src/features/capture/CameraCapture.tsx`
- `apps/mobile/src/storage/localDatabase.ts`
- `apps/mobile/src/storage/walkthroughFiles.ts`
- `apps/mobile/src/sync/syncQueue.ts`
- `apps/mobile/src/sync/resumableUpload.ts`
- `apps/mobile/src/lib/supabase.ts`
- `apps/mobile/src/lib/env.ts`

### 9.2 Current mobile flow

App switches between:

- auth screen if no session
- dashboard if authenticated and no active walkthrough selected
- capture screen when a walkthrough is opened

File:

- `apps/mobile/src/App.tsx`

### 9.3 Dashboard current behavior

Dashboard:

- initializes SQLite
- pulls walkthroughs from Supabase
- caches them locally
- attempts outbox sync
- displays cached walkthrough list

Key file:

- `apps/mobile/src/features/dashboard/DashboardScreen.tsx`

This is the current mobile entry point for field preparation:

- create on web
- pull to refresh on mobile
- open the cached walkthrough

### 9.4 Local database current behavior

SQLite file:

- `walkthrough.db`

Current tables:

- `walkthroughs`
- `nodes`
- `notes`
- `media_assets`
- `outbox`

Key file:

- `apps/mobile/src/storage/localDatabase.ts`

Current local-first behavior:

- create node -> insert local row first -> enqueue outbox insert
- create note -> insert local row first -> enqueue outbox insert
- create media asset -> insert local row first -> enqueue outbox insert

This is intentionally simple. Conflict preservation logic exists in shared helpers conceptually, but the full end-to-end local/remote merge system is not complete yet.

### 9.5 Walkthrough local folder layout

The app writes walkthrough folders under Expo document storage following the requested Phase 1 layout:

- `walkthrough.json`
- `floorplans/`
- `media/photos/`
- `media/videos/`
- `audio/master.m4a`
- `transcripts/`
- `annotations/`

Key files:

- `packages/shared/src/storage.ts`
- `apps/mobile/src/storage/walkthroughFiles.ts`

### 9.6 Capture screen current behavior

Current capture screen provides:

- start/stop master audio
- elapsed timer
- node placement
- note entry
- note copy/paste
- photo/video capture launch
- manual sync button

Key file:

- `apps/mobile/src/features/capture/CaptureScreen.tsx`

Current limitations:

- floor canvas is just a placeholder area, not yet a real rendered floor/image canvas
- nodes are placed at default center coordinates (`50, 50`)
- there is no drag/drop or actual coordinate selection yet
- no stylus/freehand note canvas yet
- audio range for media is computed locally for context, but not fully persisted into the remote `audio_ranges` table end-to-end

### 9.7 Audio behavior

Current capture screen uses:

- `expo-audio`
- one master recording file copied to local walkthrough path on stop

Relevant implementation:

- `useAudioRecorder`
- `RecordingPresets.HIGH_QUALITY`
- file extension `.m4a`
- background recording flags requested through `setAudioModeAsync`

Important truth:

- real background-safe behavior has not been validated on a real iPhone or Android device yet
- Expo Go is not enough for final confidence

### 9.8 Camera behavior

Camera file:

- `apps/mobile/src/features/capture/CameraCapture.tsx`

Current behavior:

- photo capture
- muted video capture
- `CameraView mode="video" mute`

This matches the Phase 1 principle that video audio should not create separate audio recordings.

### 9.9 Sync behavior

Sync file:

- `apps/mobile/src/sync/syncQueue.ts`

Current sync logic:

- check connectivity with NetInfo
- read queued outbox operations
- `upsert` payloads into Supabase by `id`
- delete successful outbox rows
- increment attempts and store error text on failures

This is enough for a Phase 1 scaffold, but it is not a complete conflict-aware sync engine yet.

## 10. Current UX Decisions From The User

These are not optional; they came directly from user feedback and should be preserved unless the user changes direction again.

### 10.1 Startup flow

The user wants:

- upload first
- no required name at the start
- no required address at the start
- minimal friction

The desired mental model is:

- similar to opening a PDF in Acrobat
- upload/open first
- rename or organize later

### 10.2 File types

The user explicitly wants the first file to be able to be:

- a regular floor plan PDF
- an image file
- an overhead image such as a Google Earth style shot

### 10.3 Metadata timing

The user is fine with:

- auto-saving a reasonable name initially
- editing it later

The user does not want:

- forced naming before the walkthrough exists

### 10.4 Communication style

The user prefers:

- direct answers
- less jargon
- less long technical recaps unless specifically requested

If continuing the UI iteration, explain product decisions plainly.

## 11. Recent Bugs, Fixes, And Observations

### 11.1 Browser extension noise

The browser console included errors from extensions and injected scripts such as:

- Kapture
- Exploratory Tester
- `contentScript.js`

Those are not reliable indicators of bugs in the app itself.

Do not chase those unless a real app-level stack trace points into repo files.

### 11.2 Hydration mismatch

Fixed already. Cause was extension DOM mutation.

### 11.3 Input widths too wide

Adjusted already on the home page.

### 11.4 "First floor name" confusion

Resolved by removing that startup requirement from the home page flow.

### 11.5 PDF preview missing after upload

Code fix implemented, but still needs browser confirmation.

## 12. Verified State From Prior Work

The following had already been verified before this handoff was written:

- shared tests passed
- web typecheck passed when run alone
- web lint passed
- web build passed
- web dev server responded at `http://localhost:3001`
- Supabase project was linked
- remote migrations were applied
- security advisor showed no security issues

One specific note:

- if web typecheck fails immediately after a build-related change, rerun it separately because of the `.next/types` race described above

## 13. Highest-Priority Next Steps

If another AI model picks this up, the recommended execution order is:

1. Visually confirm the PDF preview in the walkthrough detail page.
2. Clean up any UI issues on that detail page once the PDF is visible.
3. Remove encoding artifacts like `Â·`.
4. Decide whether the detail page should show PDFs embedded by default or offer a richer preview frame.
5. Implement a PDF rasterization pipeline so mobile can use raster floor images offline.
6. Improve the mobile canvas from placeholder to real floor rendering plus node placement.
7. Validate background audio on a real device using an Expo development build or standalone build.
8. Strengthen sync and file upload handling beyond simple record upserts.

## 14. Immediate Browser Validation Checklist

When resuming from the current state, use this checklist first:

1. Open `http://localhost:3001`
2. Sign in if needed
3. Open a walkthrough that has a PDF floor asset
4. Confirm the detail page shows:
   - the walkthrough summary
   - at least one floor card
   - the PDF embedded in the main preview area
   - an `Open PDF` link
5. Confirm that image-based floor assets still render normally
6. Confirm that the details form still updates name/address

If the PDF still does not render:

- inspect the signed URL in the rendered HTML
- test opening the `Open PDF` link directly
- check whether the browser blocks the signed URL in an iframe
- if the iframe is blocked, consider switching PDF preview to a direct object/embed strategy or a dedicated document viewer route

## 15. Recommended Technical Follow-Ups

### 15.1 PDF rasterization

Needed because mobile/offline floor rendering should not rely on raw PDF display alone.

Likely future shape:

- keep original PDF in storage
- generate raster derivative(s) after upload
- store derivative in `floor_assets` with kind `raster`
- set `floors.active_asset_id` to the raster asset for mobile/web preview when available

### 15.2 Mobile canvas

Current canvas is placeholder UI only.

Needed upgrades:

- load active floor asset
- pan/zoom
- tap-to-place nodes at actual coordinates
- basic selection state
- eventually note/media overlays

### 15.3 Sync model

Current outbox sync is operational but simplistic.

Needed upgrades:

- explicit version handling on local entities
- better remote fetch + merge path
- conflict record creation using shared helper logic
- file upload queue integration
- preservation of both versions on collision

### 15.4 Audio persistence

Current screen copies the master audio file locally on stop, but remote `audio_recordings` table population is not a finished end-to-end workflow.

Needed upgrades:

- create/update remote `audio_recordings`
- persist duration and started/ended timestamps
- connect node/media time ranges to stored recording IDs

## 16. Files Another Model Should Read First

Start with these in order:

1. `AGENTS.md`
2. `README.md`
3. `package.json`
4. `apps/web/src/proxy.ts`
5. `apps/web/src/app/page.tsx`
6. `apps/web/src/app/actions.ts`
7. `apps/web/src/app/walkthroughs/[id]/page.tsx`
8. `apps/web/src/lib/walkthroughs.ts`
9. `apps/mobile/src/App.tsx`
10. `apps/mobile/src/features/dashboard/DashboardScreen.tsx`
11. `apps/mobile/src/features/capture/CaptureScreen.tsx`
12. `apps/mobile/src/storage/localDatabase.ts`
13. `apps/mobile/src/sync/syncQueue.ts`
14. `packages/shared/src/index.ts`
15. `packages/shared/src/storage.ts`
16. `packages/shared/src/audio.ts`
17. `supabase/migrations/20260425153252_phase1_capture_schema.sql`

## 17. Practical Resume Commands

From repo root:

```powershell
npm run dev:web
```

For mobile:

```powershell
npm run dev:mobile
```

For shared tests:

```powershell
npm run test
```

For web lint:

```powershell
npm run lint -w @walkthrough/web
```

For web typecheck:

```powershell
npm run typecheck -w @walkthrough/web
```

For web build:

```powershell
npm run build -w @walkthrough/web
```

To inspect remote migration status:

```powershell
npx supabase migration list --linked
```

## 18. Current State In One Sentence

This repo is already a working Phase 1 scaffold with Supabase-backed web setup and Expo local-first mobile capture, and the most immediate unfinished item is confirming and polishing the new PDF preview flow after the upload-first UX simplification.

# Codebase Concerns

**Analysis Date:** 2026-04-25

## High Severity

### Encoding Artifacts in UI

**What:** UTF-8 encoding artifacts (e.g., `Â·`) appearing in the walkthrough detail page.

**Files:**
- `apps/web/src/app/walkthroughs/[id]/page.tsx` (line 52 contains literal `·` character)

**Impact:** Visual glitch visible to users; degrades UI polish; may indicate broader encoding/string handling issues.

**Fix approach:**
1. Verify file is saved as UTF-8 without BOM
2. Use `·` or `&middot;` if special characters are intentional
3. Or replace with ASCII equivalent like a pipe `|` or dash `-`
4. Check React/Next rendering pipeline for character encoding configuration

**Severity rationale:** User-facing text corruption is immediately visible and undermines credibility of the app.

---

### PDF Preview Unvalidated in Browser

**What:** PDF preview feature was implemented (iframe + signed URLs) but only confirms that the code compiles and type-checks. No visual validation has been done in a live browser.

**Files:**
- `apps/web/src/app/walkthroughs/[id]/page.tsx` (lines 264-281, `AssetPreview` component)
- `apps/web/src/lib/walkthroughs.ts` (lines 179-186, `signedAssetUrl` function)

**Current implementation:**
```typescript
<iframe
  src={`${asset.signedUrl}#toolbar=1&navpanes=0&view=FitH`}
  title={asset.original_filename}
  className="h-full w-full border-0"
/>
```

**Known risks:**
- Signed URL may expire or be invalid
- Browser may block iframe due to CORS headers
- PDF viewer params might be ignored by some browsers
- Fallback "Open PDF" link may not work if signed URL is invalid

**Fix approach:**
1. Open the web app at `http://localhost:3001` and sign in
2. Create/open a walkthrough with a PDF floor asset
3. Verify the detail page displays:
   - floor card
   - PDF rendering in the main preview area
   - "Open PDF" link is functional
4. If PDF does not render:
   - Inspect the signed URL in browser dev tools
   - Test the signed URL directly in address bar
   - Check console for CORS errors
   - Consider switching to `<embed>` or `<object>` tag instead of iframe
   - Consider a dedicated PDF rendering library (e.g., pdfjs-dist)
5. Confirm image assets (PNG/JPEG) still render normally

**Severity rationale:** This is the most recent user-reported bug fix. Without browser validation, it may still be broken and users will see "file stored but preview cannot be generated."

---

### No PDF Rasterization Pipeline

**What:** Mobile field capture requires floor images to work offline, but there is no system to convert uploaded PDFs to mobile-friendly raster derivatives.

**Files:**
- `apps/web/src/lib/floor-assets.ts` (only handles source PDF/image detection)
- `apps/mobile/src/features/capture/CaptureScreen.tsx` (line 205-219, canvas is placeholder only)

**Impact:**
- Mobile users downloading a PDF walkthrough will see only a text placeholder
- No actual floor plan renders on mobile
- Node placement is disabled (nodes placed at hardcoded `50, 50`)
- Field work is impossible for PDF-based walkthroughs

**Fix approach:**
1. After web upload, trigger a worker (server function or job queue) to rasterize PDF to PNG
2. Store raster derivatives in `floor_assets` with `kind = 'raster'`
3. Set `floors.active_asset_id` to the raster asset
4. Mobile fetches and caches raster image instead of raw PDF
5. Options for rasterization:
   - Backend: use Ghostscript, ImageMagick, or a PDF library (pdfjs-dist)
   - Cloudflare Workers (if using external infrastructure)
   - Supabase Edge Functions

**Severity rationale:** Phase 1 stated PDF rasterization is "not implemented yet." This blocks the entire mobile field experience for PDF-based projects.

---

## Medium Severity

### Mobile Canvas is Placeholder Only

**What:** The floor canvas area exists but does not actually render the floor asset or support coordinate-based node placement.

**Files:**
- `apps/mobile/src/features/capture/CaptureScreen.tsx` (lines 204-220)

**Current behavior:**
```typescript
<View style={styles.canvas}>
  <Text style={styles.canvasLabel}>Floor canvas</Text>
  {nodes.map((node) => (
    <Pressable
      key={node.id}
      onPress={() => setSelectedNodeId(node.id)}
      style={[
        styles.node,
        {
          left: `${node.x}%`,
          top: `${node.y}%`,
        },
      ]}
    />
  ))}
</View>
```

**Issues:**
- Placeholder gray box with no floor image
- Nodes always placed at hardcoded `50, 50` coordinates (see `CaptureScreen.tsx` line 118)
- No pan/zoom support
- No tap-to-place node interaction
- No visual feedback on node selection beyond color change

**Fix approach:**
1. Load the active floor asset (raster image) from local walkthrough folder
2. Render with `Image` component and scale to fit canvas
3. Implement tap-to-place: convert tap coordinates to percentage of canvas size
4. Add pan/zoom using `react-native-gesture-handler`
5. Store node coordinates as percentages (0-100) not pixels
6. Draw nodes with visual labels
7. Highlight selected node with different styling

**Severity rationale:** Field capture is severely limited without visual floor context. Users cannot accurately document spatial information on nodes.

---

### Sync Engine is Simplistic

**What:** The outbox sync system does not handle conflicts, retries with backoff, or file uploads.

**Files:**
- `apps/mobile/src/sync/syncQueue.ts` (lines 24-55)

**Current behavior:**
```typescript
for (const operation of operations) {
  try {
    const payload = JSON.parse(operation.payload) as Record<string, unknown>;
    const { error } = await supabase
      .from(operation.entity)
      .upsert(payload, { onConflict: "id" });

    if (error) {
      throw error;
    }

    await markOutboxSynced(operation.id);
    synced += 1;
  } catch (error) {
    await markOutboxFailed(operation.id, error instanceof Error ? error.message : "Unknown sync error");
  }
}
```

**Gaps:**
- No conflict detection or resolution (silently overwrites with `.upsert()`)
- No exponential backoff on failures; one failure per operation then gives up
- No file upload integration (media/audio sync to storage)
- No version checking before upsert
- Sync happens on-demand only; no automatic periodic sync
- Failed operations stay marked as failed with no retry mechanism

**Fix approach:**
1. Implement version checking: compare local `version` against remote before upsert
2. Create `sync_conflicts` records when versions mismatch (shared helper already exists)
3. Add exponential backoff: retry after 2s, 4s, 8s, etc. (cap at 24h)
4. Integrate file uploads: queue photos/videos/audio into the sync engine
5. Add periodic background sync (e.g., every 5 minutes when connectivity returns)
6. Expose conflict resolution UI to the user

**Severity rationale:** In a real offline-first system, conflicts will happen. Without proper handling, data will be silently lost or overwritten.

---

### No Background Audio Validation on Real Device

**What:** Audio recording requests background recording permissions, but behavior has only been tested in Expo Go, not on a real device with a production build.

**Files:**
- `apps/mobile/src/features/capture/CaptureScreen.tsx` (lines 83-99)
- README.md (line 58-62)

**Current behavior:**
```typescript
await setAudioModeAsync({
  allowsRecording: true,
  playsInSilentMode: true,
  allowsBackgroundRecording: true,
});
```

**Known risks:**
- Expo Go does not enforce all OS-level audio permissions
- Background recording may fail when app is suspended (iOS)
- Audio may be interrupted by phone calls, notifications
- Android might kill the app after inactivity
- No error handling if background recording is rejected

**Fix approach:**
1. Build a production APK (Android) or Ad Hoc build (iOS)
2. Test on physical devices (iPhone + Android phone)
3. Verify audio continues recording when:
   - App is minimized
   - Lock screen is activated
   - Another app plays audio
   - Phone call arrives (answer and hang up)
4. Add error handling: if background recording fails, show clear message
5. Consider fallback to foreground-only recording with user warning

**Severity rationale:** Field workers depend on continuous audio. Silent failure to record is a critical data loss scenario.

---

### Hardcoded Node Coordinates

**What:** When a node is created on mobile, it is always placed at `x=50, y=50` regardless of where the user taps or intends to place it.

**Files:**
- `apps/mobile/src/features/capture/CaptureScreen.tsx` (line 118)

**Current code:**
```typescript
const id = await createNode({
  ownerId: session.user.id,
  walkthroughId: walkthrough.id,
  title: `Node ${index}`,
  x: 50,
  y: 50,
  recordingMs: elapsedMs,
});
```

**Impact:**
- All nodes cluster in the center of the floor plan
- Spatial documentation is meaningless
- Post-walkthrough coordination of findings is impossible

**Fix approach:**
1. Implement tap-to-place in canvas (see "Mobile Canvas is Placeholder Only" above)
2. Convert tap coordinates to percentage (0-100)
3. Pass actual `x, y` to `createNode()`
4. Add ability to drag nodes to move them after placement

**Severity rationale:** Core feature is broken: nodes cannot be placed at their actual locations.

---

### Incomplete RLS Policy Coverage for Shared Walkthroughs

**What:** Shared walkthrough policies rely on expensive subqueries that may cause performance issues and are flagged by Supabase advisor as "init plan" warnings.

**Files:**
- `supabase/migrations/20260425153252_phase1_capture_schema.sql` (lines 413-426, 518-553)

**Current policies:**
```sql
create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (
    exists (
      select 1
      from public.walkthrough_shares shares
      where shares.walkthrough_id = walkthroughs.id
        and shares.revoked_at is null
        and (
          shares.invitee_user_id = (select auth.uid())
          or lower(shares.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
        )
    )
  );
```

**Known issues:**
- Supabase advisor reported `auth_rls_initplan` warnings on `walkthroughs_shared_select` and `walkthrough_shares_invitee_select`
- Advisor suggests these policies are permissive but will cause init plan scans (every row evaluated)
- No actual security blocker was reported, but performance may degrade at scale

**Risk:**
- Query performance on large walkthrough tables
- Potential to expose existence of walkthroughs through response time analysis

**Fix approach:**
1. Profile the policies under load with 1000+ walkthroughs
2. Consider materialized view for frequently-accessed shared walkthroughs
3. Cache shared walkthrough IDs in `profiles` table or separate junction table
4. Switch storage policy to use denormalized `shared_with` column on `walkthroughs` instead of subquery

**Severity rationale:** Not a security vulnerability, but a known performance warning. Phase 1 is acceptable with this trade-off.

---

## Low Severity

### Typecheck/Build Race Condition

**What:** Running `npm run typecheck` and `npm run build` in parallel on the web app can cause temporary typecheck failures due to `.next/types` regeneration.

**Files:**
- Root `package.json` (line 16 runs both together)
- `apps/web/` (Next.js type generation)

**Documented workaround:**
```bash
npm run build -w @walkthrough/web
npm run typecheck -w @walkthrough/web
```

**Impact:**
- CI/CD might report false failures
- Developer experience is confusing

**Fix approach:**
1. Update root `package.json` scripts to run build before typecheck sequentially
2. Or add `--ignore-build` flag to typecheck if Next provides one
3. Document in AGENTS.md

**Severity rationale:** Documented and easy to work around; only affects CI automation and developer flow.

---

### Asset Encoding Format Inconsistency

**What:** Signed URLs are generated with a 1-hour expiry, but there is no mechanism to refresh them or handle expiry gracefully.

**Files:**
- `apps/web/src/lib/walkthroughs.ts` (line 182-183)

**Current code:**
```typescript
const { data } = await supabase.storage
  .from("walkthrough-assets")
  .createSignedUrl(asset.storage_path, 60 * 60);
```

**Issues:**
- Signed URLs expire after 1 hour (3600 seconds)
- Detail page renders URLs once; stale after 1 hour
- User refreshes page after an hour and sees "preview link could not be generated"
- No client-side refresh mechanism

**Fix approach:**
1. Generate URLs with longer expiry (24 hours)
2. Or implement client-side refresh: re-fetch URLs on mount and periodically
3. Or cache URLs in browser localStorage with expiry time
4. Or use Supabase RLS to allow direct bucket access (remove signed URL requirement)

**Severity rationale:** Low impact in practice; users typically review walkthroughs within an hour. Nice-to-have improvement.

---

### Missing Audio Recording Persistence

**What:** Audio file is copied to local walkthrough folder when stopped, but not persisted to remote `audio_recordings` table end-to-end.

**Files:**
- `apps/mobile/src/features/capture/CaptureScreen.tsx` (lines 101-110)
- `apps/mobile/src/sync/syncQueue.ts` (no audio_recordings sync)

**Current behavior:**
```typescript
async function stopRecording() {
  await recorder.stop();
  const uri = recorder.uri;
  setStartedAt(null);

  if (uri) {
    const { absolute } = await ensureWalkthroughFolders(walkthrough.id);
    await FileSystem.copyAsync({ from: uri, to: absolute.masterAudio });
  }
}
```

**Issues:**
- Master audio is stored locally but row is never created in `audio_recordings`
- No metadata (started_at, ended_at, duration) is captured
- Audio ranges are computed for context but not persisted (see `buildAudioRange()` call line 174)
- Sync engine does not upload audio file

**Fix approach:**
1. After `stopRecording()`, create a row in `audio_recordings` with:
   - `started_at` (from `startedAt` state)
   - `ended_at` (current time)
   - `duration_ms` (elapsed time)
   - `storage_path` (placeholder until sync)
   - Enqueue outbox operation
2. Implement audio file upload in sync engine (see "Sync Engine is Simplistic")
3. Persist `audio_ranges` with actual recording ID after sync completes

**Severity rationale:** Audio is core to the product, but this is unfinished Phase 1 scaffolding.

---

### Signed URL Not Cached or Refreshed

**What:** `floor_assets.signedUrl` is computed fresh on every page load, but URLs expire after 1 hour.

**Files:**
- `apps/web/src/lib/walkthroughs.ts` (lines 156-166, generates URLs for every asset)

**Impact:**
- Unnecessary Supabase API calls
- URLs become stale after 1 hour if page is not refreshed

**Fix approach:**
1. Cache signed URLs in React state with expiry timestamp
2. Refresh only if URL is older than 50 minutes
3. Or use server-side caching with similar logic

**Severity rationale:** Nice-to-have performance optimization.

---

## Technical Debt & Future Work

### Storage Policy Does Not Cover Viewers

**What:** Shared viewers can read metadata but cannot read files from storage bucket (no viewer policy).

**Files:**
- `supabase/migrations/20260425153252_phase1_capture_schema.sql` (lines 561-591)

**Current policies:**
- `walkthrough_assets_owner_select` (owner only)
- `walkthrough_assets_shared_select` (exists but requires `auth.uid()`, not invitee)

**Impact:**
- Viewers invited via email cannot view floor plan images or PDFs even though they can see the walkthrough metadata
- This is intentional for Phase 1 (viewers are read-only, sharing is not fully baked)

**Future work:**
- Create invitee-specific storage policy that checks `walkthrough_shares` table
- Test with multiple users

---

### No Conflict UI

**What:** `sync_conflicts` table exists, but there is no UI to show or resolve conflicts to users.

**Files:**
- `supabase/migrations/20260425153252_phase1_capture_schema.sql` (lines 238-251)
- `packages/shared/src/sync.ts` (has helper to generate conflict records)
- Mobile app (no UI)
- Web app (no UI)

**Future work:**
- Create conflict resolution modal
- Show local vs. remote versions
- Let user choose which version to keep
- Implement in Phase 2 when multi-user editing is more common

---

### No Resumable Upload for Large Files

**What:** Large floor plan PDFs and media files upload in a single request with no resumption or chunking.

**Files:**
- `apps/web/src/app/actions.ts` (file upload via Supabase SDK)
- `apps/mobile/src/sync/resumableUpload.ts` (file exists but not integrated into sync engine)

**Impact:**
- Large uploads may timeout on slow connections
- No progress feedback to user
- Failure requires re-uploading entire file

**Future work:**
- Integrate tus-js-client (already in mobile dependencies) into sync engine
- Add progress bar for uploads
- Implement chunked upload with resumption

---

## Summary by Category

**User-Facing Bugs:** Encoding artifacts, PDF preview unvalidated, hardcoded node coordinates
**Missing Core Features:** PDF rasterization, mobile canvas rendering, coordinate-based node placement
**System Issues:** Simplistic sync, no conflict handling, no background audio validation
**Performance Warnings:** RLS subqueries flagged by advisor
**Nice-to-Have Improvements:** Signed URL caching, longer URL expiry, conflict UI

**Highest-Priority Fixes (by user impact):**
1. Validate PDF preview works in browser
2. Clean up encoding artifacts (quick win)
3. Implement PDF rasterization for mobile
4. Implement real mobile canvas and tap-to-place nodes
5. Add version-aware conflict detection to sync engine
6. Test background audio on real device

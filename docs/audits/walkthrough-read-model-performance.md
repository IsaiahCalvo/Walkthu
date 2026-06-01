# Walkthrough Read Model Performance Audit

Date: 2026-05-30
Issue: KAL-129
Scope: read-only audit of walkthrough read-model, route loaders, server actions, Supabase helpers, and migrations. No runtime code changes.

## Current Status Update

Several high-priority items from this audit have since landed:

- Home cards now read through the paginated `get_walkthrough_home_summary`
  RPC instead of fetching raw child rows for every visible walkthrough.
- Public share reads now use the token-bound `get_public_share_walkthrough`
  RPC; public execute access was revoked from the old id-only
  `get_walkthrough_for_share(uuid)` function.
- Owner walkthrough detail now loads scoped node types and only template rows
  referenced by those node types.
- Storage signing now has request-scope batching, memoization, signed URL
  expiry metadata, and viewer refresh helpers.
- Transcript bodies, transcript cues, transcript insights, action items, and
  annotations are no longer loaded into the initial owner detail payload.
- Public share assembly starts floor-asset and media signed URL work together,
  allowing the storage signer to batch both groups.
- Owner detail and refresh endpoints now rely on RLS for org-visible child rows
  instead of adding owner-only filters to notes, audio ranges, transcript cues,
  floor assets, media assets, and node-type icons.
- Active-row composite indexes now cover the current read-model filter/order
  patterns for walkthrough detail, home-summary aggregation, transcript
  context, template reads, and signed-URL refresh lookups.

Remaining database/read-model work should focus on measured query plans,
larger action-level owner-versus-organization semantics, and pending-upload
schema decisions.

## Executive Summary

At the time of the original audit, opening an owner walkthrough cost up to 15 database/PostgREST reads before the viewer received its payload, plus storage fanout proportional to floor assets, media assets, node-type icons, and transcript rows. The large-walkthrough risk was not one obvious per-node DB N+1. It was wide parallel reads, unbounded per-asset signed URL generation, transcript downloads per transcript, and "load everything up front" detail data for annotations, notes, media, templates, and historical recordings.

Highest-risk correctness finding: `get_walkthrough_for_share(p_walkthrough_id)` is granted to `anon` and `authenticated`, but it accepts only a walkthrough id and does not validate a share token inside the database function. The app route calls it only after `resolve_share_link`, but the RPC itself can be called directly with any guessed UUID. Replace it with a token-bound full-share RPC and revoke the id-only public function.

Highest-risk performance finding: the home list does not aggregate in SQL. It fetches all floors, nodes, notes, photo rows, completed audio rows, and embedded floor assets for every visible walkthrough to compute counts and thumbnails.

## Fetch-Flow Map

### Home walkthrough list

1. `apps/web/src/app/page.tsx:7` reads auth claims with `getCurrentUser`.
2. `apps/web/src/app/page.tsx:46` runs `getWalkthroughs()` and `getTemplates()` in parallel.
3. `apps/web/src/lib/walkthrough-read-model/list.ts:8` loads visible walkthrough rows.
4. `apps/web/src/lib/walkthrough-read-model/list.ts:27` then runs five parallel child-table reads for floors, nodes, notes, photo media, and completed audio.
5. `apps/web/src/lib/walkthrough-read-model/list.ts:125` signs one thumbnail asset per walkthrough, when present.
6. `apps/web/src/lib/walkthrough-read-model/templates.ts:8` loads templates and global node types, then `templates.ts:29` signs node-type icons.

Home baseline: 8 database reads after auth, plus up to one thumbnail signed URL per walkthrough and one icon signed URL per icon-bearing global node type.

### Owner walkthrough detail

1. `apps/web/src/app/walkthroughs/[id]/page.tsx:19` requires a user.
2. `apps/web/src/app/walkthroughs/[id]/page.tsx:21` calls `getWalkthroughDetails(id)`.
3. `apps/web/src/lib/walkthrough-read-model/details.ts:47` reads the walkthrough row.
4. `apps/web/src/lib/walkthrough-read-model/details.ts:78` runs 11 parallel reads: floors with floor assets, shares, nodes, node types, templates, media, notes, audio recordings, transcripts, transcript insights, and action items.
5. `apps/web/src/lib/walkthrough-read-model/details.ts:181` signs floor asset URLs. PDFs get the local proxy path from `storage-urls.ts:4`; non-PDF assets get Supabase signed URLs.
6. `apps/web/src/lib/walkthrough-read-model/details.ts:203` signs node-type icon URLs.
7. `apps/web/src/lib/walkthrough-read-model/details.ts:210` maps every media row and signs each media URL.
8. `apps/web/src/lib/walkthrough-read-model/details.ts:265` optionally loads audio ranges for the playback recording.
9. `apps/web/src/lib/walkthrough-read-model/details.ts:272` downloads every transcript text blob from storage.
10. `apps/web/src/lib/walkthrough-read-model/details.ts:274` optionally loads transcript cues.
11. `apps/web/src/lib/walkthrough-read-model/details.ts:295` loads all annotations for the walkthrough.
12. `apps/web/src/components/tab-shell/walkthrough-mount.tsx:27` stores the payload in `window.__walkthroughPayloadRegistry`.
13. `apps/web/src/components/tab-shell/tab-shell.tsx:258` merges that payload into the always-mounted viewer registry.

Owner detail maximum for a large walkthrough with playback, transcripts, cues, and annotations: 15 database reads, plus `O(nonPdfFloorAssets + mediaAssets + nodeTypeIcons + transcriptRows)` storage calls. PDF rendering later adds per-PDF proxy calls.

### Warm detail API and client cache

1. `apps/web/src/components/tab-shell/tab-shell.tsx:154` warms any open walkthrough tab missing from the viewer registry.
2. `apps/web/src/components/tab-shell/tab-shell.tsx:108` fetches `/api/walkthroughs/:id/details` with `cache: "no-store"`.
3. `apps/web/src/app/api/walkthroughs/[id]/details/route.ts:6` is force-dynamic and `route.ts:17` calls the same `getWalkthroughDetails`.
4. `apps/web/src/components/tab-shell/tab-shell.tsx:128` writes the result to `window.__walkthroughPayloadRegistry`.
5. `apps/web/src/components/tab-shell/tab-shell.tsx:251` removes cached viewer payload only when the tab closes.

Cache boundary: the server route has no cache; the client registry is in-memory and has no signed-URL expiry awareness.

### Public shared walkthrough

1. `apps/web/src/app/shared/[token]/page.tsx:44` resolves the token through `resolveShareLink`.
2. `apps/web/src/lib/share-links-server.ts:28` calls `resolve_share_link`, which increments `view_count`.
3. `apps/web/src/app/shared/[token]/page.tsx:106` calls `get_walkthrough_for_share`.
4. `apps/web/src/app/shared/[token]/page.tsx:145` optionally creates a service-role client. Without it, nested reads can return empty arrays for anonymous users.
5. `apps/web/src/app/shared/[token]/page.tsx:148` runs seven parallel table reads: floors, nodes, media, notes, audio recordings, transcripts, and action items.
6. `apps/web/src/app/shared/[token]/page.tsx:204` signs every floor asset URL.
7. `apps/web/src/app/shared/[token]/page.tsx:246` signs every media URL.
8. `apps/web/src/app/shared/[token]/page.tsx:327` reads `share_links` metadata if the service client exists.

Shared detail maximum: 2 RPC calls plus 7 table reads plus 1 metadata read when service role is configured, and `O(floorAssets + mediaAssets)` signed URL calls. It does not load node types, templates, transcript text, transcript cues, transcript insights, audio ranges, or annotations.

### PDF floor asset proxy

Owner mode avoids direct signed URLs for PDFs. `apps/web/src/lib/walkthrough-read-model/storage-urls.ts:5` returns `/api/floor-assets/:assetId/file` for PDFs.

The proxy reads the floor asset row at `apps/web/src/app/api/floor-assets/[assetId]/file/route.ts:60`, downloads the full PDF at `route.ts:197`, caches bytes in a process-local map for 5 minutes at `route.ts:23`, and serves byte ranges from memory at `route.ts:126`. This improves repeated range requests but can become memory-heavy with several large PDFs open across users or tabs.

## Query Inventory By Surface

| Surface | Code reference | Database reads | Storage calls | Notes |
| --- | --- | ---: | ---: | --- |
| Home list | `list.ts:8`, `list.ts:27` | 6 | `<= walkthrough count` thumbnail signs | Child stats load raw rows instead of grouped counts. |
| Home templates | `templates.ts:8` | 2 | `<= icon count` icon signs | Loads global node types only. |
| Owner detail base | `details.ts:47`, `details.ts:78` | 12 | 0 before mapping | Reads all major child tables in parallel. |
| Owner detail mapping | `details.ts:181`, `details.ts:203`, `details.ts:210` | 0 | `A + I + M` signed URLs | One storage sign per non-PDF asset, icon, and media row. |
| Owner detail follow-up | `details.ts:265`, `details.ts:272`, `details.ts:274`, `details.ts:295` | up to 3 | `T` transcript downloads | Audio ranges and cues are conditional; annotations always load. |
| Warm API | `route.ts:17` | same as owner detail | same as owner detail | `cache: "no-store"` on the client. |
| Shared route | `shared/[token]/page.tsx:44`, `:106`, `:148`, `:327` | 9 to 10 | `A + M` signed URLs | Uses service role for nested data when configured. |
| PDF proxy | `floor-assets/[assetId]/file/route.ts:60`, `:197` | 1 per asset request | 1 download on cache miss | Process-local 5 minute byte cache. |
| Upload actions | `walkthrough-upload-actions.ts:260`, `:458` | many writes and lookups | signed upload, download verify | Metadata rows are inserted before upload URL is issued. |
| Pin/global media actions | `media-actions.ts:92`, `:187`, `:325` | node/walkthrough lookup plus media write/read | signed upload/read | Quota check lists storage prefix first. |
| Recording actions | `audio-actions.ts:294`, `:590` | recording lookup/update | signed upload/read | Recording read URL is generated on demand. |
| Transcript actions | `transcript-actions.ts:46`, `:312`, `:388` | recording/transcript/insight reads and writes | audio download, transcript upload | Regenerates cues and transcript text storage. |
| Annotation actions | `annotation-actions.ts:74`, `:130`, `:155` | writes plus returned row | none | No route revalidation; optimistic client state owns UI. |
| Share actions | `share-actions.ts:111`, `:186`, `:247` | share link CRUD | none | Public link table indexed by token and walkthrough. |

## Suspected N+1 And Over-Fetching Risks

1. Home stats over-fetch child rows.
   - Evidence: `list.ts:27` reads all floors, nodes, notes, photo media, and completed audio rows for all visible walkthrough ids.
   - Risk: home cost grows with total child row count, not number of walkthrough cards.
   - Fix lane: app code plus likely SQL RPC/view. Return grouped counts and one thumbnail asset per walkthrough.

2. Home floors query embeds every floor asset.
   - Evidence: `list.ts:30` selects `floor_assets(...storage_path, original_filename, width, height)` for every floor.
   - Risk: one thumbnail per walkthrough needs one active or first asset, not every asset on every floor.
   - Fix lane: read model plus aggregate RPC or a thumbnail materialized field/view.

3. Owner detail loads all visible node types before filtering in JavaScript.
   - Evidence: `details.ts:115` has no walkthrough or template filter; `details.ts:200` filters to current walkthrough or global rows after the query.
   - Risk: large template libraries and org-visible node types inflate every walkthrough open.
   - Fix lane: app-code-only if PostgREST filters can express `walkthrough_id is null OR walkthrough_id = id`; migration only if indexing needs change.

4. Owner detail loads all templates for every walkthrough.
   - Evidence: `details.ts:120` selects all non-deleted templates and `details.ts:204` attaches only node types already filtered.
   - Risk: viewer detail payload carries template records that may not be needed by the opened walkthrough.
   - Fix lane: app-code-only after confirming NodeDock needs. If it only needs node types, omit templates from detail or lazy-load templates.

5. Signed URL generation is per row and unbounded.
   - Evidence: `storage-urls.ts:27` signs icons with `Promise.all`, `details-mappers.ts:120` signs media with `Promise.all`, and `details.ts:181` signs nested floor assets with nested `Promise.all`.
   - Risk: opening a media-heavy walkthrough can fan out hundreds of storage signing requests at once.
   - Fix lane: app-code-only. Batch by bucket with `createSignedUrls` or add bounded concurrency and request-scope memoization.

6. Transcript text downloads are one storage request per transcript row.
   - Evidence: `details-transcripts.ts:42` calls storage `download` inside `Promise.all`.
   - Risk: multiple historical recordings multiply storage calls even if the UI initially shows only the latest transcript.
   - Fix lane: app-code-only. Load latest cleaned transcript in the detail payload and lazy-load historical transcript bodies.

7. Annotations load all stroke JSON at open.
   - Evidence: `details-annotations.ts:29` selects all annotations for the walkthrough, including the full `stroke` JSON.
   - Risk: drawing-heavy PDFs can produce a large initial payload even if only one page is visible.
   - Fix lane: app-code-only first. Add page-scoped annotation API or lazy page windows. Add indexes only if page-scoped reads land.

8. Shared route duplicates owner mapping and remains stripped.
   - Evidence: mapping logic is inline from `shared/[token]/page.tsx:216` through `:374`, while owner mapping lives under `walkthrough-read-model`.
   - Risk: future read-model changes can drift between owner and share views. It also prevents share from reusing batching/caching improvements.
   - Fix lane: shared read model plus RLS/RPC migration.

## Signed URL And Storage Lifecycle Risks

1. No signed URL expiry refresh in client registry.
   - Evidence: `WalkthroughMount` writes the full payload to `window.__walkthroughPayloadRegistry` at `walkthrough-mount.tsx:27`; `tab-shell.tsx:128` reuses warmed payloads.
   - Risk: 24-hour signed URLs from `storage-urls.ts:12` and `storage-urls.ts:21` can expire while a tab remains open.
   - Follow-up: store `signedUrlExpiresAt` in asset records or provide refresh endpoints by asset id. Refresh media/audio/floor/icon URLs on 401 or before expiry.

2. Batch signing is absent.
   - Evidence: searches found `createSignedUrl` and `createSignedUploadUrl`, but no `createSignedUrls` usage.
   - Risk: storage signing is a linear fanout.
   - Follow-up: implement bucket-level `createSignedUrls(paths, ttl)` in `storage-urls.ts`, with fallback for single paths.

3. PDF owner mode uses an internal proxy, but shared mode signs PDF storage paths directly.
   - Evidence: owner mode returns `/api/floor-assets/:id/file` for PDFs in `storage-urls.ts:5`; shared mode calls `signedUrlVia` for all floor assets at `shared/[token]/page.tsx:204`.
   - Risk: owner and share PDF behavior differs for range support, cache headers, and URL refresh.
   - Follow-up: decide whether shared PDFs should use a token-bound proxy or a share-specific signed URL manifest.

4. PDF proxy caches full files in memory.
   - Evidence: `floor-assets/[assetId]/file/route.ts:23` sets a 5 minute process-local cache and `route.ts:208` stores full `ArrayBuffer`s.
   - Risk: multiple large PDFs can consume significant server memory.
   - Follow-up: cap cache size, use LRU eviction, or stream ranges from storage when file size exceeds a threshold.

5. Node storage cleanup prefix appears inconsistent with upload paths.
   - Evidence: pin media upload paths start with `${user.id}/walkthroughs/...` in `media-actions.ts:143`, but `deleteNodeAction` lists `walkthroughs/${node.walkthrough_id}/nodes/...` at `node-actions.ts:216`.
   - Risk: deleting a node can soft-delete rows but leave storage objects orphaned.
   - Follow-up: app-code-only fix in `deleteNodeAction`, plus a storage janitor issue for existing orphans.

6. Upload actions insert metadata before bytes exist.
   - Evidence: walkthrough upload inserts rows before creating the signed upload URL at `walkthrough-upload-actions.ts:325`; media actions insert media rows before signed upload at `media-actions.ts:145` and `media-actions.ts:228`.
   - Risk: abandoned uploads leave DB rows pointing to missing storage unless the client cleanup path runs.
   - Follow-up: add `upload_status` or `bytes_verified_at`, and hide pending rows from read models until registration/attach completes.

## RLS And Index Findings

### RLS findings

1. Public share RPC is not token-bound.
   - Evidence: `supabase/migrations/20260430210000_share_links.sql:89` defines `get_walkthrough_for_share(p_walkthrough_id)`, and `:108` grants execute to `anon` and `authenticated`. The function trusts the caller already validated the token.
   - Risk: direct RPC callers can request any walkthrough header by UUID.
   - Fix: migration required. Revoke this function from public roles and replace it with a token-bound `get_walkthrough_full_for_share(p_token)` that validates expiry and revocation internally.

2. Shared route uses app-level service role for nested reads.
   - Evidence: `shared/[token]/page.tsx:145` selects `serviceClient ?? supabase`; comments at `:142` describe the RLS escape hatch.
   - Risk: authorization logic lives in app code instead of one auditable SQL function. Missing service role gives anonymous users empty nested data.
   - Fix: migration required. Bundle public share reads behind SECURITY DEFINER functions with fixed return shapes.

3. Org RLS has widened, but read/write helpers still have owner-centric filters.
   - Evidence: `enterprise_accounts_v1.sql:249` through `:355` replaces owner policies with owner-or-org policies. Read-model notes still filter `owner_id = walkthrough.owner_id` at `details.ts:135`, and many actions use `.eq("owner_id", user.id)`.
   - Risk: org members may pass RLS but see or mutate only owner-authored subsets, or actions may deny org-authorized workflows.
   - Fix: product decision first. If org collaboration is intended, update read models and actions together with tests. If not, tighten route access to owners.

4. Transcript cues shared select was removed.
   - Evidence: `20260503224500_drop_transcript_cues_shared_select.sql:1` drops the policy, and shared route returns `transcriptCues: []`.
   - Risk: readonly share cannot support transcript playback without a new token-bound read path.
   - Fix: include cues in the token-bound share RPC only if shared transcript playback is desired.

### Index findings

Existing useful indexes:

- Base walkthrough child indexes exist on `walkthrough_id`, `floor_id`, `node_id`, and owner ids in `20260425153252_phase1_capture_schema.sql:299`.
- Node per-page lookup has a partial index in `20260428101257_phase3_node_coord_shape_and_audio_kind.sql:123`.
- Share lookup has a partial composite index for `(walkthrough_id, invitee_user_id)` in `20260430200000_rls_perf_rewrite.sql:58`.
- Share links have partial indexes on token and walkthrough id in `20260430210000_share_links.sql:28`.
- Transcript cues have `(transcript_id, cue_index)` and `(recording_id, start_ms)` partial indexes in `20260503223000_transcript_cues.sql:16`.
- Annotations have `(walkthrough_id, page_index)` partial index in `20260430213000_canvas_annotations.sql:39`.

Indexes handled in `20260601090000_read_model_active_indexes.sql`:

- `floors(walkthrough_id, level_index) where deleted_at is null` for detail
  floor ordering and home-summary thumbnail selection.
- `nodes(walkthrough_id, updated_at desc) where deleted_at is null` for detail
  node ordering and home-summary counts.
- `notes(walkthrough_id, updated_at desc) where deleted_at is null` for detail
  note ordering and home-summary counts.
- `media_assets(walkthrough_id, captured_at_ms) where deleted_at is null` and
  `media_assets(walkthrough_id, kind) where deleted_at is null` for detail
  media ordering, public share media ordering, and home photo counts.
- `audio_recordings(walkthrough_id, started_at desc) where deleted_at is null`
  and completed-recording lookup support for detail playback selection and
  home audio totals.
- `audio_ranges(recording_id, start_ms) where deleted_at is null and node_id is not null`
  for playback range loading.
- `transcripts(walkthrough_id, created_at desc) where deleted_at is null` for
  detail/public transcript metadata ordering.
- `transcript_insights(walkthrough_id, recording_id, created_at desc) where deleted_at is null`
  for selected-recording transcript context.
- `action_items(walkthrough_id, created_at desc) where deleted_at is null` for
  public share action-item ordering and transcript context filtering.
- `node_types(walkthrough_id, created_at) where deleted_at is null`,
  `node_types(created_at) where deleted_at is null and walkthrough_id is null`,
  and `node_types(icon_storage_path) where deleted_at is null and icon_storage_path is not null`
  for scoped node-type reads and icon URL refresh.
- `templates(created_at) where deleted_at is null` for the home/template picker.

Indexes still worth measuring before adding:

- `notes(node_id, owner_id) where deleted_at is null` if node delete/save
  actions remain owner-filtered and become hot.
- `transcripts(recording_id) where deleted_at is null` if selected-recording
  transcript context grows beyond what `walkthrough_id` narrowing handles.
- `action_items(transcript_id) where deleted_at is null` if transcript cleanup
  or selected transcript action-item reads become hot.
- `annotations(walkthrough_id, floor_id, page_index, created_at) where deleted_at is null`
  after page-scoped annotation loading lands.
- `walkthrough_shares(walkthrough_id, lower(invitee_email::text)) where revoked_at is null`
  if email-invite policy lookups remain hot. The current composite index only
  covers invitee user id.

## Follow-Up Implementation Checklist

### App-code-only candidates

- Done: replace per-row signed URL behavior in `storage-urls.ts` with batch signing and request-scope memoization.
- Done: add signed URL expiry metadata and refresh-on-expiry behavior for viewer payloads.
- Done: filter detail `node_types` in SQL instead of loading all visible rows, then filtering in JavaScript.
- Done: load only templates referenced by scoped detail node types.
- Done: lazy-load transcript bodies, transcript detail data, and annotations outside the initial detail payload.
- Fix `deleteNodeAction` storage prefix so cleanup matches uploaded paths.
- Add bounded concurrency for any remaining per-asset storage work.
- Continue adding read-model tests that assert query shape where practical, using Supabase client mocks around `details.ts`, `list.ts`, and `templates.ts`.

### Migration or RLS candidates

- Done: replace public `get_walkthrough_for_share(uuid)` with token-bound share RPCs and revoke the id-only function from public roles.
- Done: add a bundled share read RPC with an explicit readonly slice for share mode.
- Done: add a SQL aggregate RPC/view for home cards: walkthrough row, counts, total audio duration, file format, and thumbnail asset.
- Done: add active-row composite indexes for current read-model filter/order patterns.
- Partially done: align owner detail and refresh reads with org-collaborative
  RLS. Server actions still need a separate decision and implementation pass
  because they change write semantics.
- Consider pending-upload schema fields such as `upload_status` or `bytes_verified_at`.

### Parallel ownership guidance

- Single owner recommended: `apps/web/src/lib/walkthrough-read-model/details*.ts`, `storage-urls.ts`, and owner/share route loader changes. These affect the main viewer payload and signed URL lifecycle.
- Can be separate after interfaces are agreed: home summary aggregation in `list.ts`, template/node-type filtering in `templates.ts` and detail, PDF proxy cache hardening, and share-link RPC migrations.
- Do not mix schema/RLS migrations with UI refactors. Read-model app changes should land separately from index/RLS migrations unless the migration is required for correctness.

## Suggested Follow-Up Issues

1. KAL: Replace public share id RPC with token-bound full-share read RPC.
2. KAL: Add home summary aggregate RPC and stop fetching raw child rows for cards.
3. KAL: Batch and cache walkthrough asset signed URL generation.
4. KAL: Lazy-load transcripts and annotations by active recording/page.
5. KAL: Add composite partial indexes for current read-model filter/order patterns.
6. KAL: Resolve owner-versus-org access semantics across read models and actions.
7. KAL: Fix node storage cleanup prefix and add an orphaned object janitor.

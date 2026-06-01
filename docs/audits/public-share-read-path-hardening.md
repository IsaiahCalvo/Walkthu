# Public Share Read Path Hardening Plan

Date: 2026-05-30
Issue: KAL-144
Scope: read-only audit and implementation plan for token-bound public share reads. No behavior changes in this document.

## Executive Summary

The current public share page validates a token first, then switches to a walkthrough-id read path. That split is the main hardening gap. `resolve_share_link(token)` checks expiry and revocation, increments view counters, and returns `walkthrough_id`; the route then calls the public `get_walkthrough_for_share(walkthrough_id)` RPC and direct child-table reads keyed by that id.

The safest target state is a token-bound public read model: every public row set is derived from `share_links.token` inside a SECURITY DEFINER database function, and the app server maps only that returned row set into the viewer payload. The route should not accept or reuse a public walkthrough id as an authorization primitive.

## Current Token, Expiry, And Revocation Validation Path

Creation and owner management:

- `apps/web/src/app/actions/share-actions.ts:111` requires an authenticated user, verifies owner scope on `walkthroughs.id` plus `owner_id`, computes expiry with `expiryPolicyToTimestamp`, generates a 24-byte base64url token, and inserts `share_links`.
- `apps/web/src/app/actions/share-actions.ts:186` lists owner-scoped `share_links` and classifies expired links in app code for display.
- `apps/web/src/app/actions/share-actions.ts:247` revokes a link by setting `revoked_at`, scoped by `shareLinkId`, `owner_id`, and `revoked_at is null`.
- `apps/web/src/lib/share-links.ts:13` turns `"7d"`, `"30d"`, `"never"`, or a future custom ISO timestamp into `expires_at`.
- `apps/web/src/lib/share-links-server.ts:15` generates tokens with `randomBytes(24).toString("base64url")`; the constants document 32 chars.

Public route validation:

- `apps/web/src/app/shared/[token]/page.tsx:44` calls `resolveShareLink(token)`.
- `apps/web/src/lib/share-links-server.ts:24` calls `supabase.rpc("resolve_share_link", { p_token: token })`.
- `supabase/migrations/20260430210000_share_links.sql:51` defines `resolve_share_link(p_token text)` as SECURITY DEFINER. It updates the matching row only when `revoked_at is null` and `expires_at is null or expires_at > now()`, increments `view_count`, stamps `last_viewed_at`, and returns `walkthrough_id`.
- `supabase/migrations/20260430210000_share_links.sql:73` grants that RPC to `anon` and `authenticated`.
- If the RPC returns null, `apps/web/src/app/shared/[token]/page.tsx:45` calls `notFound()`.

Current revocation and expiry coverage:

- A revoked or expired token blocks the initial `/shared/<token>` page load.
- The token is not rechecked by the current id-only walkthrough RPC or child-table reads.
- Public asset signed URLs are created for 24 hours at `apps/web/src/app/shared/[token]/page.tsx:402`. Revoking a link blocks future page loads but does not revoke already issued signed URLs before their storage TTL expires.

## Owner Vs Public Read-Model Reuse

Owner path:

- `apps/web/src/app/walkthroughs/[id]/page.tsx:19` requires a user, then calls `getWalkthroughDetails(id)` at line 21.
- `apps/web/src/app/api/walkthroughs/[id]/details/route.ts:15` uses the same authenticated read model for warm detail API loads.
- `apps/web/src/lib/walkthroughs.ts:1` exports `getWalkthroughDetails` from `apps/web/src/lib/walkthrough-read-model/details.ts`.
- `apps/web/src/lib/walkthrough-read-model/details.ts:45` loads the walkthrough row, then line 76 runs the owner detail fanout: floors, shares, nodes, node types, templates, media, notes, audio recordings, transcripts, transcript insights, and action items.
- Owner mapping already lives in reusable modules: node/media/note/action mapping in `details-mappers.ts`, audio ranges in `details-audio.ts`, transcripts/cues/insights in `details-transcripts.ts`, annotations in `details-annotations.ts`, and storage signing in `storage-urls.ts`.
- `apps/web/src/lib/walkthrough-read-model/storage-urls.ts:45` now has request-scope memoization and batch-capable `createSignedUrls` support for media/icon paths. PDFs use the owner proxy path at line 105.

Public path:

- `apps/web/src/app/shared/[token]/page.tsx:99` defines a local `fetchWalkthroughForShare(walkthroughId, token)` helper instead of using the read-model module.
- `apps/web/src/app/shared/[token]/page.tsx:148` performs direct child-table reads for floors, nodes, media assets, notes, audio recordings, transcripts, and action items.
- `apps/web/src/app/shared/[token]/page.tsx:204` and line 246 sign floor/media URLs with a local per-row `signedUrlVia` helper. This does not reuse `createStorageUrlSigner`.
- Public mapping duplicates only part of the owner mapper. It omits shares, node types, templates, transcript text downloads, transcript cues, transcript insights, audio ranges, and annotations, then fills those fields with empty arrays or objects at lines 349 through 373.
- `apps/web/src/app/shared/[token]/page.tsx:145` creates a service-role client when `SUPABASE_SERVICE_ROLE_KEY` exists. That service role is currently used for public child-table data reads and `share_links` metadata reads, not just storage signing.

Conclusion: the public path shares the `WalkthroughDetails` type but not the owner read-model implementation. Reuse should happen through extracted row-to-payload mappers and storage signing helpers, not by calling the owner `getWalkthroughDetails(id)` directly, because the owner function depends on authenticated RLS and loads owner-only fields.

## Does The Current Public Path Fetch By Walkthrough Id After Token Validation?

Yes.

The exact sequence is:

1. `/shared/[token]` resolves `token` to `walkthroughId` at `apps/web/src/app/shared/[token]/page.tsx:44`.
2. The route passes both values to `fetchWalkthroughForShare(walkthroughId, token)` at line 52.
3. `fetchWalkthroughForShare` calls `get_walkthrough_for_share` with `{ p_walkthrough_id: walkthroughId }` at lines 106 through 109.
4. Every public child-table query at lines 157 through 200 filters with `.eq("walkthrough_id", walkthroughId)`.
5. The optional metadata read at lines 327 through 332 filters `share_links` by `token`, but it happens after the id-based reads and only when the service client exists.

The database RPC `get_walkthrough_for_share(uuid)` is also callable directly by `anon` and `authenticated` because `supabase/migrations/20260430210000_share_links.sql:108` revokes from `public` and line 109 grants execute back to those roles. That function does not validate a token internally; it trusts the caller already did.

## Relevant RLS, RPC, Migration, And Policy Files

- `supabase/migrations/20260430210000_share_links.sql`: creates `share_links`, owner policy, `resolve_share_link(token)`, id-only `get_walkthrough_for_share(uuid)`, token and walkthrough indexes, and public execute grants.
- `apps/web/src/lib/share-links-server.ts`: server-only token generation and token resolution wrapper.
- `apps/web/src/app/actions/share-actions.ts`: owner-only share link create/list/revoke actions.
- `apps/web/src/app/shared/[token]/page.tsx`: public route, id-only RPC call, service-role fallback, inline child-table reads, inline mapping, and 24-hour public signed URL generation.
- `apps/web/src/lib/walkthrough-read-model/*`: owner read model and the modules that should receive extracted public-safe mapping helpers.
- `supabase/migrations/20260425153252_phase1_capture_schema.sql`: creates `walkthrough_shares`, owner and authenticated invitee RLS policies, child-table authenticated shared select policies, the private `walkthrough-assets` bucket, and storage object policies.
- `supabase/migrations/20260425162708_fix_phase1_advisor_warnings.sql`, `20260425162838_tighten_invite_email_policies.sql`, and `20260430200000_rls_perf_rewrite.sql`: tighten and optimize authenticated invitee policies for `walkthroughs_shared_select` and `walkthrough_shares_invitee_select`.
- `supabase/migrations/20260430213000_canvas_annotations.sql`: adds owner-scoped annotation policies; public share currently returns empty annotations.
- `supabase/migrations/20260501235823_transcription_insights.sql`: adds authenticated shared select for transcript insights; public share currently returns empty insights.
- `supabase/migrations/20260503223000_transcript_cues.sql` and `20260503224500_drop_transcript_cues_shared_select.sql`: create cues and then remove the authenticated shared select policy; public share currently returns empty cues.
- `supabase/migrations/20260504011655_enterprise_accounts_v1.sql`: widens owner policies to owner-or-organization member. This affects owner/authenticated reads but does not make public share token-bound.

Storage policy note: `20260425153252_phase1_capture_schema.sql:568` defines `walkthrough_assets_shared_select` for `authenticated`, not `anon`, and it authorizes by checking a visible walkthrough id in the storage path. The current public route avoids relying on that policy by using the service role when configured.

## Smallest Safe Implementation Slices

1. Add a token-bound share context RPC.
   - Create a new SECURITY DEFINER function such as `public.get_public_share_context(p_token text)`.
   - It should validate `share_links.token`, `revoked_at`, `expires_at`, and `walkthroughs.deleted_at` in the same query.
   - Return only the link metadata needed by the banner and the stripped walkthrough header.
   - Decide whether this function also increments `view_count`; if yes, make it replace `resolve_share_link` for the route so the view count stays single-increment.
   - Keep the existing `resolve_share_link(text)` during rollout if other callers still need it.

2. Stop exposing the id-only public walkthrough RPC.
   - Update the route to use the token-bound context RPC.
   - Revoke `execute` on `public.get_walkthrough_for_share(uuid)` from `anon` and `authenticated`.
   - Prefer dropping the function after one deploy cycle, or leave it callable only by service roles if operational tooling needs it.

3. Move public child reads behind token-bound RPCs.
   - Add one bundled RPC, preferably `public.get_public_share_read_model(p_token text)`, returning a JSON envelope or stable composite records for the current public payload.
   - The function must derive `walkthrough_id` from the valid `share_links` row and never accept `walkthrough_id` as input.
   - Include the current public allowlist first: walkthrough header, link meta, floors with floor assets, nodes, media assets, notes, audio recordings, transcripts, and action items.
   - Do not include owner-only share management rows.
   - Keep transcript text, cues, insights, audio ranges, annotations, node types, and templates out until product explicitly chooses the public readonly feature surface.

4. Extract shared mapping without widening data access.
   - Move the duplicated public mapping from `apps/web/src/app/shared/[token]/page.tsx` into read-model helpers under `apps/web/src/lib/walkthrough-read-model/`.
   - Reuse `mapNodes`, `mapMedia`, `partitionMedia`, `mapNotes`, `partitionNotes`, `mapAudioRecordings`, and `mapActionItems` where row shapes match.
   - Add a public-specific assembler that fills unsupported fields with empty arrays or objects intentionally.
   - Do not call `getWalkthroughDetails(id)` from the public route.

5. Constrain service-role usage.
   - After token-bound RPCs return the authorized row set, use the service role only to sign returned storage paths if anon storage signing cannot work.
   - Never use request input to choose storage paths.
   - Replace the public route's local `signedUrlVia` with `createStorageUrlSigner` or a public-specific wrapper that batches storage signing.
   - Consider shorter public signed URL TTLs or a token-bound asset proxy for stricter revocation semantics.

6. Swap the route last.
   - Keep `/shared/[token]` behavior the same for valid, expired, revoked, and missing tokens.
   - Remove direct `.from(...).eq("walkthrough_id", walkthroughId)` public child reads from the route.
   - Remove `createServiceClient` from the route once DB data reads no longer need it.

7. Clean up compatibility surfaces.
   - After deploy verification, remove or restrict the old id-only RPC.
   - Remove comments in the public route that document the temporary service-role fallback once the fallback is gone.
   - Keep migrations separate from route/refactor changes to reduce rollback risk.

## Verification Strategy

Migration/RPC checks:

- Valid token returns the same public payload shape as today's route.
- Missing token returns no row or a typed null envelope.
- Expired token returns no row and does not expose a walkthrough id.
- Revoked token returns no row and does not expose a walkthrough id.
- Deleted walkthrough returns no row even if a live link row exists.
- Direct `anon` and `authenticated` calls to `get_walkthrough_for_share(uuid)` fail after execute is revoked.
- Direct `anon` select from `share_links` still fails.
- Authenticated owner share-link create/list/revoke policies still pass.
- Authenticated invitee `walkthrough_shares` policies still pass for non-public invite flows.

Web/unit checks:

- Add tests for the new public read-model assembler: nodes, media partitions, note partitions, recordings, transcripts without text, action items, empty unsupported fields, and `hasCleanedTranscript`.
- Add route-level tests or mocked integration tests for valid, expired, revoked, and missing tokens.
- Add a regression test that the public route no longer calls child tables by `walkthrough_id` directly.
- Add storage signer tests for public path batching and duplicate path memoization.

Manual or end-to-end checks:

- In an incognito/no-cookie session, `/shared/<valid-token>` renders floors, pins, notes, media, recordings, transcripts list, and action items.
- After revocation, a reload of the same URL returns 404.
- After expiry, a reload returns 404.
- An authenticated non-owner cannot call public RPCs with a guessed walkthrough id.
- Existing owner walkthrough pages and warm detail API still load through `getWalkthroughDetails`.

Commands before handoff for implementation work:

- `npm run test:web` for route/read-model changes.
- `npm run verify` before handing back code changes when dependencies are installed.
- `npm run verify:lint` if the implementation touches broad read-model or route code.
- Run migration SQL checks against a local Supabase database or staging branch before merging the RPC/grant changes.

## Follow-Up Linear Issue Recommendations

1. KAL: Add token-bound public share context RPC and revoke id-only public walkthrough RPC.
2. KAL: Move public share child reads into a token-bound SECURITY DEFINER read-model RPC.
3. KAL: Extract public share read-model assembler from `/shared/[token]` and reuse owner mapping helpers.
4. KAL: Restrict service-role usage on public shares to storage signing of token-authorized rows only.
5. KAL: Decide public readonly support for annotations, transcript text, transcript cues, insights, audio ranges, node types, and templates.
6. KAL: Add public share RLS/RPC regression tests for valid, expired, revoked, deleted, and guessed-id cases.
7. KAL: Add token-bound or short-TTL public asset delivery so revocation affects storage reads faster.

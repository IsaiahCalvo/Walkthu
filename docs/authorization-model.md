# Walkthrough Authorization Model

This is the canonical server-side authorization contract for authenticated
walkthrough work. Resolve access from the parent walkthrough with
`resolveWalkthroughAccess`; do not infer it from a child row, request payload,
invite, public share, or the row's creator alone.

## Rollout status

The action and RLS changes for this contract ship together in KAL-187. Its
migration fails closed unless the KAL-321 restrictive audio contract is already
enforced. Apply the KAL-321 contract only after its compatibility grace, then
deploy KAL-187; never apply the KAL-187 policy migration by itself ahead of the
compatible web release.

## Permission matrix

| Walkthrough  | Actor                      | Read | Ordinary write | Manage share/delete |
| ------------ | -------------------------- | ---- | -------------- | ------------------- |
| Personal     | canonical owner            | Yes  | Yes            | Yes                 |
| Personal     | anyone else                | No   | No             | No                  |
| Organization | active organization owner  | Yes  | Yes            | Yes                 |
| Organization | active organization admin  | Yes  | Yes            | Yes                 |
| Organization | active organization member | Yes  | Yes            | No                  |
| Organization | removed or missing member  | No   | No             | No                  |

For an organization walkthrough, `walkthroughs.owner_id` records the canonical
creator/owner value but does not grant access. An active
`organization_members` row is required even when the actor still matches that
column. Removing the creator therefore removes their organization access.

`canWrite` covers ordinary content mutations. `canManage` is required for
sharing and whole-walkthrough deletion. Personal template-library ownership,
billing, and organization membership administration are outside this helper.

## Resolver contract

`resolveWalkthroughAccess({ supabase, walkthroughId })`:

- accepts the authenticated user's session-scoped Supabase client;
- derives `actorId` from the verified session claims rather than caller input;
- reads canonical `ownerId` and `organizationId` from the active parent row;
- returns the active organization role, or `owner` for a personal owner;
- returns `canRead`, `canWrite`, and `canManage` from the matrix above;
- returns `null` for an unauthenticated or RLS-invisible/missing walkthrough;
- throws a generic error when an access query fails, so callers fail closed
  without exposing Supabase details.

Authenticated viewer invites and token-based public shares are separate,
read-only surfaces. They never produce permissions from this resolver. Their
dedicated read models must not be reused as mutation authorization.

## Integration rules

- Use only the user-session client. Never pass or create a service-role client
  to resolve interactive access.
- Require `canRead` before authenticated read models, `canWrite` before normal
  content changes, and `canManage` before share or delete operations.
- RLS-backed detail/list loaders may issue their parent-scoped reads in
  parallel without a serial resolver preflight. Their parent walkthrough
  policy is the canonical `canRead` boundary; do not reintroduce creator
  filters that both break collaboration and delay PDF loading.
- Treat the returned `ownerId` and `organizationId` as canonical parent
  metadata; do not trust those values from request input or compare child-row
  ownership to the actor as an authorization check.
- For a new collaborator-authored child row, use `actorId` as its row owner and
  the canonical `organizationId` as its tenant. Preserve an existing row's
  owner unless that domain explicitly transfers ownership.
- Keep RLS as the database enforcement boundary. The resolver is a consistent
  application guard, not a replacement for restrictive table and Storage
  policies.
- A referenced Storage object follows its parent walkthrough even when its
  immutable path prefix belongs to another or removed actor. Exact-reference
  policies authorize collaborator reads, replacements, and cleanup; an owner
  prefix alone does not override a database reference.
- Audio staging/finalization remains bound to the actor who created the
  immutable recording identity under KAL-321. Other active members can edit or
  delete recording content, but cannot mint an upload capability for another
  actor's capture.
- Generated-output replacement is scoped to the canonical walkthrough and
  source recording/transcript. Row ownership records the initiating actor; it
  never partitions current transcripts, insights, or action items. After the
  provider returns, a service-only publication transaction locks the source,
  rechecks the initiating actor's live membership and the source revision,
  and replaces the canonical output set atomically.
- Manual transcript edits write text to a unique immutable revision path, then
  use a service-only transaction to compare the expected transcript revision,
  repoint the transcript, replace cues, and stale downstream insights. A stale
  collaborator loses the revision compare without partially changing database
  state; its unpublished Storage object is removed best-effort.
- Node notes and walkthrough-level notes each have a one-live-row partial
  uniqueness contract. Service-only atomic upserts serialize collaborator
  races, preserve the original active row's actor attribution, and create a new
  identity after soft deletion.
- A member may abandon only the exact unfinished walkthrough/floor/asset
  scaffold created with their signed upload URL. Metadata and a private,
  server-minted proof are created together; successful registration atomically
  activates the asset and consumes the proof. Cancellation must lock and
  consume the still-pending proof plus reject any additional content, including
  deleted rows and sync state. Mutable floor state is never accepted as proof.
  While that proof is pending, the parent, children, and referenced Storage
  object are visible and writable only by the scaffold actor. Normal workspace
  collaboration begins only after finalization consumes the pending state.
  Cancellation schedules the same durable deletion grace used for issued
  Storage capabilities; ordinary whole-walkthrough deletion remains
  owner/admin-only.

## Saved-stroke mutation contract

`mutate_saved_annotations` is the only atomic multi-stroke
create/restore/update/delete
boundary. The authenticated action supplies one exact walkthrough, a mutation
UUID, and at most 50 unique annotation targets. Creates supply a deterministic
annotation UUID; restores, updates, and deletes supply a current integer
revision. A repeated mutation UUID with the same canonical payload returns the
same authoritative result. Reusing it with a different payload fails.
The database locks the live parent, active membership, replay receipt, and
every target annotation in deterministic order. It rejects every still-pending
upload scaffold because that surface remains server-managed until finalization. It
validates every target and revision before changing any annotation. Create
rejects any pre-existing identity. Restore accepts only the exact tombstone,
preserves its stored stroke, clears `deleted_at`, and increments its revision.
A missing, wrong-liveness, foreign, duplicated, stale, unauthorized, malformed,
or over-budget row rolls the entire transaction back.

Canonical stroke JSON retains `points` for legacy readers and adds exactly one
geometry variant: `{type: "centerline", segments}` or `{type: "outline",
polygons}`. An outline polygon contains one outer ring followed by zero or more
hole rings. `points` must exactly equal the first centerline segment or first
outer ring. Existing flat-point input is normalized to a one-segment
centerline. An optional canonical `shape` marker may identify `line`, `arrow`,
`rect`, or `ellipse`; its bounded centerline topology is validated without
pixel, angle, or axis assumptions so document-relative transforms remain valid.
The action and SQL enforce matching operation, JSON, nested
geometry, point, coordinate, color, opacity, width, and integer-revision
budgets; invalid geometry is rejected rather than clamped.
Restore alone also accepts a bounded pre-KAL-351 four-key flat tombstone,
preserves its stored payload, and lets the client normalize it on read.

The privileged function exists only because durable replay receipts are in the
private schema. It requires `auth.uid()`, reuses KAL-187's locked authorization
and pending-scaffold boundaries, has an empty search path, grants execute only
to `authenticated`, rejects pending scaffolds, and returns authoritative rows
in request order. Receipt metadata remains bounded; restore stores the
authoritative tombstone stroke required for truthful replay, while create and
update reconstruct their stroke from the hashed canonical request. Compatibility single-row
actions read the current revision and route through this RPC, but cannot detect
an edit that predates that server read. New clients must send the revision from
the read model directly.

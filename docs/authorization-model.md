# Walkthrough Authorization Model

This is the canonical server-side authorization contract for authenticated
walkthrough work. Resolve access from the parent walkthrough with
`resolveWalkthroughAccess`; do not infer it from a child row, request payload,
invite, public share, or the row's creator alone.

## Rollout status

This document defines the target contract, not the permissions currently
enforced by every production policy and action. The legacy administrative
policy surface has two opposing mismatches:

- active organization members can update administrative parent fields through
  broad parent RLS; before the KAL-187 deletion boundary, that policy also
  permits walkthrough deletion;
- organization admins cannot yet manage every share row through the
  session-scoped client, while a removed creator can retain parent access from
  the legacy owner fallback.

Do not migrate share or parent-update actions to rely on `canManage` until the
matching restrictive RLS/share-policy migration is ready in the same rollout.
The deletion lane is the exception: it ships `canManage`, manager-only RPCs,
trigger enforcement, and direct-delete revocation as one expand/code/contract
sequence. It closes deletion independently of the remaining parent-update and
share-policy work.

The KAL-187 node migration closes the ordinary node, note, and annotation
write boundary independently: organization creators must still have active
membership; inserts derive the authenticated author; tenant identity cannot be
changed; and floor, node, and node-type references must belong to the active
parent. It also hardens floor/walkthrough deletion and its Storage cleanup. It
does not change share administration or broad parent-update policies.

## Permission matrix

| Walkthrough | Actor | Read | Ordinary write | Manage share/delete |
| --- | --- | --- | --- | --- |
| Personal | canonical owner | Yes | Yes | Yes |
| Personal | anyone else | No | No | No |
| Organization | active organization owner | Yes | Yes | Yes |
| Organization | active organization admin | Yes | Yes | Yes |
| Organization | active organization member | Yes | Yes | No |
| Organization | removed or missing member | No | No | No |

For an organization walkthrough, `walkthroughs.owner_id` records the canonical
creator/owner value but does not grant access. An active
`organization_members` row is required even when the actor still matches that
column. Removing the creator therefore removes their organization access.

`canWrite` covers ordinary content mutations. `canManage` is required for
sharing and whole-walkthrough deletion. Billing and organization membership
administration remain organization-level permissions and are outside this
helper.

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
- Treat the returned `ownerId` and `organizationId` as canonical parent
  metadata; do not trust those values from request input or compare child-row
  ownership to the actor as an authorization check.
- For a new collaborator-authored child row, use `actorId` as its row owner and
  the canonical `organizationId` as its tenant. Preserve an existing row's
  owner unless that domain explicitly transfers ownership.
- Keep RLS as the database enforcement boundary. The resolver is a consistent
  application guard, not a replacement for restrictive table and Storage
  policies.
- Ship action adoption only with its matching database boundary. The deletion
  action is paired with manager RPCs and contract revocation; other
  administrative lanes still need their restrictive RLS policies.

## Node deletion and Storage cleanup

Interactive node deletion is intentionally narrower than whole-walkthrough
management. The authenticated node author must still have ordinary write
access; collaborators cannot delete another author's node.

`delete_node_with_cleanup` is the supported application boundary. It locks the
active node and each dependent set in a deterministic order, tombstones the
node, notes, media, note links, and audio ranges, and queues Storage cleanup in
one database transaction. The expand phase keeps legacy direct node
tombstones working through the same trigger-backed boundary; the later
contract phase rejects them. Authenticated clients cannot hard-delete nodes or
their cleanup-sensitive children.

Floor and walkthrough hard deletes are parent operations. During the expand
window, a `BEFORE DELETE` boundary verifies `canManage`, opens a transaction-
scoped parent context, tombstones affected content, and queues exact node
Storage paths plus durable manifests for floor assets, recordings, transcripts,
movement paths, TTS, and project node-type icons before PostgreSQL runs any FK
cascade. Direct parent deletes by ordinary organization members or removed
creators fail closed. New code uses `delete_floor_with_cleanup` or
`delete_walkthroughs_with_cleanup`; the contract phase revokes direct
authenticated deletes on both parent tables.

Trusted database roles have no `auth.uid()`, but they do not bypass this
boundary. Parent deletes receive a private sentinel actor and the same scoped
context; standalone trusted-role node hard deletes are rejected. This keeps
service-role and owner-FK cascades from silently removing active node content.

Note/media cleanup jobs reference immutable rows in
`private.node_storage_objects`, not mutable public path columns. Parent jobs
for older Storage-backed tables snapshot an immutable source, owner,
walkthrough, bucket, and object name before cascade. Exact bucket/name matches
deduplicate without retargeting the first audit identity. A shared advisory
path lock makes registry insertion, legacy-path insertion, manifest creation,
and object upload reservations atomic. A claim is refused while any active row
still references the path.

Storage removal is necessarily asynchronous because deleting `storage.objects`
with SQL would orphan the underlying object. A service-role worker claims jobs
with `FOR UPDATE SKIP LOCKED`, removes only the recorded paths through the
Storage API, and then completes or retries each durable job with bounded
backoff. Raw provider errors are neither returned to clients nor persisted.

The expand migration takes `SHARE ROW EXCLUSIVE` locks on each content/path
source before the registry backfill. Supabase holds those locks in the
migration file's implicit transaction until the write guards and scoped web-
document indexes exist, so concurrent inserts cannot land in the
backfill-to-guard gap. Existing mobile/offline note blocks remain append-only
with `document_kind = NULL`; only RPC-created `web_editor` documents have
single-document uniqueness. The PostgreSQL harness verifies the granted lock
mode, preserves duplicate legacy notes, and rolls the partial migration back
before applying the complete file.

Media upload actions request the signed Storage capability before inserting
active `media_assets` metadata. A signing failure therefore leaves no visible
row and needs no fallible compensating tombstone; a later metadata failure does
not expose the unused signed capability to the caller.

Walkthrough deletion resolves the canonical `canManage` permission, so active
organization owners/admins and personal owners use the same parent boundary.
The action commits the durable database cleanup manifest and never attempts
actor-scoped Storage removal. The service-role worker removes each object
through the Storage API, so organization admins can delete creator-owned
objects without bypassing Storage accounting.

The worker invocation schedule is an explicit KAL-321 integration dependency.
Until KAL-321 invokes `processNodeStorageCleanupJobs`, database deletion stays
correct and cleanup jobs remain durable, but Storage reclamation is pending.
Do not apply the KAL-187 contract phase before that dependency is deployed and
observed.

## Node authorization rollout

KAL-187 uses explicit expand/code/enforce phases:

1. Apply
   `20260713012232_kal_187_node_authorization_expand.sql`. It adds immutable
   cleanup registration, general parent manifests, durable jobs, actor-derived
   create/note RPCs, scoped web-document uniqueness, and trigger-backed
   deletion without breaking already-open web/mobile clients. The legacy
   create signature remains an authenticated assertion wrapper, and legacy
   direct node tombstones still perform the full cascade and queue.
2. Deploy the web code that calls the actor-derived RPCs and
   `delete_node_with_cleanup`, and routes whole-walkthrough deletes through
   `delete_walkthroughs_with_cleanup`. Rolling this code back is safe while the
   expand phase remains installed because legacy parent deletes still pass
   through the trigger-backed manager boundary.
3. Complete KAL-321 scheduler integration. Monitor pending jobs, expired
   leases, attempts, and redacted `last_error_code` values until cleanup is
   healthy. Claims use leased `FOR UPDATE SKIP LOCKED`, so multiple workers are
   safe.
4. Apply the separately reviewed contract file
   `supabase/contract/20260713012232_kal_187_node_authorization_enforce.sql`.
   It rejects legacy direct node tombstones and revokes direct hard deletes on
   cleanup-sensitive children, floors, and walkthroughs. This file is
   deliberately outside automatic migrations.

If code must roll back after enforce, first apply
`supabase/contract/rollback/20260713012232_kal_187_node_authorization_relax.sql`,
then roll back the application. Do not remove the expand objects while cleanup
jobs are pending. Delayed Storage reclamation is recoverable; dropping the
durable queue is not.

Run `npm run test:postgres:kal187` to execute the migration, attack, cleanup,
enforce, and rollback contract against embedded PostgreSQL 17 without Docker
or a live database write.

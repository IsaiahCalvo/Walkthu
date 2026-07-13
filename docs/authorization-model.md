# Walkthrough Authorization Model

This is the canonical server-side authorization contract for authenticated
walkthrough work. Resolve access from the parent walkthrough with
`resolveWalkthroughAccess`; do not infer it from a child row, request payload,
invite, public share, or the row's creator alone.

## Rollout status

This document defines the target contract, not the permissions currently
enforced by every production policy and action. The live system still has two
opposing mismatches that the remaining KAL-187 lanes must ship together:

- active organization members can currently update administrative parent
  fields or delete a walkthrough through broad parent RLS;
- organization admins cannot yet manage every share row through the
  session-scoped client, while a removed creator can retain parent access from
  the legacy owner fallback.

Do not migrate actions to rely on `canManage` until the matching restrictive
RLS/share-policy migration is ready in the same rollout. The resolver exposes
the intended decision consistently; it does not make the legacy policies safe.

The KAL-187 node migration closes the ordinary node, note, and annotation
write boundary independently: organization creators must still have active
membership; inserts derive the authenticated author; tenant identity cannot be
changed; and floor, node, and node-type references must belong to the active
parent. It does not change whole-walkthrough or share administration.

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
- Ship action adoption only with the matching RLS policy lane. Until then,
  `canManage` describes the target capability rather than proof that every
  downstream table currently permits or restricts that operation correctly.

## Node deletion and Storage cleanup

Interactive node deletion is intentionally narrower than whole-walkthrough
management. The authenticated node author must still have ordinary write
access; collaborators cannot delete another author's node.

`delete_node_with_cleanup` is the only supported node-deletion boundary. It
locks the active node, tombstones its node, notes, media, note links, and audio
ranges, and inserts the exact note-drawing and media Storage paths into
`private.node_storage_cleanup_jobs` in one database transaction. Authenticated
clients cannot hard-delete nodes directly.

Storage removal is necessarily asynchronous because deleting `storage.objects`
with SQL would orphan the underlying object. A service-role worker claims jobs
with `FOR UPDATE SKIP LOCKED`, removes only the recorded paths through the
Storage API, and then completes or retries each durable job with bounded
backoff. Raw provider errors are neither returned to clients nor persisted.

The worker invocation schedule is an integration boundary owned by the shared
background-job lane. Until that scheduler invokes
`processNodeStorageCleanupJobs`, database deletion remains correct and cleanup
jobs remain durable, but Storage reclamation is pending.

## Node authorization rollout

This slice is database-first. Apply the KAL-187 migration before deploying the
new node actions; the new action calls the actor-derived RPC signature and the
old signature remains as an authenticated-actor compatibility wrapper. Then
deploy the actions and wire a service-role schedule to
`processNodeStorageCleanupJobs({ workerId })`. The schedule can run multiple
workers because claims are leased with `SKIP LOCKED`.

Monitor pending jobs, expired processing leases, attempts, and the redacted
`last_error_code` before removing the legacy RPC signature. If the scheduler is
delayed, do not roll back committed tombstones: exact cleanup paths are already
durable and can be reclaimed when the worker starts.

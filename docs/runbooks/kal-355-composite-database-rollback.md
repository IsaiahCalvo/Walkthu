# KAL-355 composite database rollback

## Decision

Use a capability rollback, not a historical-state rollback.

The rollback is atomic and preserves application data:

- KAL-321: disables reservation enforcement, removes its deletion-protection
  triggers, and restores the required browser mutation capabilities.
- KAL-187: retains canonical workspace authorization, pending-upload guards,
  repaired organization attribution, note deduplication, RPCs, and scaffolds.
- KAL-326: retains consolidated policies; the rollback adds only the audio
  delete capability that KAL-321 removed.
- KAL-351/KAL-352/KAL-358: revokes authenticated execution of both the public
  invoker entrypoint and private privileged implementation while preserving
  both functions, helpers, annotation revisions, and every receipt.
- KAL-357: removes the superseded KAL-321 walkthrough insert/update policies;
  rollback and re-forward also leave exactly one policy per write operation.

Do not use `supabase migration repair` as rollback. Migration history remains
truthful because no migration is claimed to be unapplied. The reviewed KAL-357
migration was rerun idempotently through the normal migration push after its
emergency payload and is recorded in production history.

Artifact SHA-256 values:

- KAL-321 forward: `9f13901523f2157d1402496623bc4b86dc6c9a829ad653f290d825865fe89fad`
- KAL-187 forward: `db67aa07a6705bd8de8e1b5ccb0c272282e8122f9816cc59d73d38e832fd91fe`
- KAL-326 forward: `d4c457015907ae77872a3a34edf904de9305cc8ae28ef703ca0bd1a88f83f762`
- KAL-351 forward: `9e47c4714b2dd7987774f245273a737694888df4ecfcad6725369019ee8276ba`
- KAL-352 forward: `a9566db38ec730d2c65a3d9b6e406ffdc2d464195c7072bdb529c99a6a3ee2f5`
- KAL-357 emergency forward applied to production:
  `179fcb753b8e1ff60006be0e4922ee81439c1277acafcfed129331ffebb95793`
- KAL-357 reviewed migration/history reconciliation:
  `d78873c072721dd6c9dbfeae89c296a06a3d841eeac6baa250a5e8dbcefcc70b`
- KAL-358 forward: `fdbaeae2e4ed1e2d62026f00576a25a07f4a65b621e4d6d615e92fcf72691f82`
- rollback: `edb08ff8414ca6638a0602f5a14529ec273538e45101dec56e80522667b28742`
- KAL-187 re-forward: `3294eb049a0505cfeb8429182caa014e28dd82ccaac459ba17a84a3bd5c65b0b`
- KAL-351/KAL-352/KAL-358 re-forward: `905b9219f9a423e905b2806e7108d82e569abf602669a6f834f50f1dc80a7b72`

The emergency KAL-357 payload removed the two policies in production before the
reviewed migration version was recorded. The reviewed KAL-357 migration then ran
through the normal migration push: its stricter prerequisites reran, both policy
drops remained idempotent, and version `20260714214602` entered production
history without repeating application-data changes.

## Why exact historical restoration is unsafe

KAL-187 performs irreversible-without-a-snapshot data changes in its forward
transaction:

- soft-deletes older duplicate node and walkthrough notes;
- rewrites `organization_id` from each parent walkthrough across 18 tables;
- creates constraints that affect subsequent writes.

KAL-351/KAL-352 can then alter annotations and create durable replay receipts.
Deleting their tables or reverting annotation rows would lose user data and
idempotency history. KAL-187 is also not fully replay-idempotent: replaying the
whole file over retained state collides on `share_links_manager_all` before
KAL-326 can replace it. The tested re-forward therefore restores only the
KAL-187 surfaces changed by the capability rollback.

## KAL-358 RPC security boundary

The Data API exposes `public` and `graphql_public`, not `private`. Supabase's
current guidance says a `SECURITY DEFINER` function must not live in an exposed
schema and an explicitly schema-qualified private function does not need to be
exposed to PostgREST. KAL-358 therefore keeps the exact public RPC signature as
a `SECURITY INVOKER` wrapper and moves the unchanged privileged implementation
to `private.mutate_saved_annotations_internal`.

`authenticated` needs execute on both functions because the invoker wrapper
calls the private implementation as the requesting role. `PUBLIC`, `anon`, and
`service_role` have execute revoked on both. The internal function retains the
existing `auth.uid()` check, exact walkthrough authorization, CAS, receipt, and
payload behavior. Direct authenticated SQL access to the private function is
therefore no more privileged than the public wrapper, while PostgREST cannot
discover it in the configured exposed schemas.

The hosted security advisor should stop reporting
`authenticated_security_definer_function_executable` for
`public.mutate_saved_annotations` because that public function is no longer a
definer. The private definer remains authenticated-executable by design and is
outside the exposed schemas. PGlite verifies the catalog boundary locally; the
linked advisor result must be confirmed after deployment.

## Pre-cutover recovery snapshot without Docker or paid PITR

The capability rollback does not require a snapshot. A snapshot is required
only if exact pre-KAL-187 row values must be recoverable.

Supabase CLI logical dumps run `pg_dump` in Docker. To stay Docker-free, install
the native client and make one permission-restricted logical archive before the
cutover. Store it only on a FileVault-protected volume, or encrypt it separately
before moving it:

```sh
brew install libpq
umask 077
export PATH="/opt/homebrew/opt/libpq/bin:$PATH"
export SUPABASE_DB_URL='postgresql://...'
pg_dump "$SUPABASE_DB_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --schema=public \
  --schema=private \
  --schema=storage \
  --schema=supabase_migrations \
  --file="walkthru-pre-kal355-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_restore --list walkthru-pre-kal355-*.dump >/dev/null
shasum -a 256 walkthru-pre-kal355-*.dump
unset SUPABASE_DB_URL
```

Do not print or commit the connection string or archive. A restore is a
separate maintenance operation with writes paused; it is not the fast rollback.

## Cutover gates and deploy ordering

Use the KAL-321 preflight in [operational-guardrails.md](../operational-guardrails.md)
before any forward write. Abort before cutover if any of these is true:

- a forward, rollback, or re-forward checksum differs from the reviewed value;
- the reviewed forward build artifact/commit is unavailable or CI is not green;
- the current deployment rollback target has not been recorded;
- the KAL-321 grace/ledger assertions are not green;
- linked database lint/advisors report an error;
- any rollback artifact or operator postcheck is unavailable.

After the forward stack, apply KAL-357 after KAL-352, then KAL-358 after
KAL-357. KAL-358 fails closed unless KAL-321 enforcement is active and the
walkthrough write policies are already in the exact canonical-only KAL-357
state. Run linked lint/advisors
and verify KAL-321 enforcement, KAL-187/KAL-326 canonical policies, absence of
the two superseded walkthrough policies, the public invoker/private definer
catalog split, exact KAL-358 execute privileges, and a real authenticated
upload/annotation smoke test. The advisor must no longer report the public
definer finding. If a database transaction fails, stop: it is atomic, so do not
run later files.

After the forward database succeeds, deploy the reviewed forward web build. If
that web build must be rolled back, run and verify the database capability
rollback first, then roll back the web deploy. That ensures the old web build
never runs against missing legacy capabilities. For re-forward, reverse that
dependency: deploy the compatible forward web/mobile build first, then
re-forward the database. Keep the feature disabled or use a brief maintenance
window during re-forward: forward code can see expected temporary mutation
failures until the final RPC execute grant is restored.

## Rollback

The rollback file guards its required stack and aborts before mutation if
KAL-321, KAL-187/KAL-326, KAL-351/KAL-352, or the KAL-358 split is absent. It
removes both superseded KAL-357 policy names.

```sh
npx supabase db query --linked \
  --file supabase/contract/20260714194500_rollback_kal_321_187_326_351_352.sql
```

Postcheck:

```sql
select enforce_reservations, contract_enforced_at
from private.audio_upload_rollout_config where singleton;

select has_function_privilege(
  'authenticated',
  'public.mutate_saved_annotations(uuid,uuid,jsonb)',
  'execute'
) public_execute,
has_function_privilege(
  'authenticated',
  'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)',
  'execute'
) internal_execute;

select public_function.prosecdef public_security_definer,
  internal_function.prosecdef internal_security_definer
from pg_proc public_function
cross join pg_proc internal_function
where public_function.oid =
    'public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure
  and internal_function.oid =
    'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'::regprocedure;

select count(*)
from private.annotation_mutation_receipts;

select policyname
from pg_policies
where schemaname = 'public'
  and tablename = 'walkthroughs'
  and policyname in (
    'walkthroughs_owner_or_org_insert',
    'walkthroughs_owner_or_org_update',
    'walkthroughs_canonical_insert',
    'walkthroughs_canonical_update',
    'walkthroughs_capability_rollback_update'
  )
order by policyname;
```

Expected: enforcement `false`, timestamp `null`, both execute privileges
`false`, public definer `false`, private definer `true`, and receipt count
unchanged. The policy query must return only
`walkthroughs_canonical_insert` and
`walkthroughs_capability_rollback_update`.

## Re-forward

Do not replay KAL-187 or KAL-351/KAL-352 wholesale. Re-forward in this exact
order. First repeat the full KAL-321 grace/ledger preflight from
[operational-guardrails.md](../operational-guardrails.md). The rollback restores
legacy capabilities, so any observed legacy/direct write starts a fresh 28-hour
clean window. The KAL-321 contract will fail closed until that window passes.

Then run:

```sh
npx supabase db query --linked \
  --file supabase/contract/20260712023000_server_validated_audio_finalization.sql
npx supabase db query --linked \
  --file supabase/contract/20260714194700_restore_kal_187_after_reforward.sql
npx supabase db query --linked \
  --file supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql
npx supabase db query --linked \
  --file supabase/migrations/20260714214602_kal_357_remove_redundant_walkthrough_policies.sql
npx supabase db query --linked \
  --file supabase/contract/20260714195000_restore_kal_351_352_after_reforward.sql
```

Then run linked lint/advisors and the same postcheck. Expected: enforcement
`true`, timestamp non-null, both execute privileges `true`, public definer
`false`, private definer `true`, and receipt count still unchanged. The policy
query must return only `walkthroughs_canonical_insert` and
`walkthroughs_canonical_update`. The public-definer advisor finding must be
absent.

## Verification

No Docker or production database is used by the executable test:

```sh
npm run test -w @walkthrough/web -- \
  src/lib/composite-database-rollback-postgres.test.ts \
  src/lib/audio-rollout-postgres.test.ts \
  src/lib/walkthrough-authorization-postgres.test.ts \
  src/lib/annotation-mutation-postgres.test.ts
```

The test proves:

- rollback transaction atomicity under an injected failure;
- forward to rollback to re-forward execution;
- durable receipt preservation;
- KAL-187/KAL-326 canonical policy retention;
- KAL-357 removal across forward, capability rollback, and re-forward;
- KAL-358 fail-closed dependency ordering, invoker/definer catalog placement,
  exact role privileges, and two-layer rollback/re-forward capability control;
- removed historical organization creators do not regain write access.

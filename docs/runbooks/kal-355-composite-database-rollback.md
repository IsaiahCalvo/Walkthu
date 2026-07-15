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
- KAL-351/KAL-352/KAL-358 and KAL-353/KAL-359: revokes authenticated execution
  of both public invoker entrypoints and both private privileged implementations
  while preserving every function, helper, edit/revision row, and receipt.
- KAL-357: removes the superseded KAL-321 walkthrough insert/update policies;
  rollback and re-forward also leave exactly one policy per write operation.
- KAL-362: retains prepared account-deletion state and the Auth boundary. Both
  rollback and re-forward keep the upload freeze; re-forward restores the
  narrow prepared Auth-cascade exceptions after KAL-321/KAL-187 replace their
  walkthrough, audio, and pending-upload guards.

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
- KAL-353 forward: `999951961a10cda5ca905469df8e672a18baf6d0e2e11cce9f3fd81d0a871277`
- KAL-359 forward: `5196f11dbcb254599b138461d608ea28473a9219a5ef772de1f68de27f710192`
- KAL-362 Auth-cascade forward: `784ebd86bcc5b4f615cdf76ab32fb76aede3e7a410e3d0a9d6dbd6fae0bd2f97`
- KAL-362 orchestration forward: `a1061b2f7bccdb279d5cd88792c6af990217c1ce248dc471a0906f905d50cbfe`
- KAL-362 Storage reconcile no-op forward: `61f54c40ca57c9f2ec1ac99e0dd863f4bc8c840a134ec8e93e3d18c4b654c6a2`
- KAL-362 Storage reconcile no-op rollback: `0ea09a8e217064ca01c77962a65dd79fbf62aae8bf9ca2a76864941b82a5ce25`
- KAL-362 generated-column Storage no-op forward: `05f7d06beb9be67d19a646762cf644a2aa5e7b13d4bf0d9b87dd02d32a061f15`
- KAL-362 generated-column Storage no-op rollback: `991cd86e9d746b6acf61dadabc4fd0d2aacfa3fb7f828d57a8227b74d31ae8b0`
- KAL-362 pending-scaffold Auth-cascade forward: `64356343fc84a3b3bac0b3999f4a3aa87504097d04346b10eaa63eb8bfb5b3d7`
- KAL-362 pending-scaffold Auth-cascade rollback: `f0169957e27528b341f7cf4752629e9e4e2fda0fd2fa7ec07d9fc139b4cad933`
- rollback: `f9aa5a4a14bcf00eff65b99e74270077fd3bb0681b18a274752ea39b36198781`
- KAL-187 re-forward: `3294eb049a0505cfeb8429182caa014e28dd82ccaac459ba17a84a3bd5c65b0b`
- KAL-362 re-forward: `5fceb468e902c42e0375cdd7d1cd7cad30fcc3befddea090eaa0e0af75bf7adc`
- KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 re-forward: `0b032e97cc69325aa7345e32b65cb08e7025a837334d04e41ed3921f0ed9eb05`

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

## KAL-359 imported-PDF RPC security boundary

KAL-359 applies the same boundary to
`public.commit_imported_pdf_annotation_edits(...)`: the exact public signature
is a `SECURITY INVOKER` wrapper, and the unchanged KAL-353 body lives at
`private.commit_imported_pdf_annotation_edits_internal(...)` as a
`SECURITY DEFINER`. `authenticated` has execute on both layers; `PUBLIC`,
`anon`, and `service_role` do not. The private schema is not exposed to
PostgREST.

The hosted advisor must not report
`authenticated_security_definer_function_executable` for either public RPC.
PGlite proves exact catalog, ACL, behavior, anonymous denial, and rollback
semantics; linked advisor and authenticated PostgREST smoke remain deployment
gates.

## KAL-362 account-deletion boundary

Account deletion must use the server workflow, never a direct Dashboard or SQL
Auth deletion. The server verifies the current user, prepares the deletion,
and the database deterministically transfers every discoverable public
`owner_id -> auth.users(id)` row in a surviving organization. Reservation,
ledger, and actual Storage ownership transfer with that organization graph.
Only personal or no-survivor-organization Storage remains in the purge
manifest. The server removes those exact objects through the Storage API,
verifies no owned objects remain, and only then calls Auth Admin deletion.

Preparation freezes new writes by the deleting account. If any surviving
organization row cannot transfer, the preparation statement rolls back
atomically and Auth deletion does not run. The final Auth trigger also rejects
if shared ownership appeared after preparation or the prepared successor is no
longer active. Retry preparation to transfer late writes; resolve an invalid
successor before retrying. Do not delete `storage.objects` with SQL; use the
Storage API for purges. KAL-355 retains the prepared state and Auth trigger,
while its KAL-321 rollback temporarily removes the protected child triggers.
The KAL-362 re-forward companion restores the exact narrow exception after
KAL-321/KAL-187 are reapplied. This includes pending upload scaffolds only
inside the exact prepared, nested Auth cascade. Direct scaffold/walkthrough
deletes and unprepared Auth deletion remain blocked.

The freeze uses restrictive Storage INSERT/UPDATE policies, so it composes with
KAL-187/KAL-360 permissive policies instead of replacing them. A Storage trigger
also rejects privileged INSERT/UPDATE metadata that retains the deleting owner,
including writes from signed-upload tokens that bypass RLS. The retained request
keeps that fence active after completion. A reservation trigger blocks new
signed-audio staging authorization and updates once preparation starts.
KAL-321's reference reconciliation performs an exact row-no-op Storage UPDATE;
`storage.objects.path_tokens` is generated after BEFORE triggers, so the fence
compares every writable column while excluding only that non-writable generated
value. That unchanged writable row alone is allowed so organization owner
transfer can refresh deferred ledger validation. Inserts and semantic updates
owned by the deleting account remain blocked.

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
KAL-357. Apply KAL-353, then KAL-359; KAL-359 fails closed unless both the
reviewed KAL-353 RPC and exact KAL-358 split are present. KAL-358 fails closed
unless KAL-321 enforcement is active and the
walkthrough write policies are already in the exact canonical-only KAL-357
state. Run linked lint/advisors
and verify KAL-321 enforcement, KAL-187/KAL-326 canonical policies, absence of
the two superseded walkthrough policies, both public-invoker/private-definer
catalog splits, exact KAL-358/KAL-359 execute privileges, and real authenticated
upload/annotation/imported-edit smoke tests. The advisor must no longer report
either public-definer finding. If a database transaction fails, stop: it is
atomic, so do not run later files.

KAL-353 has an earlier timestamp than the already-recorded KAL-357/KAL-358
migrations, so a normal migration push will omit or refuse it. Preview the
linked plan with the historical-migration flag:

```sh
npx supabase db push --linked --dry-run --include-all
```

The preview must list exactly these two files, in this order, and no others:

1. `20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql`
2. `20260714233000_kal_359_imported_pdf_annotation_rpc_invoker.sql`

If that exact allowlist matches, apply the same reviewed plan:

```sh
npx supabase db push --linked --include-all
```

Do not run the non-`--include-all` form for this cutover. Confirm both versions
in linked migration history before continuing to lint, advisors, catalog/ACL
checks, and authenticated smoke tests.

After the forward database succeeds, deploy the reviewed forward web build. If
that web build must be rolled back, run and verify the database capability
rollback first, then roll back the web deploy. That ensures the old web build
never runs against missing legacy capabilities. For re-forward, reverse that
dependency: deploy the compatible forward web/mobile build first, then
re-forward the database. Keep the feature disabled or use a brief maintenance
window during re-forward: forward code can see expected temporary mutation
failures until the final RPC execute grant is restored.

## Rollback

Do not routinely roll back the pending-scaffold Auth-cascade exception when
rolling back only the web deploy; older web builds are compatible. Run its
standalone capability rollback only if that exception is suspected or the
selected database target explicitly requires KAL-187's strict predecessor.
When combining rollbacks, run it before the Storage no-op rollback and before
the composite rollback, while the KAL-187 guards and KAL-362 predicate exist:

```sh
npx supabase db query --linked \
  --file supabase/contract/20260715190859_rollback_kal_362_pending_scaffold_auth_cascade.sql
```

Do not routinely roll back the Storage reconcile no-op when rolling back only
the web deploy; older web builds are compatible with the narrower database
exception. Run its standalone capability rollback only if the no-op exception
itself is suspected or the selected database rollback target explicitly
requires the pre-fix strict fence. When combining it with the composite
rollback, use the generated-column rollback when version `20260715201000` is
installed. Run it after the pending-scaffold rollback and before the composite
rollback, while the KAL-362 request table and exact Storage trigger are present:

```sh
npx supabase db query --linked \
  --file supabase/contract/20260715201000_rollback_kal_362_storage_generated_column_noop.sql
```

Use the older rollback below only when `20260715182639` is installed and
`20260715201000` is not. Do not run both; the newer rollback already restores
the strict Storage fence.

```sh
npx supabase db query --linked \
  --file supabase/contract/20260715182639_rollback_kal_362_storage_reconcile_noop.sql
```

The rollback file guards its required stack and aborts before mutation if
KAL-321, KAL-187/KAL-326, KAL-351/KAL-352, KAL-353, either KAL-358/KAL-359
split, KAL-362, or either split's exact pre-rollback execute ACL is absent. Unexpected
execute grantees and authenticated grant options fail closed. It removes both
superseded KAL-357 policy names.

```sh
npx supabase db query --linked \
  --file supabase/contract/20260714194500_rollback_kal_321_187_326_351_352.sql
```

After re-forwarding KAL-321/KAL-187, run the updated
`20260715072000_restore_kal_362_after_reforward.sql` after those restores. It
restores the prepared Auth cascade across the protected child and pending
scaffold guards, plus the generated-column-safe exact Storage no-op exception.
It aborts before replacement unless `path_tokens` remains the expected stored
generated column.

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

select has_function_privilege(
  'authenticated',
  'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)',
  'execute'
) imported_public_execute,
has_function_privilege(
  'authenticated',
  'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)',
  'execute'
) imported_internal_execute;

select public_function.prosecdef public_security_definer,
  internal_function.prosecdef internal_security_definer
from pg_proc public_function
cross join pg_proc internal_function
where public_function.oid =
    'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
  and internal_function.oid =
    'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure;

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

select trigger.tgname, trigger.tgenabled, trigger.tgtype::integer
from pg_trigger trigger
where trigger.tgrelid = 'auth.users'::regclass
  and trigger.tgname = 'prepare_walkthru_auth_user_delete_cascade'
  and not trigger.tgisinternal;

select policy.polname, policy.polpermissive,
  pg_get_expr(policy.polwithcheck, policy.polrelid) write_check
from pg_policy policy
where policy.polrelid = 'storage.objects'::regclass
  and policy.polname in (
    'account_deletion_active_insert',
    'account_deletion_active_update'
  )
order by policy.polname;
```

Expected: enforcement `false`, timestamp `null`, all four execute privileges
`false`, both public definers `false`, both private definers `true`, and receipt
counts unchanged. The policy query must return only
`walkthroughs_canonical_insert` and
`walkthroughs_capability_rollback_update`. The Auth trigger must be enabled
with type `11`; the Storage insert check must include
`current_user_account_is_active`. Both account-deletion policies must be
restrictive (`polpermissive = false`), so they compose with KAL-187/KAL-360
permissive policies without replacing finalized-preview immutability.

## Re-forward

Do not replay KAL-187 or KAL-351/KAL-352 wholesale. Re-forward in this exact
order. First repeat the full KAL-321 grace/ledger preflight from
[operational-guardrails.md](../operational-guardrails.md). The rollback restores
legacy capabilities, so any observed legacy/direct write starts a fresh 28-hour
clean window. The KAL-321 contract will fail closed until that window passes.
The final re-forward artifact also fails closed unless all four RPC functions
have the exact rollback ACL (owner-only execution); it then restores only the
non-grantable authenticated execute grants and verifies that postcondition.

Then run:

```sh
npx supabase db query --linked \
  --file supabase/contract/20260712023000_server_validated_audio_finalization.sql
npx supabase db query --linked \
  --file supabase/contract/20260714194700_restore_kal_187_after_reforward.sql
npx supabase db query --linked \
  --file supabase/contract/20260715072000_restore_kal_362_after_reforward.sql
npx supabase db query --linked \
  --file supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql
npx supabase db query --linked \
  --file supabase/migrations/20260714214602_kal_357_remove_redundant_walkthrough_policies.sql
npx supabase db query --linked \
  --file supabase/contract/20260714195000_restore_kal_351_352_after_reforward.sql
```

Then run linked lint/advisors and the same postcheck. Expected: enforcement
`true`, timestamp non-null, all four execute privileges `true`, both public
definers `false`, both private definers `true`, and receipt counts still
unchanged. The policy query must return only `walkthroughs_canonical_insert`
and `walkthroughs_canonical_update`. Both public-definer advisor findings must
be absent.

## Verification

No Docker or production database is used by the executable test:

```sh
npm run test -w @walkthrough/web -- \
  src/lib/composite-database-rollback-postgres.test.ts \
  src/lib/auth-account-delete-cascade-postgres.test.ts \
  src/lib/audio-rollout-postgres.test.ts \
  src/lib/walkthrough-authorization-postgres.test.ts \
  src/lib/annotation-mutation-postgres.test.ts \
  src/lib/imported-pdf-annotation-edits-postgres.test.ts
```

The test proves:

- rollback transaction atomicity under an injected failure;
- forward to rollback to re-forward execution;
- durable receipt preservation;
- KAL-187/KAL-326 canonical policy retention;
- KAL-357 removal across forward, capability rollback, and re-forward;
- KAL-362 prepared survivor-organization transfer, personal-only purge
  manifest, exact Auth trigger, upload freeze, KAL-321 reconcile no-op, semantic
  Storage-write rejection, pending-scaffold cascade with unprepared denial,
  and rollback/re-forward restore;
- KAL-358 fail-closed dependency ordering, invoker/definer catalog placement,
  exact role privileges, and two-layer rollback/re-forward capability control;
- KAL-359 KAL-353/KAL-358 dependency guards, unchanged privileged body,
  exact catalog/ACL/anonymous denial, advisor expectation, and two-layer
  rollback/re-forward capability control;
- rollback/re-forward rejection of unexpected RPC executors and grant options;
- removed historical organization creators do not regain write access.

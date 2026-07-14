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
- KAL-351/KAL-352: revokes authenticated execution of the mutation RPC while
  preserving the function, helpers, annotation revisions, and every receipt.

Do not use `supabase migration repair` as rollback. Migration history remains
truthful because no migration is claimed to be unapplied.

Artifact SHA-256 values:

- rollback: `2e2869b28ed418a9421e0c204a78cd55a129f2cf58bebb291bb4c2c373d78527`
- KAL-187 re-forward: `73e0b3539666bf5fbce75521fe1cbdc09427e1fb6186d598bffbe8ea3ddef696`
- KAL-351/KAL-352 re-forward: `bf454379de67268c2acf0cd4870224f1f361901802aeb6506d3e276ec4962577`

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

After the forward stack, run linked lint/advisors and verify KAL-321 enforcement,
KAL-187/KAL-326 canonical policies, KAL-351/KAL-352 execute privilege, and a
real authenticated upload/annotation smoke test. If a database transaction
fails, stop: it is atomic, so do not run later files.

After the forward database succeeds, deploy the reviewed forward web build. If
that web build must be rolled back, run and verify the database capability
rollback first, then roll back the web deploy. That ensures the old web build
never runs against missing legacy capabilities. For re-forward, reverse that
dependency: deploy the compatible forward web/mobile build first, then
re-forward the database. Keep the feature disabled or use a brief maintenance
window during re-forward: forward code can see expected temporary mutation
failures until the final RPC execute grant is restored.

## Rollback

The rollback file guards the exact deployed stack and aborts before mutation if
KAL-321, KAL-187/KAL-326, or KAL-351/KAL-352 is absent.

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
);

select count(*)
from private.annotation_mutation_receipts;
```

Expected: enforcement `false`, timestamp `null`, execute privilege `false`, and
receipt count unchanged.

## Re-forward

Do not replay KAL-187 or KAL-351/KAL-352 wholesale. Re-forward in this exact
order:

```sh
npx supabase db query --linked \
  --file supabase/contract/20260712023000_server_validated_audio_finalization.sql
npx supabase db query --linked \
  --file supabase/contract/20260714194700_restore_kal_187_after_reforward.sql
npx supabase db query --linked \
  --file supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql
npx supabase db query --linked \
  --file supabase/contract/20260714195000_restore_kal_351_352_after_reforward.sql
```

Then run linked lint/advisors and the same postcheck. Expected: enforcement
`true`, timestamp non-null, execute privilege `true`, and receipt count still
unchanged.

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
- removed historical organization creators do not regain write access.

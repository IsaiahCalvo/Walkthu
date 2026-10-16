import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const sql = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const baselineSql = sql(
  "apps/web/src/test/audio-rollout-postgres-baseline.sql",
);
const authorizationBaselineSql = sql(
  "apps/web/src/test/walkthrough-authorization-postgres-baseline.sql",
);
const expandSql = sql(
  "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
);
const contractSql = sql(
  "supabase/contract/20260712023000_server_validated_audio_finalization.sql",
);
const authorizationSql = sql(
  "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
);
const performanceSql = sql(
  "supabase/migrations/20260714150933_kal_326_consolidate_rls_performance_policies.sql",
);
const annotationMutationSql = sql(
  "supabase/migrations/20260714153411_kal_351_annotation_mutation_contract.sql",
);
const annotationCreateRestoreSql = sql(
  "supabase/migrations/20260714171157_kal_352_annotation_create_restore_contract.sql",
);
const walkthroughPolicyCleanupSql = sql(
  "supabase/migrations/20260714214602_kal_357_remove_redundant_walkthrough_policies.sql",
);
const rpcInvokerSql = sql(
  "supabase/migrations/20260714221610_kal_358_rpc_invoker_entrypoint.sql",
);
const rollbackSql = sql(
  "supabase/contract/20260714194500_rollback_kal_321_187_326_351_352.sql",
);
const restoreAuthorizationSql = sql(
  "supabase/contract/20260714194700_restore_kal_187_after_reforward.sql",
);
const restoreAccountDeletionSql = sql(
  "supabase/contract/20260715072000_restore_kal_362_after_reforward.sql",
);
const restoreSql = sql(
  "supabase/contract/20260714195000_restore_kal_351_352_after_reforward.sql",
);

const ACTOR = "11111111-1111-4111-8111-111111111111";
const MUTATION = "22222222-2222-4222-8222-222222222222";
const WALKTHROUGH = "33333333-3333-4333-8333-333333333333";
const ORGANIZATION = "44444444-4444-4444-8444-444444444444";
const REMOVED_CREATOR = "55555555-5555-4555-8555-555555555555";
const ORG_WALKTHROUGH = "66666666-6666-4666-8666-666666666666";
const PERSONAL_WALKTHROUGH = "77777777-7777-4777-8777-777777777777";
const PERSONAL_RECORDING = "88888888-8888-4888-8888-888888888888";
const PENDING_WALKTHROUGH = "99999999-9999-4999-8999-999999999999";
const PENDING_FLOOR = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PENDING_ASSET = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
// DB fixture/cleanup budgets are centralized in the postgres-integration
// project in vitest.config.ts; explicit per-case limits stay local.
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-355 composite database rollback", () => {
  it("keeps the KAL-357 cleanup bounded to two guarded policy drops", () => {
    const executable = walkthroughPolicyCleanupSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));

    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(walkthroughPolicyCleanupSql).toContain("pg_advisory_xact_lock");
    expect(walkthroughPolicyCleanupSql).toContain(
      "set local lock_timeout = '5s'",
    );
    expect(walkthroughPolicyCleanupSql).toContain(
      "set local statement_timeout = '2min'",
    );
    expect(walkthroughPolicyCleanupSql).toContain(
      "set local search_path = pg_catalog",
    );
    expect(walkthroughPolicyCleanupSql).toContain(
      "from pg_catalog.pg_policy policy_record",
    );
    expect(walkthroughPolicyCleanupSql).toContain(
      "policy_record.polpermissive",
    );
    expect(walkthroughPolicyCleanupSql).toContain(
      "array['authenticated'::regrole::oid]",
    );
    expect(walkthroughPolicyCleanupSql).toContain("pg_catalog.pg_get_expr");
    expect(
      walkthroughPolicyCleanupSql.match(/drop policy if exists/gi),
    ).toHaveLength(2);
    expect(walkthroughPolicyCleanupSql).toMatch(
      /drop policy if exists walkthroughs_owner_or_org_insert\s+on public\.walkthroughs/i,
    );
    expect(walkthroughPolicyCleanupSql).toMatch(
      /drop policy if exists walkthroughs_owner_or_org_update\s+on public\.walkthroughs/i,
    );
    expect(walkthroughPolicyCleanupSql).not.toMatch(/create policy/i);
    expect(walkthroughPolicyCleanupSql).not.toMatch(/\bdelete\s+from\b/i);
    expect(walkthroughPolicyCleanupSql).not.toMatch(/\bupdate\s+public\./i);
  });

  it("removes the 42501 failure while preserving the pending guard", async () => {
    const database = await deployedDatabase({ applyPolicyCleanup: false });
    await database.exec(`
      insert into public.organizations(id, created_by)
      values ('${ORGANIZATION}', '${REMOVED_CREATOR}');
      insert into public.organization_members(
        organization_id, user_id, role, status
      ) values ('${ORGANIZATION}', '${ACTOR}', 'member', 'active');
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values
      (
        '${PENDING_WALKTHROUGH}', '${REMOVED_CREATOR}', '${ORGANIZATION}',
        'pending-policy-bypass', 'Original name'
      ),
      (
        '${PERSONAL_WALKTHROUGH}', '${ACTOR}', null,
        'policy-cleanup-positive', 'Original personal name'
      );
      insert into public.floors(
        id, owner_id, walkthrough_id, client_id, name
      ) values (
        '${PENDING_FLOOR}', '${REMOVED_CREATOR}', '${PENDING_WALKTHROUGH}',
        'pending-policy-bypass', 'Pending floor'
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind
      ) values (
        '${PENDING_ASSET}', '${REMOVED_CREATOR}', '${PENDING_WALKTHROUGH}',
        '${PENDING_FLOOR}', 'pending-policy-bypass', 'source'
      );
      insert into private.walkthrough_upload_scaffolds(
        walkthrough_id, floor_id, asset_id, actor_id, storage_path
      ) values (
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${REMOVED_CREATOR}',
        '${REMOVED_CREATOR}/walkthroughs/${PENDING_WALKTHROUGH}/source.pdf'
      );

      -- Isolate the RLS boundary: the trigger is separate defense in depth.
      alter table public.walkthroughs
        disable trigger enforce_pending_walkthrough_scaffold;
    `);

    await becomeAuthenticated(database, ACTOR);
    await expect(
      database.exec(`
        update public.walkthroughs
        set name = 'Stale policy permission failure'
        where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).rejects.toThrow(
      "permission denied for function user_can_write_walkthrough",
    );

    await becomePostgres(database);
    await database.exec(walkthroughPolicyCleanupSql);
    expect(await walkthroughWritePolicyNames(database)).toEqual([
      "walkthroughs_canonical_insert",
      "walkthroughs_canonical_update",
    ]);

    await becomeAuthenticated(database, ACTOR);
    const legitimateWrite = await database.exec(`
      update public.walkthroughs
      set name = 'Canonical policy succeeds'
      where id = '${PERSONAL_WALKTHROUGH}';
    `);
    expect(legitimateWrite.at(-1)?.affectedRows).toBe(1);

    await becomePostgres(database);
    await database.exec(
      `select set_config('request.jwt.claim.sub', '${ACTOR}', false);`,
    );
    const predicates = await database.query<{
      legacyAllows: boolean;
      canonicalAllows: boolean;
    }>(`
      select
        private.user_can_write_walkthrough(
          (select auth.uid()), '${PENDING_WALKTHROUGH}'
        ) "legacyAllows",
        private.current_user_can_write_walkthrough(
          '${PENDING_WALKTHROUGH}'
        ) "canonicalAllows";
    `);
    expect(predicates.rows).toEqual([
      { legacyAllows: true, canonicalAllows: false },
    ]);

    await becomeAuthenticated(database, ACTOR);
    const canonicalWrite = await database.exec(`
      update public.walkthroughs
      set name = 'Canonical policy blocks bypass'
      where id = '${PENDING_WALKTHROUGH}';
    `);
    expect(canonicalWrite.at(-1)?.affectedRows).toBe(0);
  });

  // This case initializes four independent WASM databases before its checks.
  // Keep their cold setup inside a local deadline while retaining every assertion.
  it("fails closed before removing policies when prerequisites are absent", async () => {
    const contractDatabase = await deployedDatabase({
      applyPolicyCleanup: false,
    });
    await contractDatabase.exec(`
      update private.audio_upload_rollout_config
      set enforce_reservations = false,
          contract_enforced_at = null
      where singleton;
    `);
    await expect(
      contractDatabase.exec(walkthroughPolicyCleanupSql),
    ).rejects.toThrow("KAL-357 requires the active KAL-321 contract");
    await contractDatabase.exec("rollback");
    expect(await walkthroughWritePolicyNames(contractDatabase)).toEqual([
      "walkthroughs_canonical_insert",
      "walkthroughs_canonical_update",
      "walkthroughs_owner_or_org_insert",
      "walkthroughs_owner_or_org_update",
    ]);

    const policyDatabase = await deployedDatabase({
      applyPolicyCleanup: false,
    });
    await policyDatabase.exec(
      "drop policy walkthroughs_canonical_update on public.walkthroughs",
    );
    await expect(
      policyDatabase.exec(walkthroughPolicyCleanupSql),
    ).rejects.toThrow("KAL-357 requires canonical walkthrough write policies");
    await policyDatabase.exec("rollback");
    expect(await walkthroughWritePolicyNames(policyDatabase)).toEqual([
      "walkthroughs_canonical_insert",
      "walkthroughs_owner_or_org_insert",
      "walkthroughs_owner_or_org_update",
    ]);

    const predicateDatabase = await deployedDatabase({
      applyPolicyCleanup: false,
    });
    await predicateDatabase.exec(`
      drop policy walkthroughs_canonical_update on public.walkthroughs;
      create policy walkthroughs_canonical_update on public.walkthroughs
        for update to authenticated using (true) with check (true);
    `);
    await expect(
      predicateDatabase.exec(walkthroughPolicyCleanupSql),
    ).rejects.toThrow("KAL-357 requires canonical walkthrough write policies");
    await predicateDatabase.exec("rollback");
    expect(await walkthroughWritePolicyNames(predicateDatabase)).toEqual([
      "walkthroughs_canonical_insert",
      "walkthroughs_canonical_update",
      "walkthroughs_owner_or_org_insert",
      "walkthroughs_owner_or_org_update",
    ]);

    const insertPolicyDatabase = await deployedDatabase({
      applyPolicyCleanup: false,
    });
    await insertPolicyDatabase.exec(`
      drop policy walkthroughs_canonical_insert on public.walkthroughs;
      create policy walkthroughs_canonical_insert on public.walkthroughs
        as restrictive for insert to anon with check (true);
    `);
    await expect(
      insertPolicyDatabase.exec(walkthroughPolicyCleanupSql),
    ).rejects.toThrow("KAL-357 requires canonical walkthrough write policies");
    await insertPolicyDatabase.exec("rollback");
    expect(await walkthroughWritePolicyNames(insertPolicyDatabase)).toEqual([
      "walkthroughs_canonical_insert",
      "walkthroughs_canonical_update",
      "walkthroughs_owner_or_org_insert",
      "walkthroughs_owner_or_org_update",
    ]);
  }, 30_000);

  it("fails KAL-358 closed when KAL-321 or canonical-only KAL-357 state is absent", async () => {
    const contractDatabase = await deployedDatabase({
      applyRpcInvoker: false,
    });
    await contractDatabase.exec(`
      update private.audio_upload_rollout_config
      set enforce_reservations = false,
          contract_enforced_at = null
      where singleton;
    `);
    await expect(contractDatabase.exec(rpcInvokerSql)).rejects.toThrow(
      "KAL-358 requires the active KAL-321 contract",
    );
    await contractDatabase.exec("rollback");
    expect(
      await contractDatabase.query(
        "select to_regprocedure('private.mutate_saved_annotations_internal(uuid,uuid,jsonb)')",
      ),
    ).toMatchObject({ rows: [{ to_regprocedure: null }] });

    const policyDatabase = await deployedDatabase({ applyRpcInvoker: false });
    await policyDatabase.exec(`
      create policy walkthroughs_owner_or_org_update on public.walkthroughs
        for update to authenticated using (true) with check (true);
    `);
    await expect(policyDatabase.exec(rpcInvokerSql)).rejects.toThrow(
      "KAL-358 requires KAL-357 canonical-only walkthrough writes",
    );
    await policyDatabase.exec("rollback");
    expect(
      await policyDatabase.query(
        "select to_regprocedure('private.mutate_saved_annotations_internal(uuid,uuid,jsonb)')",
      ),
    ).toMatchObject({ rows: [{ to_regprocedure: null }] });
  });

  it("is one guarded transaction and contains no destructive application-data DDL", () => {
    const executable = rollbackSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));

    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(executable.filter((line) => /^begin;$/i.test(line))).toHaveLength(1);
    expect(executable.filter((line) => /^commit;$/i.test(line))).toHaveLength(
      1,
    );
    expect(rollbackSql).toContain("pg_advisory_xact_lock");
    expect(rollbackSql).toContain("set local lock_timeout = '5s'");
    expect(rollbackSql).toContain("set local statement_timeout = '2min'");
    expect(rollbackSql).toMatch(
      /revoke all on function public\.mutate_saved_annotations/i,
    );
    expect(rollbackSql).toMatch(
      /revoke all on function\s+private\.mutate_saved_annotations_internal/i,
    );
    expect(rollbackSql).toMatch(
      /revoke all on function public\.commit_imported_pdf_annotation_edits/i,
    );
    expect(rollbackSql).toMatch(
      /revoke all on function\s+private\.commit_imported_pdf_annotation_edits_internal/i,
    );
    expect(rollbackSql).not.toMatch(/\bdrop\s+table\b/i);
    expect(rollbackSql).not.toMatch(/\btruncate\b/i);
    expect(rollbackSql).not.toMatch(/\bdelete\s+from\b/i);
    expect(rollbackSql).not.toMatch(/\bupdate\s+public\./i);
    expect(rollbackSql).toContain(
      "private.current_user_account_is_active()",
    );
    expect(rollbackSql).toContain(
      "KAL-355 requires the deployed KAL-362 account deletion boundary",
    );
    expect(restoreAccountDeletionSql).toContain(
      "private.current_user_account_is_active()",
    );
    expect(restoreAccountDeletionSql).toContain(
      "private.is_supabase_auth_user_delete_cascade(uuid, uuid)",
    );
    expect(restoreAccountDeletionSql).toContain(
      "(to_jsonb(new) - 'path_tokens') is not distinct from",
    );
    expect(restoreSql).toMatch(
      /grant execute on function public\.mutate_saved_annotations/i,
    );
    expect(restoreSql).toMatch(
      /grant execute on function\s+private\.mutate_saved_annotations_internal/i,
    );
    expect(restoreSql).toMatch(
      /grant execute on function public\.commit_imported_pdf_annotation_edits/i,
    );
    expect(restoreSql).toMatch(
      /grant execute on function\s+private\.commit_imported_pdf_annotation_edits_internal/i,
    );
    expect(restoreSql).toMatch(
      /revoke all on function public\.mutate_saved_annotations/i,
    );
    expect(restoreSql).toMatch(
      /revoke all on function\s+private\.mutate_saved_annotations_internal/i,
    );
    expect(restoreSql).toMatch(
      /revoke all on function public\.commit_imported_pdf_annotation_edits/i,
    );
    expect(restoreSql).toMatch(
      /revoke all on function\s+private\.commit_imported_pdf_annotation_edits_internal/i,
    );
  });

  it("preserves receipts through forward, rollback, and re-forward", async () => {
    const database = await deployedDatabase();
    await database.exec(`
      insert into public.organizations(id, created_by)
      values ('${ORGANIZATION}', '${ACTOR}');
      insert into public.organization_members(
        organization_id, user_id, role, status
      ) values ('${ORGANIZATION}', '${REMOVED_CREATOR}', 'member', 'removed');
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values
      (
        '${ORG_WALKTHROUGH}', '${REMOVED_CREATOR}', '${ORGANIZATION}',
        'removed-creator-test', 'Removed creator test'
      );
      insert into private.annotation_mutation_receipts(
        actor_id, mutation_id, walkthrough_id, payload_hash,
        result_metadata, completed_at
      ) values (
        '${ACTOR}', '${MUTATION}', '${WALKTHROUGH}',
        decode(repeat('ab', 32), 'hex'),
        '{"mutationId":"${MUTATION}","annotations":[]}'::jsonb,
        now()
      );
    `);
    expect(await canWrite(database, REMOVED_CREATOR, ORG_WALKTHROUGH)).toBe(
      false,
    );
    expect(await deploymentState(database)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
      receiptCount: 1,
      walkthroughCanonicalRead: true,
      annotationCanonicalRead: true,
    });
    expect(await rpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: true,
      authenticatedInternal: true,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });
    expect(await importedPdfRpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: true,
      authenticatedInternal: true,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });

    await database.exec(rollbackSql);
    expect(await canWrite(database, REMOVED_CREATOR, ORG_WALKTHROUGH)).toBe(
      false,
    );
    const mutationPrivilege = await database.query<{ allowed: boolean }>(`
      select has_table_privilege(
        'authenticated', 'public.audio_recordings', 'select,update,delete'
      ) allowed
    `);
    expect(mutationPrivilege.rows[0]?.allowed).toBe(true);
    const audioTriggers = await database.query<{
      triggerName: string;
      securityDefiner: boolean;
      ownerName: string;
    }>(`
      select trigger.tgname "triggerName",
        procedure.prosecdef "securityDefiner",
        owner.rolname "ownerName"
      from pg_trigger trigger
      join pg_proc procedure on procedure.oid = trigger.tgfoid
      join pg_roles owner on owner.oid = procedure.proowner
      where trigger.tgrelid = 'public.audio_recordings'::regclass
        and not trigger.tgisinternal
      order by trigger.tgname
    `);
    expect(audioTriggers.rows).not.toContainEqual(
      expect.objectContaining({
        triggerName: "protect_audio_recording_deletion_fields",
      }),
    );
    expect(audioTriggers.rows.every((trigger) => trigger.securityDefiner)).toBe(
      true,
    );
    expect(
      audioTriggers.rows.every((trigger) => trigger.ownerName === "postgres"),
    ).toBe(true);
    expect(await deploymentState(database)).toEqual({
      enforceReservations: false,
      contractEnforced: false,
      authenticatedCanMutate: false,
      receiptCount: 1,
      walkthroughCanonicalRead: true,
      walkthroughCanonicalInsert: true,
      walkthroughCanonicalUpdate: false,
      walkthroughLegacyAll: false,
      walkthroughLegacyInsert: false,
      walkthroughLegacyUpdate: false,
      walkthroughRollbackUpdate: true,
      annotationCanonicalRead: true,
      scaffoldTableRetained: true,
    });
    expect(await rpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: false,
      authenticatedInternal: false,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });
    expect(await importedPdfRpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: false,
      authenticatedInternal: false,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });

    await database.exec(contractSql);
    await database.exec(restoreAuthorizationSql);
    await database.exec(restoreAccountDeletionSql);
    await database.exec(performanceSql);
    await database.exec(walkthroughPolicyCleanupSql);
    await database.exec(restoreSql);

    expect(await deploymentState(database)).toEqual({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
      receiptCount: 1,
      walkthroughCanonicalRead: true,
      walkthroughCanonicalInsert: true,
      walkthroughCanonicalUpdate: true,
      walkthroughLegacyAll: false,
      walkthroughLegacyInsert: false,
      walkthroughLegacyUpdate: false,
      walkthroughRollbackUpdate: false,
      annotationCanonicalRead: true,
      scaffoldTableRetained: true,
    });
    expect(await rpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: true,
      authenticatedInternal: true,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });
    expect(await importedPdfRpcExecutionBoundary(database)).toEqual({
      authenticatedPublic: true,
      authenticatedInternal: true,
      publicSecurityDefiner: false,
      internalSecurityDefiner: true,
    });
  });

  it("rolls back every change when an in-transaction step fails", async () => {
    const database = await deployedDatabase();
    const failingRollback = rollbackSql.replace(
      /commit;\s*$/i,
      "select 1 / 0;\ncommit;",
    );

    await expect(database.exec(failingRollback)).rejects.toThrow();
    await database.exec("rollback;");

    expect(await deploymentState(database)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
      walkthroughCanonicalRead: true,
      walkthroughLegacyAll: false,
      annotationCanonicalRead: true,
    });
  });

  it("rejects rollback and re-forward when the KAL-352 marker is absent", async () => {
    const rollbackDatabase = await deployedDatabase();
    await rollbackDatabase.exec(
      "drop function private.annotation_restorable_stroke_point_count(jsonb)",
    );
    await expect(rollbackDatabase.exec(rollbackSql)).rejects.toThrow(
      "KAL-355 requires the deployed KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 contract",
    );
    await rollbackDatabase.exec("rollback");
    expect(await deploymentState(rollbackDatabase)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
    });

    const restoreDatabase = await deployedDatabase();
    await restoreDatabase.exec(rollbackSql);
    await restoreDatabase.exec(contractSql);
    await restoreDatabase.exec(restoreAuthorizationSql);
    await restoreDatabase.exec(restoreAccountDeletionSql);
    await restoreDatabase.exec(performanceSql);
    await restoreDatabase.exec(
      "drop function private.annotation_restorable_stroke_point_count(jsonb)",
    );
    await expect(restoreDatabase.exec(restoreSql)).rejects.toThrow(
      "KAL-355 re-forward requires retained KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 state",
    );
    await restoreDatabase.exec("rollback");
    expect(await deploymentState(restoreDatabase)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: false,
    });
  });

  it("fails the KAL-362 re-forward closed when path_tokens becomes writable", async () => {
    const database = await deployedDatabase();
    await database.exec(rollbackSql);
    await database.exec(contractSql);
    await database.exec(restoreAuthorizationSql);
    await database.exec(`
      alter table storage.objects drop column path_tokens;
      alter table storage.objects add column path_tokens text[];
    `);

    await expect(database.exec(restoreAccountDeletionSql)).rejects.toThrow(
      "KAL-355 KAL-362 re-forward requires generated Storage path_tokens",
    );
    await database.exec("rollback");

    const definition = await database.query<{ definition: string }>(`
      select lower(pg_get_functiondef(
        'private.prevent_deleting_account_storage_owner_write()'::regprocedure
      )) definition;
    `);
    expect(definition.rows[0]?.definition).not.toContain(
      "to_jsonb(new) - 'path_tokens'",
    );
  });

  it("fails rollback and re-forward closed when RPC execute ACLs drift", async () => {
    const rollbackDatabase = await deployedDatabase();
    await rollbackDatabase.exec(`
      create role unexpected_executor nologin;
      grant execute on function
        private.commit_imported_pdf_annotation_edits_internal(
          uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
        ) to unexpected_executor;
    `);
    await expect(rollbackDatabase.exec(rollbackSql)).rejects.toThrow(
      "KAL-355 requires the deployed KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 contract",
    );
    await rollbackDatabase.exec("rollback");
    expect(await deploymentState(rollbackDatabase)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
    });
    const unexpectedPrivilege = await rollbackDatabase.query<{
      allowed: boolean;
    }>(`
      select has_function_privilege(
        'unexpected_executor',
        'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)',
        'execute'
      ) allowed
    `);
    expect(unexpectedPrivilege.rows).toEqual([{ allowed: true }]);

    const restoreDatabase = await deployedDatabase();
    await restoreDatabase.exec(rollbackSql);
    await restoreDatabase.exec(contractSql);
    await restoreDatabase.exec(restoreAuthorizationSql);
    await restoreDatabase.exec(restoreAccountDeletionSql);
    await restoreDatabase.exec(performanceSql);
    await restoreDatabase.exec(walkthroughPolicyCleanupSql);
    await restoreDatabase.exec(`
      grant execute on function public.mutate_saved_annotations(
        uuid, uuid, jsonb
      ) to authenticated with grant option;
    `);
    await expect(restoreDatabase.exec(restoreSql)).rejects.toThrow(
      "KAL-355 re-forward requires retained KAL-351/KAL-352/KAL-358/KAL-353/KAL-359 state",
    );
    await restoreDatabase.exec("rollback");
    expect(await deploymentState(restoreDatabase)).toMatchObject({
      enforceReservations: true,
      contractEnforced: true,
      authenticatedCanMutate: true,
    });
  });

  it("keeps legacy soft deletes available during capability rollback", async () => {
    const database = await deployedDatabase();
    await database.exec(`
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values (
        '${PERSONAL_WALKTHROUGH}', '${ACTOR}', null,
        'legacy-soft-delete', 'Legacy soft delete'
      );
      insert into public.audio_recordings(
        id, owner_id, organization_id, walkthrough_id, client_id, started_at
      ) values (
        '${PERSONAL_RECORDING}', '${ACTOR}', null, '${PERSONAL_WALKTHROUGH}',
        'legacy-soft-delete', now()
      );
      insert into public.organizations(id, created_by)
      values ('${ORGANIZATION}', '${REMOVED_CREATOR}');
      insert into public.organization_members(
        organization_id, user_id, role, status
      ) values
        ('${ORGANIZATION}', '${REMOVED_CREATOR}', 'member', 'removed'),
        ('${ORGANIZATION}', '${ACTOR}', 'member', 'active');
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values (
        '${ORG_WALKTHROUGH}', '${REMOVED_CREATOR}', '${ORGANIZATION}',
        'removed-creator-test', 'Removed creator test'
      );
      insert into public.walkthroughs(
        id, owner_id, organization_id, client_id, name
      ) values (
        '${PENDING_WALKTHROUGH}', '${ACTOR}', null,
        'pending-soft-delete', 'Pending soft delete'
      );
      insert into public.floors(
        id, owner_id, walkthrough_id, client_id, name
      ) values (
        '${PENDING_FLOOR}', '${ACTOR}', '${PENDING_WALKTHROUGH}',
        'pending-soft-delete', 'Pending floor'
      );
      insert into public.floor_assets(
        id, owner_id, walkthrough_id, floor_id, client_id, kind
      ) values (
        '${PENDING_ASSET}', '${ACTOR}', '${PENDING_WALKTHROUGH}',
        '${PENDING_FLOOR}', 'pending-soft-delete', 'source'
      );
      insert into private.walkthrough_upload_scaffolds(
        walkthrough_id, floor_id, asset_id, actor_id, storage_path
      ) values (
        '${PENDING_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
        '${ACTOR}', '${ACTOR}/walkthroughs/${PENDING_WALKTHROUGH}/source.pdf'
      );
    `);
    await database.exec(rollbackSql);

    await becomeAuthenticated(database, REMOVED_CREATOR);
    await expect(
      database.exec(`
        update public.walkthroughs
        set deleted_at = now()
        where id in ('${PERSONAL_WALKTHROUGH}', '${ORG_WALKTHROUGH}');
      `),
    ).resolves.toBeDefined();
    await becomePostgres(database);
    const deniedRows = await database.query<{ deleted: boolean }>(`
      select deleted_at is not null deleted
      from public.walkthroughs
      where id in ('${PERSONAL_WALKTHROUGH}', '${ORG_WALKTHROUGH}')
      order by id
    `);
    expect(deniedRows.rows).toEqual([{ deleted: false }, { deleted: false }]);

    await becomeAuthenticated(database, ACTOR);
    const writeAccess = await database.query<{ allowed: boolean }>(`
      select private.current_user_can_write_walkthrough(
        '${PERSONAL_WALKTHROUGH}'
      ) allowed
    `);
    expect(writeAccess.rows[0]?.allowed).toBe(true);
    await expect(
      database.exec(`
        update public.walkthroughs
        set owner_id = '${REMOVED_CREATOR}'
        where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).rejects.toThrow("walkthrough identity is immutable");
    await expect(
      database.exec(`
        update public.walkthroughs
        set deleted_at = now()
        where id = '${PENDING_WALKTHROUGH}';
      `),
    ).rejects.toThrow("pending upload scaffold is server-managed");
    await expect(
      database.exec(`
        update public.walkthroughs
        set deleted_at = now()
        where id = '${ORG_WALKTHROUGH}';
      `),
    ).resolves.toBeDefined();
    await expect(
      database.exec(`
        update public.audio_recordings
        set deleted_at = now()
        where id = '${PERSONAL_RECORDING}';
      `),
    ).resolves.toBeDefined();
    await expect(
      database.exec(`
        update public.walkthroughs
        set deleted_at = now()
        where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).resolves.toBeDefined();
    await expect(
      database.exec(`
        update public.walkthroughs
        set deleted_at = null
        where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).resolves.toBeDefined();
    await becomePostgres(database);
    const deletedState = await database.query<{ deleted: boolean }>(`
      select deleted_at is not null deleted
      from public.walkthroughs
      where id = '${PERSONAL_WALKTHROUGH}'
    `);
    expect(deletedState.rows).toEqual([{ deleted: true }]);
  });
});

async function deployedDatabase({
  applyPolicyCleanup = true,
  applyRpcInvoker = applyPolicyCleanup,
}: {
  applyPolicyCleanup?: boolean;
  applyRpcInvoker?: boolean;
} = {}) {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  await database.exec(authorizationBaselineSql);
  await database.exec(`
    alter table storage.objects add column path_tokens text[] generated always
      as (string_to_array(name, '/')) stored;

    alter table public.notes
      add column floor_id uuid,
      add column node_id uuid,
      add column client_id text not null default 'legacy-client',
      add column version integer not null default 1,
      add column input_kind text not null default 'typed',
      add column text text,
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now(),
      add column created_during_recording_id uuid;

    alter table public.annotations
      add column floor_id uuid,
      add column page_index integer not null default 0,
      add column kind text not null default 'pen',
      add column stroke jsonb not null default '{"points":[]}'::jsonb,
      add column client_id uuid not null default gen_random_uuid(),
      add column version integer not null default 1,
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now();
  `);
  await database.exec(expandSql);
  await database.exec(`
    update private.audio_upload_rollout_config
    set ledger_backfilled_at = now() - interval '29 hours'
    where singleton;
    delete from private.audio_upload_rollout_metrics;
  `);
  await database.exec(contractSql);
  await database.exec(authorizationSql);
  await database.exec(performanceSql);
  await database.exec(annotationMutationSql);
  await database.exec(annotationCreateRestoreSql);
  await installAccountDeletionBoundaryFixture(database);
  if (applyPolicyCleanup) {
    await database.exec(walkthroughPolicyCleanupSql);
  }
  if (applyRpcInvoker) {
    await database.exec(rpcInvokerSql);
    await installImportedPdfRpcBoundaryFixture(database);
  }
  return database;
}

async function installAccountDeletionBoundaryFixture(database: PGlite) {
  await database.exec(`
    create role supabase_auth_admin nologin;
    create table auth.users(id uuid primary key);
    insert into auth.users(id) values
      ('${ACTOR}'),
      ('${REMOVED_CREATOR}');

    create table private.account_deletion_requests(
      user_id uuid primary key,
      requested_at timestamptz not null default now(),
      cascade_transaction_id bigint,
      cascade_started_at timestamptz,
      completed_at timestamptz
    );
    create table private.account_deletion_organization_candidates(
      user_id uuid not null,
      organization_id uuid not null,
      primary key (user_id, organization_id)
    );
    create table private.account_deletion_organization_transfers(
      user_id uuid not null,
      organization_id uuid not null,
      successor_id uuid not null,
      prepared_at timestamptz not null default now(),
      primary key (user_id, organization_id)
    );

    create or replace function private.current_user_account_is_active()
    returns boolean language sql stable security definer
    set search_path = pg_catalog, auth, private, pg_temp
    as $$
      select exists (
        select 1 from auth.users where id = (select auth.uid())
      ) and not exists (
        select 1 from private.account_deletion_requests
        where user_id = (select auth.uid())
      );
    $$;

    create policy account_deletion_active_insert on storage.objects
      as restrictive for insert to authenticated
      with check (private.current_user_account_is_active());
    create policy account_deletion_active_update on storage.objects
      as restrictive for update to authenticated
      using (true)
      with check (private.current_user_account_is_active());

    create or replace function private.is_supabase_auth_user_delete_cascade(
      p_owner_id uuid,
      p_walkthrough_id uuid default null
    ) returns boolean language sql volatile security invoker
    set search_path = pg_catalog, pg_temp
    as $$ select false $$;

    create or replace function private.account_deletion_has_untransferred_shared_ownership(
      p_user_id uuid
    ) returns boolean language sql volatile security definer
    set search_path = pg_catalog, pg_temp
    as $$ select false $$;

    create or replace function private.prevent_deleting_account_reservation_write()
    returns trigger language plpgsql security definer
    set search_path = pg_catalog, pg_temp
    as $$
    begin
      return new;
    end;
    $$;
    create trigger prevent_deleting_account_reservation_write
      before insert or update on public.audio_upload_reservations
      for each row
      execute function private.prevent_deleting_account_reservation_write();

    create or replace function private.prevent_deleting_account_storage_owner_write()
    returns trigger language plpgsql security definer
    set search_path = pg_catalog, pg_temp
    as $$
    begin
      return new;
    end;
    $$;
    create trigger prevent_deleting_account_storage_owner_write
      before insert or update on storage.objects
      for each row
      execute function private.prevent_deleting_account_storage_owner_write();

    create or replace function private.prepare_supabase_auth_user_delete_cascade()
    returns trigger language plpgsql security definer
    set search_path = pg_catalog, private, pg_temp
    as $$
    begin
      return old;
    end;
    $$;
    create trigger prepare_walkthru_auth_user_delete_cascade
      before delete on auth.users
      for each row execute function private.prepare_supabase_auth_user_delete_cascade();

    create or replace function public.prepare_account_deletion(p_user_id uuid)
    returns table(bucket_id text, object_name text)
    language sql security invoker set search_path = pg_catalog, pg_temp
    as $$ select null::text, null::text where false $$;
    create or replace function public.list_account_deletion_owned_storage(
      p_user_id uuid
    ) returns table(bucket_id text, object_name text)
    language sql security invoker set search_path = pg_catalog, pg_temp
    as $$ select null::text, null::text where false $$;
  `);
}

async function installImportedPdfRpcBoundaryFixture(database: PGlite) {
  await database.exec(`
    create function private.commit_imported_pdf_annotation_edits_internal(
      p_actor_id uuid,
      p_walkthrough_id uuid,
      p_floor_id uuid,
      p_asset_id uuid,
      p_source_asset_id uuid,
      p_page_index integer,
      p_mutation_id uuid,
      p_edits jsonb
    ) returns table (
      status text,
      walkthrough_id uuid,
      floor_id uuid,
      asset_id uuid,
      source_asset_id uuid,
      page_index integer,
      source_id text,
      present boolean,
      left_pct double precision,
      top_pct double precision,
      width_pct double precision,
      height_pct double precision,
      rotation_deg double precision,
      hidden boolean,
      revision integer,
      updated_at timestamptz
    ) language sql security definer set search_path = ''
    as 'select null::text, null::uuid, null::uuid, null::uuid, null::uuid,
      null::integer, null::text, null::boolean, null::double precision,
      null::double precision, null::double precision, null::double precision,
      null::double precision, null::boolean, null::integer, null::timestamptz
      where false';
    revoke all on function
      private.commit_imported_pdf_annotation_edits_internal(
        uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
      ) from public, anon, authenticated, service_role;
    grant execute on function
      private.commit_imported_pdf_annotation_edits_internal(
        uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
      ) to authenticated;

    create function public.commit_imported_pdf_annotation_edits(
      p_actor_id uuid,
      p_walkthrough_id uuid,
      p_floor_id uuid,
      p_asset_id uuid,
      p_source_asset_id uuid,
      p_page_index integer,
      p_mutation_id uuid,
      p_edits jsonb
    ) returns table (
      status text,
      walkthrough_id uuid,
      floor_id uuid,
      asset_id uuid,
      source_asset_id uuid,
      page_index integer,
      source_id text,
      present boolean,
      left_pct double precision,
      top_pct double precision,
      width_pct double precision,
      height_pct double precision,
      rotation_deg double precision,
      hidden boolean,
      revision integer,
      updated_at timestamptz
    ) language sql security invoker set search_path = ''
    as 'select * from private.commit_imported_pdf_annotation_edits_internal(
      $1, $2, $3, $4, $5, $6, $7, $8
    )';
    revoke all on function public.commit_imported_pdf_annotation_edits(
      uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
    ) from public, anon, authenticated, service_role;
    grant execute on function public.commit_imported_pdf_annotation_edits(
      uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
    ) to authenticated;
  `);
}

async function rpcExecutionBoundary(database: PGlite) {
  const result = await database.query<{
    authenticatedPublic: boolean;
    authenticatedInternal: boolean;
    publicSecurityDefiner: boolean;
    internalSecurityDefiner: boolean;
  }>(`
    select
      has_function_privilege(
        'authenticated', public_function.oid, 'execute'
      ) "authenticatedPublic",
      has_function_privilege(
        'authenticated', internal_function.oid, 'execute'
      ) "authenticatedInternal",
      public_function.prosecdef "publicSecurityDefiner",
      internal_function.prosecdef "internalSecurityDefiner"
    from pg_proc public_function
    cross join pg_proc internal_function
    where public_function.oid =
      'public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure
      and internal_function.oid =
        'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'::regprocedure;
  `);
  const row = result.rows[0];
  if (!row) throw new Error("missing KAL-358 RPC boundary");
  return row;
}

async function importedPdfRpcExecutionBoundary(database: PGlite) {
  const result = await database.query<{
    authenticatedPublic: boolean;
    authenticatedInternal: boolean;
    publicSecurityDefiner: boolean;
    internalSecurityDefiner: boolean;
  }>(`
    select
      has_function_privilege(
        'authenticated', public_function.oid, 'execute'
      ) "authenticatedPublic",
      has_function_privilege(
        'authenticated', internal_function.oid, 'execute'
      ) "authenticatedInternal",
      public_function.prosecdef "publicSecurityDefiner",
      internal_function.prosecdef "internalSecurityDefiner"
    from pg_proc public_function
    cross join pg_proc internal_function
    where public_function.oid =
      'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
      and internal_function.oid =
        'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure;
  `);
  const row = result.rows[0];
  if (!row) throw new Error("missing KAL-359 RPC boundary");
  return row;
}

async function walkthroughWritePolicyNames(database: PGlite) {
  const result = await database.query<{ policyName: string }>(`
    select policyname "policyName"
    from pg_policies
    where schemaname = 'public'
      and tablename = 'walkthroughs'
      and policyname in (
        'walkthroughs_canonical_insert',
        'walkthroughs_canonical_update',
        'walkthroughs_owner_or_org_insert',
        'walkthroughs_owner_or_org_update'
      )
    order by policyname;
  `);
  return result.rows.map((row) => row.policyName);
}

async function deploymentState(database: PGlite) {
  const result = await database.query<{
    enforceReservations: boolean;
    contractEnforced: boolean;
    authenticatedCanMutate: boolean;
    receiptCount: number;
    walkthroughCanonicalRead: boolean;
    walkthroughCanonicalInsert: boolean;
    walkthroughCanonicalUpdate: boolean;
    walkthroughLegacyAll: boolean;
    walkthroughLegacyInsert: boolean;
    walkthroughLegacyUpdate: boolean;
    walkthroughRollbackUpdate: boolean;
    annotationCanonicalRead: boolean;
    scaffoldTableRetained: boolean;
  }>(`
    select
      config.enforce_reservations "enforceReservations",
      config.contract_enforced_at is not null "contractEnforced",
      has_function_privilege(
        'authenticated',
        'public.mutate_saved_annotations(uuid,uuid,jsonb)',
        'execute'
      ) "authenticatedCanMutate",
      (select count(*)::integer
       from private.annotation_mutation_receipts) "receiptCount",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_canonical_read'
      ) "walkthroughCanonicalRead",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_canonical_insert'
      ) "walkthroughCanonicalInsert",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_canonical_update'
      ) "walkthroughCanonicalUpdate",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_owner_or_org_all'
      ) "walkthroughLegacyAll",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_owner_or_org_insert'
      ) "walkthroughLegacyInsert",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_owner_or_org_update'
      ) "walkthroughLegacyUpdate",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'walkthroughs'
          and policyname = 'walkthroughs_capability_rollback_update'
      ) "walkthroughRollbackUpdate",
      exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'annotations'
          and policyname = 'annotations_canonical_read'
      ) "annotationCanonicalRead",
      to_regclass('private.walkthrough_upload_scaffolds') is not null
        "scaffoldTableRetained"
    from private.audio_upload_rollout_config config
    where config.singleton;
  `);
  const row = result.rows[0];
  if (!row) throw new Error("missing deployment state");
  return row;
}

async function canWrite(
  database: PGlite,
  actorId: string,
  walkthroughId: string,
) {
  const result = await database.query<{ allowed: boolean }>(
    `select private.user_can_write_walkthrough($1::uuid, $2::uuid) allowed`,
    [actorId, walkthroughId],
  );
  return result.rows[0]?.allowed ?? false;
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);
    set session authorization authenticated;
  `);
}

async function becomePostgres(database: PGlite) {
  await database.exec(`
    reset session authorization;
    set session authorization postgres;
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', '', false);
  `);
}

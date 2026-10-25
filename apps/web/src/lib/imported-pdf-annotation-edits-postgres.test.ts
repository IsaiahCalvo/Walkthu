import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const baselineSql = readFileSync(
  join(
    repoRoot,
    "apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql",
  ),
  "utf8",
);
const migrationPath = join(
  repoRoot,
  "supabase/migrations/20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql",
);
const migrationSql = readFileSync(migrationPath, "utf8");
const rpcInvokerMigrationPath = join(
  repoRoot,
  "supabase/migrations/20260714233000_kal_359_imported_pdf_annotation_rpc_invoker.sql",
);
const rpcInvokerMigrationSql = existsSync(rpcInvokerMigrationPath)
  ? readFileSync(rpcInvokerMigrationPath, "utf8")
  : "";
const aspectBoundsMigrationPath = join(
  repoRoot,
  "supabase/migrations/20260715225557_kal_363_aspect_truthful_imported_pdf_bounds.sql",
);
const aspectBoundsMigrationSql = readFileSync(
  aspectBoundsMigrationPath,
  "utf8",
);
const falseRotatedBoundsDeclarations = `  v_center_x double precision;
  v_center_y double precision;
  v_extent_x double precision;
  v_extent_y double precision;
`;
const falseRotatedBoundsValidation = `    v_center_x := v_left + v_width / 2;
    v_center_y := v_top + v_height / 2;
    v_extent_x := (
      abs(cos(v_rotation * pi() / 180)) * v_width
      + abs(sin(v_rotation * pi() / 180)) * v_height
    ) / 2;
    v_extent_y := (
      abs(sin(v_rotation * pi() / 180)) * v_width
      + abs(cos(v_rotation * pi() / 180)) * v_height
    ) / 2;
    if v_center_x - v_extent_x < -0.000001
       or v_center_x + v_extent_x > 1.000001
       or v_center_y - v_extent_y < -0.000001
       or v_center_y + v_extent_y > 1.000001 then
      raise exception 'rotated edit exceeds page bounds'
        using errcode = '22023';
    end if;
`;

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "33333333-3333-4333-8333-333333333333";
const ORG = "44444444-4444-4444-8444-444444444444";
const WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const FLOOR = "66666666-6666-4666-8666-666666666666";
const ASSET = "77777777-7777-4777-8777-777777777777";
const SOURCE = "88888888-8888-4888-8888-888888888888";
const ALT_SOURCE = "99999999-9999-4999-8999-999999999999";
const OTHER_WALKTHROUGH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_FLOOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_ASSET = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OTHER_SOURCE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const MUTATION_ONE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const MUTATION_TWO = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const databases: PGlite[] = [];

vi.setConfig({ testTimeout: 15_000 });

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-359 imported PDF annotation RPC boundary", () => {
  it("is a bounded additive transaction with an invoker-only public entrypoint", () => {
    const executable = rpcInvokerMigrationSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));

    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(rpcInvokerMigrationSql).toContain("set local lock_timeout = '5s'");
    expect(rpcInvokerMigrationSql).toContain(
      "set local statement_timeout = '2min'",
    );
    expect(rpcInvokerMigrationSql).toContain("set local search_path = pg_catalog");
    expect(rpcInvokerMigrationSql).toContain("pg_advisory_xact_lock");
    expect(rpcInvokerMigrationSql).toMatch(
      /alter function public\.commit_imported_pdf_annotation_edits[\s\S]+?set schema private/i,
    );
    expect(rpcInvokerMigrationSql).toMatch(
      /rename to commit_imported_pdf_annotation_edits_internal/i,
    );
    expect(rpcInvokerMigrationSql).toMatch(
      /create function public\.commit_imported_pdf_annotation_edits[\s\S]+?security invoker/i,
    );
    expect(rpcInvokerMigrationSql).toMatch(/notify pgrst, 'reload schema'/i);
  });

  it("keeps the exact public signature and body behavior behind a private definer", async () => {
    const before = await deployedDatabase({ applyKal359: false });
    const beforeBody = await functionBody(
      before,
      "public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)",
    );

    const after = await deployedDatabase({ applyKal363: false });
    const afterBody = await functionBody(
      after,
      "private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)",
    );
    expect(afterBody.source).toBe(beforeBody.source);
    expect(afterBody.securityDefiner).toBe(true);

    const boundary = await after.query<{
      publicSecurityDefiner: boolean;
      publicReturnsSet: boolean;
      publicReturnType: string;
      internalSecurityDefiner: boolean;
    }>(`
      select
        public_function.prosecdef "publicSecurityDefiner",
        public_function.proretset "publicReturnsSet",
        public_function.prorettype::regtype::text "publicReturnType",
        internal_function.prosecdef "internalSecurityDefiner"
      from pg_proc public_function
      cross join pg_proc internal_function
      where public_function.oid =
        'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
        and internal_function.oid =
        'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
    `);
    expect(boundary.rows).toEqual([
      {
        publicSecurityDefiner: false,
        publicReturnsSet: true,
        publicReturnType: "record",
        internalSecurityDefiner: true,
      },
    ]);

    await becomeAuthenticated(after, MEMBER);
    await expect(
      commit(after, {
        mutationId: MUTATION_ONE,
        edits: [proposal("boundary-proof", 0)],
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        status: "committed",
        source_id: "boundary-proof",
        revision: 1,
      }),
    ]);
  });

  it("grants only authenticated execution and leaves no exposed authenticated definer", async () => {
    const database = await deployedDatabase();
    const privileges = await database.query<{
      authenticatedPublic: boolean;
      authenticatedInternal: boolean;
      anonPublic: boolean;
      anonInternal: boolean;
      servicePublic: boolean;
      serviceInternal: boolean;
      publicDefinerAdvisorCount: number;
      publicNonOwnerGrantees: string[];
      internalNonOwnerGrantees: string[];
    }>(`
      select
        has_function_privilege('authenticated', public_function.oid, 'execute')
          "authenticatedPublic",
        has_function_privilege('authenticated', internal_function.oid, 'execute')
          "authenticatedInternal",
        has_function_privilege('anon', public_function.oid, 'execute')
          "anonPublic",
        has_function_privilege('anon', internal_function.oid, 'execute')
          "anonInternal",
        has_function_privilege('service_role', public_function.oid, 'execute')
          "servicePublic",
        has_function_privilege('service_role', internal_function.oid, 'execute')
          "serviceInternal",
        (
          select count(*)::integer
          from pg_proc candidate
          join pg_namespace namespace_record
            on namespace_record.oid = candidate.pronamespace
          where namespace_record.nspname = 'public'
            and candidate.proname = 'commit_imported_pdf_annotation_edits'
            and candidate.prosecdef
            and has_function_privilege('authenticated', candidate.oid, 'execute')
        ) "publicDefinerAdvisorCount",
        (
          select array_agg(coalesce(grantee.rolname, 'PUBLIC') order by grantee.rolname)
          from aclexplode(public_function.proacl) privilege
          left join pg_roles grantee on grantee.oid = privilege.grantee
          where privilege.privilege_type = 'EXECUTE'
            and privilege.grantee <> public_function.proowner
        ) "publicNonOwnerGrantees",
        (
          select array_agg(coalesce(grantee.rolname, 'PUBLIC') order by grantee.rolname)
          from aclexplode(internal_function.proacl) privilege
          left join pg_roles grantee on grantee.oid = privilege.grantee
          where privilege.privilege_type = 'EXECUTE'
            and privilege.grantee <> internal_function.proowner
        ) "internalNonOwnerGrantees"
      from pg_proc public_function
      cross join pg_proc internal_function
      where public_function.oid =
        'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
        and internal_function.oid =
        'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
    `);
    expect(privileges.rows).toEqual([
      {
        authenticatedPublic: true,
        authenticatedInternal: true,
        anonPublic: false,
        anonInternal: false,
        servicePublic: false,
        serviceInternal: false,
        publicDefinerAdvisorCount: 0,
        publicNonOwnerGrantees: ["authenticated"],
        internalNonOwnerGrantees: ["authenticated"],
      },
    ]);

    await becomeAnon(database);
    await expect(
      commit(database, {
        actorId: MEMBER,
        mutationId: MUTATION_ONE,
        edits: [proposal("anon-denied", 0)],
      }),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      database.query(`select * from private.commit_imported_pdf_annotation_edits_internal(
        '${MEMBER}'::uuid, '${WALKTHROUGH}'::uuid, '${FLOOR}'::uuid,
        '${ASSET}'::uuid, '${SOURCE}'::uuid, 0,
        '${MUTATION_ONE}'::uuid, '[]'::jsonb
      )`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("fails closed before mutation when KAL-353 or KAL-358 catalog state drifts", async () => {
    const kal353Drift = await deployedDatabase({ applyKal359: false });
    await kal353Drift.exec(`
      alter function public.commit_imported_pdf_annotation_edits(
        uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
      ) security invoker;
    `);
    await expect(kal353Drift.exec(rpcInvokerMigrationSql)).rejects.toThrow(
      "KAL-359 requires the reviewed KAL-353 RPC",
    );
    await kal353Drift.exec("rollback");
    expect(
      await kal353Drift.query(
        "select to_regprocedure('private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)')",
      ),
    ).toMatchObject({ rows: [{ to_regprocedure: null }] });

    const kal358Drift = await deployedDatabase({ applyKal359: false });
    await kal358Drift.exec(`
      revoke execute on function private.mutate_saved_annotations_internal(
        uuid, uuid, jsonb
      ) from authenticated;
    `);
    await expect(kal358Drift.exec(rpcInvokerMigrationSql)).rejects.toThrow(
      "KAL-359 requires the reviewed KAL-358 RPC boundary",
    );
    await kal358Drift.exec("rollback");
    expect(
      await kal358Drift.query(
        "select to_regprocedure('private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)')",
      ),
    ).toMatchObject({ rows: [{ to_regprocedure: null }] });

    const kal353AclDrift = await deployedDatabase({ applyKal359: false });
    await kal353AclDrift.exec(`
      create role unexpected_executor nologin;
      grant execute on function public.commit_imported_pdf_annotation_edits(
        uuid, uuid, uuid, uuid, uuid, integer, uuid, jsonb
      ) to unexpected_executor;
    `);
    await expect(kal353AclDrift.exec(rpcInvokerMigrationSql)).rejects.toThrow(
      "KAL-359 requires the reviewed KAL-353 RPC",
    );
    await kal353AclDrift.exec("rollback");

    const kal358AclDrift = await deployedDatabase({ applyKal359: false });
    await kal358AclDrift.exec(`
      create role unexpected_executor nologin;
      grant execute on function private.mutate_saved_annotations_internal(
        uuid, uuid, jsonb
      ) to unexpected_executor;
    `);
    await expect(kal358AclDrift.exec(rpcInvokerMigrationSql)).rejects.toThrow(
      "KAL-359 requires the reviewed KAL-358 RPC boundary",
    );
    await kal358AclDrift.exec("rollback");
  });
});

describe("KAL-363 aspect-truthful imported PDF annotation bounds", () => {
  it("is a bounded focused migration that removes the square-coordinate checks", () => {
    const executable = aspectBoundsMigrationSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));

    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(aspectBoundsMigrationSql).toContain("set local lock_timeout = '5s'");
    expect(aspectBoundsMigrationSql).toContain(
      "set local statement_timeout = '2min'",
    );
    expect(aspectBoundsMigrationSql).toMatch(
      /drop constraint imported_pdf_annotation_edits_rotated_bounds/i,
    );
    expect(aspectBoundsMigrationSql).toMatch(
      /private\.commit_imported_pdf_annotation_edits_internal/i,
    );
  });

  it("changes only the false table constraint and internal validation", async () => {
    const before = await deployedDatabase({ applyKal363: false });
    const after = await deployedDatabase();
    const identity =
      "private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)";
    const beforeBody = await functionBody(before, identity);
    const afterBody = await functionBody(after, identity);
    expect(afterBody).toEqual({
      source: beforeBody.source
        .replace(falseRotatedBoundsDeclarations, "")
        .replace(falseRotatedBoundsValidation, ""),
      securityDefiner: true,
    });

    const beforeConstraints = await checkConstraintNames(before);
    const afterConstraints = await checkConstraintNames(after);
    expect(afterConstraints).toEqual(
      beforeConstraints.filter(
        (name) => name !== "imported_pdf_annotation_edits_rotated_bounds",
      ),
    );
  });

  it("persists landscape and portrait per-axis geometry unchanged", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);

    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [
          proposal("landscape-ink", 0, {
            leftPct: 10 / 200,
            topPct: 30 / 100,
            widthPct: 20 / 200,
            heightPct: 40 / 100,
            rotationDeg: 90,
          }),
          proposal("portrait-ink", 0, {
            leftPct: 30 / 100,
            topPct: 10 / 200,
            widthPct: 40 / 100,
            heightPct: 20 / 200,
            rotationDeg: 90,
          }),
        ],
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        status: "committed",
        source_id: "landscape-ink",
        left_pct: 10 / 200,
        top_pct: 30 / 100,
        width_pct: 20 / 200,
        height_pct: 40 / 100,
        rotation_deg: 90,
        revision: 1,
      }),
      expect.objectContaining({
        status: "committed",
        source_id: "portrait-ink",
        left_pct: 30 / 100,
        top_pct: 10 / 200,
        width_pct: 40 / 100,
        height_pct: 20 / 200,
        rotation_deg: 90,
        revision: 1,
      }),
    ]);
  });

  it("keeps finite axis bounds and the invoker-only RPC access boundary", async () => {
    const database = await deployedDatabase();
    const catalog = await database.query<{
      constraints: string[];
      publicSecurityDefiner: boolean;
      internalSecurityDefiner: boolean;
      authenticatedPublic: boolean;
      authenticatedInternal: boolean;
      anonPublic: boolean;
      anonInternal: boolean;
    }>(`
      select
        (
          select array_agg(constraint_record.conname order by constraint_record.conname)
          from pg_constraint constraint_record
          where constraint_record.conrelid =
            'public.imported_pdf_annotation_edits'::regclass
            and constraint_record.contype = 'c'
        ) constraints,
        public_function.prosecdef "publicSecurityDefiner",
        internal_function.prosecdef "internalSecurityDefiner",
        has_function_privilege('authenticated', public_function.oid, 'execute')
          "authenticatedPublic",
        has_function_privilege('authenticated', internal_function.oid, 'execute')
          "authenticatedInternal",
        has_function_privilege('anon', public_function.oid, 'execute')
          "anonPublic",
        has_function_privilege('anon', internal_function.oid, 'execute')
          "anonInternal"
      from pg_proc public_function
      cross join pg_proc internal_function
      where public_function.oid =
        'public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
        and internal_function.oid =
        'private.commit_imported_pdf_annotation_edits_internal(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb)'::regprocedure
    `);
    expect(catalog.rows).toEqual([
      {
        constraints: expect.arrayContaining([
          "imported_pdf_annotation_edits_axis_bounds",
          "imported_pdf_annotation_edits_finite_geometry",
        ]),
        publicSecurityDefiner: false,
        internalSecurityDefiner: true,
        authenticatedPublic: true,
        authenticatedInternal: true,
        anonPublic: false,
        anonInternal: false,
      },
    ]);
    expect(catalog.rows[0]?.constraints).not.toContain(
      "imported_pdf_annotation_edits_rotated_bounds",
    );

    await becomeAuthenticated(database, MEMBER);
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [proposal("axis-overflow", 0, { leftPct: 0.9, widthPct: 0.2 })],
      }),
    ).rejects.toMatchObject({ code: "22023" });
  });
});

describe("KAL-353 imported PDF annotation edit migration", () => {
  it("deploys as one additive transaction with minimum explicit grants", async () => {
    const executable = migrationSql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(migrationSql).toMatch(/set search_path\s*=\s*''/i);
    expect(migrationSql).toMatch(
      /grant select on table public\.imported_pdf_annotation_edits to authenticated/i,
    );
    expect(migrationSql).not.toMatch(
      /grant (?:insert|update|delete)[^;]+imported_pdf_annotation_edits[^;]+authenticated/i,
    );
    expect(migrationSql).toMatch(
      /grant execute on function public\.commit_imported_pdf_annotation_edits[\s\S]+?to authenticated/i,
    );
    expect(migrationSql).toMatch(
      /grant execute on function public\.get_public_share_walkthrough\(text\)[\s\S]+?to service_role/i,
    );

    const database = await deployedDatabase();
    const grants = await database.query<{
      grantee: string;
      privilege_type: string;
    }>(`
      select grantee, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and table_name = 'imported_pdf_annotation_edits'
        and grantee <> 'postgres'
      order by grantee, privilege_type
    `);
    expect(grants.rows).toEqual([
      { grantee: "authenticated", privilege_type: "SELECT" },
    ]);

    const receiptIndexes = await database.query<{
      indexname: string;
      indexdef: string;
    }>(`
      select indexname, indexdef
      from pg_indexes
      where schemaname = 'private'
        and tablename = 'imported_pdf_annotation_edit_receipts'
        and indexname <> 'imported_pdf_annotation_edit_receipts_pkey'
      order by indexname
    `);
    expect(receiptIndexes.rows.map(({ indexname }) => indexname)).toEqual([
      "imported_pdf_annotation_edit_receipts_asset_idx",
      "imported_pdf_annotation_edit_receipts_floor_idx",
      "imported_pdf_annotation_edit_receipts_retention_idx",
      "imported_pdf_annotation_edit_receipts_source_asset_idx",
      "imported_pdf_annotation_edit_receipts_walkthrough_idx",
    ]);
    const receiptIndexDefinitions = Object.fromEntries(
      receiptIndexes.rows.map(({ indexname, indexdef }) => [indexname, indexdef]),
    );
    expect(
      receiptIndexDefinitions.imported_pdf_annotation_edit_receipts_walkthrough_idx,
    ).toMatch(/\(walkthrough_id\)$/);
    expect(
      receiptIndexDefinitions.imported_pdf_annotation_edit_receipts_floor_idx,
    ).toMatch(/\(floor_id\)$/);
    expect(
      receiptIndexDefinitions.imported_pdf_annotation_edit_receipts_asset_idx,
    ).toMatch(/\(asset_id\)$/);
    expect(
      receiptIndexDefinitions.imported_pdf_annotation_edit_receipts_source_asset_idx,
    ).toMatch(/\(source_asset_id\)$/);
  });

  it("commits atomically for collaborators, replays exact response loss, and returns complete conflicts", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);

    const first = await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0), proposal("ink-2", 0)],
    });
    expect(first).toEqual([
      expect.objectContaining({
        status: "committed",
        source_id: "ink-1",
        source_asset_id: SOURCE,
        revision: 1,
      }),
      expect.objectContaining({
        status: "committed",
        source_id: "ink-2",
        revision: 1,
      }),
    ]);

    const replay = await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0), proposal("ink-2", 0)],
    });
    expect(replay.every((row) => row.status === "idempotent")).toBe(true);
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [proposal("ink-1", 0, { leftPct: 0.2 })],
      }),
    ).rejects.toMatchObject({ code: "22023" });

    const conflict = await commit(database, {
      mutationId: MUTATION_TWO,
      edits: [
        proposal("ink-1", 1, { leftPct: 0.2 }),
        proposal("ink-2", 0, { leftPct: 0.3 }),
        proposal("ink-absent", 0),
      ],
    });
    expect(conflict).toEqual([
      expect.objectContaining({
        status: "conflict",
        source_id: "ink-1",
        present: true,
        revision: 1,
      }),
      expect.objectContaining({
        status: "conflict",
        source_id: "ink-2",
        present: true,
        revision: 1,
      }),
      expect.objectContaining({
        status: "conflict",
        source_id: "ink-absent",
        present: false,
        revision: 0,
        left_pct: null,
        updated_at: null,
      }),
    ]);
    const stored = await database.query<{
      source_annotation_id: string;
      left_pct: number;
      revision: number;
    }>(`
      select source_annotation_id, left_pct, revision
      from public.imported_pdf_annotation_edits
      order by source_annotation_id
    `);
    expect(stored.rows).toEqual([
      { source_annotation_id: "ink-1", left_pct: 0.05, revision: 1 },
      { source_annotation_id: "ink-2", left_pct: 0.05, revision: 1 },
    ]);

    await commit(database, {
      mutationId: mutationId(11),
      edits: [proposal("ink-1", 1, { leftPct: 0.2, hidden: true })],
    });
    const staleReplay = await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0), proposal("ink-2", 0)],
    });
    expect(staleReplay).toEqual([
      expect.objectContaining({
        status: "conflict",
        source_id: "ink-1",
        present: true,
        revision: 2,
        hidden: true,
      }),
      expect.objectContaining({
        status: "conflict",
        source_id: "ink-2",
        present: true,
        revision: 1,
      }),
    ]);

    await becomePostgres(database);
    expect(
      await one<{ count: number }>(
        database,
        `select count(*)::integer count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and mutation_id = '${MUTATION_TWO}'`,
      ),
    ).toEqual({ count: 0 });

    await becomeAuthenticated(database, OUTSIDER);
    await expect(
      commit(database, {
        mutationId: mutationId(10),
        edits: [proposal("outsider", 0)],
      }),
    ).rejects.toMatchObject({ code: "42501" });

    await becomeAuthenticated(database, OWNER);
    await expect(
      commit(database, {
        actorId: OWNER,
        mutationId: mutationId(12),
        edits: [proposal("owner", 0)],
      }),
    ).resolves.toEqual([
      expect.objectContaining({ status: "committed", source_id: "owner" }),
    ]);
  });

  it("enforces authenticated edit-row RLS for owner, collaborator, and outsider", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: mutationId(13),
      edits: [proposal("rls-visible", 0)],
    });

    for (const actorId of [MEMBER, OWNER]) {
      await becomeAuthenticated(database, actorId);
      await expect(
        database.query(
          "select source_annotation_id from public.imported_pdf_annotation_edits",
        ),
      ).resolves.toMatchObject({
        rows: [{ source_annotation_id: "rls-visible" }],
      });
    }

    await becomeAuthenticated(database, OUTSIDER);
    await expect(
      database.query(
        "select source_annotation_id from public.imported_pdf_annotation_edits",
      ),
    ).resolves.toMatchObject({ rows: [] });
  });

  it("isolates identical source ids across PDF pages", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: mutationId(14),
      pageIndex: 0,
      edits: [proposal("same-page-source", 0, { leftPct: 0.05 })],
    });
    await commit(database, {
      mutationId: mutationId(15),
      pageIndex: 1,
      edits: [proposal("same-page-source", 0, { leftPct: 0.2 })],
    });
    await commit(database, {
      mutationId: mutationId(16),
      pageIndex: 1,
      edits: [proposal("same-page-source", 1, { leftPct: 0.3 })],
    });

    const rows = await database.query<{
      page_index: number;
      left_pct: number;
      revision: number;
    }>(`
      select page_index, left_pct, revision
      from public.imported_pdf_annotation_edits
      where source_annotation_id = 'same-page-source'
      order by page_index
    `);
    expect(rows.rows).toEqual([
      { page_index: 0, left_pct: 0.05, revision: 1 },
      { page_index: 1, left_pct: 0.3, revision: 2 },
    ]);
  });

  it("rejects cross-scope, malformed, non-finite, oversized, and axis-overflow inputs", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);

    await expect(
      commit(database, {
        mutationId: mutationId(20),
        assetId: OTHER_ASSET,
        sourceAssetId: OTHER_SOURCE,
        edits: [proposal("cross", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(18),
        walkthroughId: OTHER_WALKTHROUGH,
        floorId: OTHER_FLOOR,
        assetId: OTHER_ASSET,
        sourceAssetId: OTHER_SOURCE,
        edits: [proposal("cross-walkthrough", 0)],
      }),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      commit(database, {
        mutationId: mutationId(19),
        floorId: OTHER_FLOOR,
        edits: [proposal("cross-floor", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(21),
        sourceAssetId: ALT_SOURCE,
        edits: [proposal("wrong-source", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(22),
        edits: [{ ...proposal("extra", 0), extra: true }],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(17),
        edits: [proposal("duplicate", 0), proposal("duplicate", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(23),
        edits: [proposal("fraction", 0.5)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(24),
        edits: [proposal("huge", 0, { leftPct: 1e300 })],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(27),
        edits: [proposal("huge-revision", 1e300)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(28),
        edits: [
          {
            ...proposal("string-revision", 0),
            expectedRevision: "not-a-number",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(25),
        edits: [
          proposal("axis-overflow", 0, {
            leftPct: 0.9,
            widthPct: 0.2,
          }),
        ],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      commit(database, {
        mutationId: mutationId(26),
        edits: Array.from({ length: 65 }, (_, index) =>
          proposal(`ink-${index}`, 0),
        ),
      }),
    ).rejects.toMatchObject({ code: "22023" });
  });

  it("serializes concurrent same-revision contenders into one commit and one complete conflict", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);

    const [first, second] = await Promise.all([
      commit(database, {
        mutationId: mutationId(60),
        edits: [proposal("raced", 0, { leftPct: 0.05 })],
      }),
      commit(database, {
        mutationId: mutationId(61),
        edits: [proposal("raced", 0, { leftPct: 0.2 })],
      }),
    ]);
    expect([first[0]?.status, second[0]?.status].sort()).toEqual([
      "committed",
      "conflict",
    ]);

    const stored = await one<{
      left_pct: number;
      revision: number;
      last_mutation_id: string;
    }>(
      database,
      `select left_pct, revision, last_mutation_id
       from public.imported_pdf_annotation_edits
       where source_annotation_id = 'raced'`,
    );
    const conflict = first[0]?.status === "conflict" ? first[0] : second[0];
    expect(conflict).toEqual(
      expect.objectContaining({
        status: "conflict",
        present: true,
        left_pct: stored.left_pct,
        revision: stored.revision,
      }),
    );
    expect(stored.revision).toBe(1);
    expect([mutationId(60), mutationId(61)]).toContain(
      stored.last_mutation_id,
    );
  });

  it("isolates stale source generations and decrements quota on asset cascade", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: mutationId(30),
      edits: [proposal("same-source-id", 0)],
    });

    await becomePostgres(database);
    await database.exec(`
      update public.floor_assets
      set source_asset_id = '${ALT_SOURCE}', version = version + 1
      where id = '${ASSET}';
    `);
    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.query(
        "select source_annotation_id from public.imported_pdf_annotation_edits",
      ),
    ).resolves.toMatchObject({ rows: [] });
    await expect(
      commit(database, {
        mutationId: mutationId(31),
        sourceAssetId: ALT_SOURCE,
        edits: [proposal("same-source-id", 0)],
      }),
    ).resolves.toEqual([
      expect.objectContaining({
        status: "committed",
        source_asset_id: ALT_SOURCE,
      }),
    ]);

    await becomePostgres(database);
    await database.exec(
      `update public.floor_assets set kind = 'derived' where id = '${ALT_SOURCE}'`,
    );
    await becomeAuthenticated(database, MEMBER);
    await expect(
      database.query(
        "select source_annotation_id from public.imported_pdf_annotation_edits",
      ),
    ).resolves.toMatchObject({ rows: [] });
    await expect(
      commit(database, {
        mutationId: mutationId(32),
        sourceAssetId: ALT_SOURCE,
        edits: [proposal("invalid-source-kind", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });

    await becomePostgres(database);
    expect(
      await one<{ row_count: number }>(
        database,
        `select row_count from private.imported_pdf_annotation_edit_quotas
         where walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ row_count: 2 });
    await database.exec(`delete from public.floor_assets where id = '${ASSET}'`);
    expect(
      await one<{ row_count: number }>(
        database,
        `select row_count from private.imported_pdf_annotation_edit_quotas
         where walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ row_count: 0 });
  });

  it("enforces the walkthrough quota in the table trigger", async () => {
    const database = await deployedDatabase();
    await becomePostgres(database);
    await database.exec(`
      insert into private.imported_pdf_annotation_edit_quotas(walkthrough_id, row_count)
      values ('${WALKTHROUGH}', 10000)
      on conflict (walkthrough_id) do update set row_count = excluded.row_count;
    `);
    await becomeAuthenticated(database, MEMBER);
    await expect(
      commit(database, {
        mutationId: mutationId(40),
        edits: [proposal("over-quota", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
    const count = await one<{ count: number }>(
      database,
      "select count(*)::integer count from public.imported_pdf_annotation_edits",
    );
    expect(count).toEqual({ count: 0 });
  });

  it("enforces the per-page quota before creating another overlay row", async () => {
    const database = await deployedDatabase();
    await becomePostgres(database);
    await database.exec(`
      insert into public.imported_pdf_annotation_edits(
        created_by, organization_id, walkthrough_id, floor_id, asset_id,
        source_asset_id, page_index, source_annotation_id, left_pct, top_pct,
        width_pct, height_pct, rotation_deg, hidden, revision, last_mutation_id
      )
      select
        '${MEMBER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}', '${ASSET}',
        '${SOURCE}', 0, 'seed-' || sequence::text, 0.05, 0.05,
        0.2, 0.2, 0, false, 1, gen_random_uuid()
      from generate_series(1, 1000) sequence;
    `);
    await becomeAuthenticated(database, MEMBER);
    await expect(
      commit(database, {
        mutationId: mutationId(41),
        edits: [proposal("over-page-quota", 0)],
      }),
    ).rejects.toMatchObject({ code: "22023" });
  });

  it("keeps only the newest 512 completed receipts per actor and walkthrough", async () => {
    const database = await deployedDatabase();
    const oldestMutation = mutationId(44);
    const newestMutation = mutationId(45);
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: oldestMutation,
      edits: [proposal("oldest-receipt", 0)],
    });
    await fillRetainedReceiptWindow(database, oldestMutation);

    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: newestMutation,
      edits: [proposal("bounded-receipt", 0)],
    });
    await becomePostgres(database);
    expect(
      await one<{ count: number }>(
        database,
        `select count(*)::integer count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ count: 512 });
    expect(
      await one<{ oldest_count: number; newest_count: number }>(
        database,
        `select
           count(*) filter (where mutation_id = '${oldestMutation}')::integer oldest_count,
           count(*) filter (where mutation_id = '${newestMutation}')::integer newest_count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ oldest_count: 0, newest_count: 1 });
  });

  it("replays the oldest retained mutation without evicting its receipt", async () => {
    const database = await deployedDatabase();
    const retainedMutation = mutationId(46);
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: retainedMutation,
      edits: [proposal("retained-replay", 0)],
    });

    await fillRetainedReceiptWindow(database, retainedMutation);

    await becomeAuthenticated(database, MEMBER);
    const replay = await commit(database, {
      mutationId: retainedMutation,
      edits: [proposal("retained-replay", 0)],
    });
    expect(replay).toEqual([
      expect.objectContaining({
        status: "idempotent",
        source_id: "retained-replay",
        revision: 1,
      }),
    ]);

    await becomePostgres(database);
    expect(
      await one<{ count: number }>(
        database,
        `select count(*)::integer count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ count: 512 });
  });

  it("rejects a different payload for the oldest retained mutation key", async () => {
    const database = await deployedDatabase();
    const retainedMutation = mutationId(47);
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: retainedMutation,
      edits: [proposal("retained-reuse", 0)],
    });
    await fillRetainedReceiptWindow(database, retainedMutation);

    await becomeAuthenticated(database, MEMBER);
    await expect(
      commit(database, {
        mutationId: retainedMutation,
        edits: [proposal("retained-reuse", 1, { leftPct: 0.2 })],
      }),
    ).rejects.toMatchObject({ code: "22023" });

    await becomePostgres(database);
    expect(
      await one<{ left_pct: number; revision: number }>(
        database,
        `select left_pct, revision
         from public.imported_pdf_annotation_edits
         where source_annotation_id = 'retained-reuse'`,
      ),
    ).toEqual({ left_pct: 0.05, revision: 1 });
    expect(
      await one<{ count: number }>(
        database,
        `select count(*)::integer count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ count: 512 });
  });

  it("does not evict a completed receipt when a new mutation conflicts", async () => {
    const database = await deployedDatabase();
    const oldestMutation = mutationId(48);
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: oldestMutation,
      edits: [proposal("conflict-retained", 0)],
    });
    await fillRetainedReceiptWindow(database, oldestMutation);

    await becomeAuthenticated(database, MEMBER);
    const conflict = await commit(database, {
      mutationId: mutationId(49),
      edits: [proposal("conflict-retained", 0, { leftPct: 0.2 })],
    });
    expect(conflict).toEqual([
      expect.objectContaining({
        status: "conflict",
        source_id: "conflict-retained",
        revision: 1,
      }),
    ]);

    await becomePostgres(database);
    expect(
      await one<{ count: number }>(
        database,
        `select count(*)::integer count
         from private.imported_pdf_annotation_edit_receipts
         where actor_id = '${MEMBER}' and walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ count: 512 });

    await becomeAuthenticated(database, MEMBER);
    const replay = await commit(database, {
      mutationId: oldestMutation,
      edits: [proposal("conflict-retained", 0)],
    });
    expect(replay).toEqual([
      expect.objectContaining({
        status: "idempotent",
        source_id: "conflict-retained",
        revision: 1,
      }),
    ]);
  });

  it("hydrates only exact live token-bound edits through the existing service bundle", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: mutationId(50),
      edits: [proposal("shared-ink", 0)],
    });
    await becomeAuthenticated(database, OUTSIDER);
    await commit(database, {
      actorId: OUTSIDER,
      walkthroughId: OTHER_WALKTHROUGH,
      floorId: OTHER_FLOOR,
      assetId: OTHER_ASSET,
      sourceAssetId: OTHER_SOURCE,
      mutationId: mutationId(51),
      edits: [proposal("other-walkthrough-ink", 0)],
    });
    await expect(
      database.query(
        "select * from public.get_public_share_walkthrough('share-token')",
      ),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    const bundle = await one<{ imported_pdf_annotation_edits: unknown[] }>(
      database,
      "select imported_pdf_annotation_edits from public.get_public_share_walkthrough('share-token')",
    );
    expect(bundle.imported_pdf_annotation_edits).toEqual([
      expect.objectContaining({
        walkthrough_id: WALKTHROUGH,
        floor_id: FLOOR,
        asset_id: ASSET,
        source_asset_id: SOURCE,
        source_annotation_id: "shared-ink",
      }),
    ]);
    await becomePostgres(database);
    expect(
      await one<{ view_count: number }>(
        database,
        `select view_count from public.share_links
         where walkthrough_id = '${WALKTHROUGH}'`,
      ),
    ).toEqual({ view_count: 1 });
    await becomeServiceRole(database);
    const wrong = await database.query(
      "select * from public.get_public_share_walkthrough('wrong-token')",
    );
    expect(wrong.rows).toEqual([]);

    await becomePostgres(database);
    await database.exec(`
      update public.share_links set revoked_at = now()
      where walkthrough_id = '${WALKTHROUGH}';
    `);
    await becomeServiceRole(database);
    const revoked = await database.query(
      "select * from public.get_public_share_walkthrough('share-token')",
    );
    expect(revoked.rows).toEqual([]);

    await becomePostgres(database);
    await database.exec(`
      update public.share_links
      set revoked_at = null, expires_at = now() - interval '1 second'
      where walkthrough_id = '${WALKTHROUGH}';
    `);
    await becomeServiceRole(database);
    const expired = await database.query(
      "select * from public.get_public_share_walkthrough('share-token')",
    );
    expect(expired.rows).toEqual([]);

    await becomePostgres(database);
    await database.exec(`
      update public.share_links set expires_at = now() + interval '1 day'
      where walkthrough_id = '${WALKTHROUGH}';
      update public.walkthroughs set deleted_at = now()
      where id = '${WALKTHROUGH}';
    `);
    await becomeServiceRole(database);
    const deletedParent = await database.query(
      "select * from public.get_public_share_walkthrough('share-token')",
    );
    expect(deletedParent.rows).toEqual([]);
  });
});

type CommitRow = {
  status: string;
  walkthrough_id: string;
  floor_id: string;
  asset_id: string;
  source_asset_id: string;
  page_index: number;
  source_id: string;
  present: boolean;
  left_pct: number | null;
  top_pct: number | null;
  width_pct: number | null;
  height_pct: number | null;
  rotation_deg: number | null;
  hidden: boolean | null;
  revision: number;
  updated_at: string | null;
};

describe("selected annotation transaction",()=>{
 async function selectedDatabase(){
  const database=await deployedDatabase();
  await database.exec(`create table public.native_selection_probe(value jsonb); create or replace function public.mutate_saved_annotations(p_walkthrough_id uuid,p_mutation_id uuid,p_operations jsonb) returns jsonb language plpgsql as $$begin insert into public.native_selection_probe values($3); return jsonb_build_object('ok',true,'annotations','[]'::jsonb);end $$;`);
  await database.exec(readFileSync(join(repoRoot,"supabase/migrations/20261025160000_selected_annotation_commands.sql"),"utf8"));
  return database;
 }
 async function selectedCommit(database:PGlite,id:string,edits:unknown[],operations:unknown[]=[]){
  return database.query<{result:unknown}>(`select public.commit_selected_annotation_edits($1::uuid,$2::uuid,$3::jsonb,$4::jsonb) result`,[WALKTHROUGH,id,JSON.stringify(operations),JSON.stringify([{floorId:FLOOR,assetId:ASSET,sourceAssetId:SOURCE,pageIndex:0,edits}])]);
 }
 it("persists immutable cross-page copy origins and rejects foreign scope or extra metadata",async()=>{
  const database=await selectedDatabase();await becomeAuthenticated(database,MEMBER);
  const origin={walkthroughId:WALKTHROUGH,floorId:FLOOR,assetId:ASSET,sourceAssetId:SOURCE,sourcePageIndex:1,annotation:{id:"12R",subtype:"FreeText",label:"",contents:"copied text",left:10,top:20,width:30,height:40,rotation:0,originalRect:[10,20,40,60],metadata:{modificationDate:null}}};
  const copy=proposal("copy:11111111-1111-4111-8111-111111111111",0,{style:{order:-1024},copySourceId:"12R",copyOrigin:origin});
  await selectedCommit(database,mutationId(110),[copy]);
  await expect(selectedCommit(database,mutationId(111),[{...copy,expectedRevision:1,copyOrigin:{...origin,sourcePageIndex:0}}])).rejects.toMatchObject({code:"22023"});
  await expect(selectedCommit(database,mutationId(112),[{...copy,sourceId:"copy:22222222-2222-4222-8222-222222222222",copyOrigin:{...origin,walkthroughId:OTHER_WALKTHROUGH}}])).rejects.toMatchObject({code:"22023"});
  await expect(selectedCommit(database,mutationId(113),[proposal("13R",0,{style:{},copySourceId:null,unknown:true})])).rejects.toMatchObject({code:"22023"});
  await expect(selectedCommit(database,mutationId(114),[{...copy,sourceId:"copy:33333333-3333-4333-8333-333333333333",copyOrigin:{...origin,sourcePageIndex:null}}])).rejects.toMatchObject({code:"22023"});
  await becomePostgres(database);expect((await database.query(`select copy_origin from public.imported_pdf_annotation_edits where source_annotation_id=$1`,[copy.sourceId])).rows).toEqual([{copy_origin:origin}]);
 });
 it("saves and replays style, lock and copy identity and rejects reused full payloads",async()=>{
  const database=await selectedDatabase();await becomeAuthenticated(database,MEMBER);
  const edit=proposal("12R",0,{style:{color:"#ff0000",widthPx:4,locked:true},copySourceId:null});
  const first=await selectedCommit(database,mutationId(100),[edit]);
  expect(await selectedCommit(database,mutationId(100),[edit])).toEqual(first);
  await expect(selectedCommit(database,mutationId(100),[{...edit,style:{color:"#00ff00"}}])).rejects.toMatchObject({code:"22023"});
  await becomePostgres(database);
  expect((await database.query(`select style from public.imported_pdf_annotation_edits where source_annotation_id='12R'`)).rows).toEqual([{style:{color:"#ff0000",widthPx:4,locked:true}}]);
 });
 it("rolls back native writes when imported CAS fails and rejects metadata smuggling",async()=>{
  const database=await selectedDatabase();await becomeAuthenticated(database,MEMBER);
  await selectedCommit(database,mutationId(101),[proposal("12R",0,{style:{},copySourceId:null})]);
  await expect(selectedCommit(database,mutationId(102),[proposal("12R",0,{style:{},copySourceId:null})],[{test:"native"}])).rejects.toMatchObject({code:"40001"});
  await expect(selectedCommit(database,mutationId(103),[proposal("13R",0,{style:{color:"red",script:"bad"},copySourceId:null})])).rejects.toMatchObject({code:"22023"});
  await becomePostgres(database);expect((await database.query(`select * from public.native_selection_probe`)).rows).toEqual([]);
 });
 it("rolls back an Arrange rebalance if an unchanged selected mark has a stale neighbour",async()=>{
  const database=await selectedDatabase();await becomeAuthenticated(database,MEMBER);
  await selectedCommit(database,mutationId(120),[proposal("12R",0,{style:{order:0},copySourceId:null}),proposal("13R",0,{style:{order:0},copySourceId:null})]);
  await expect(selectedCommit(database,mutationId(121),[proposal("12R",1,{style:{order:-1024},copySourceId:null}),proposal("13R",0,{style:{order:1024},copySourceId:null})],[{test:"rebalance native"}])).rejects.toMatchObject({code:"40001"});
  await becomePostgres(database);expect((await database.query(`select source_annotation_id,style,revision from public.imported_pdf_annotation_edits order by source_annotation_id`)).rows).toEqual([{source_annotation_id:"12R",style:{order:0},revision:1},{source_annotation_id:"13R",style:{order:0},revision:1}]);expect((await database.query(`select * from public.native_selection_probe`)).rows).toEqual([]);
 });
 it("rejects locked imported geometry changes and cross-account scope",async()=>{
  const database=await selectedDatabase();await becomeAuthenticated(database,MEMBER);
  await selectedCommit(database,mutationId(104),[proposal("12R",0,{style:{locked:true},copySourceId:null})]);
  await expect(selectedCommit(database,mutationId(105),[proposal("12R",1,{leftPct:.2,style:{locked:true},copySourceId:null})])).rejects.toMatchObject({code:"42501"});
  await becomeAuthenticated(database,OUTSIDER);
  await expect(selectedCommit(database,mutationId(106),[proposal("12R",1,{style:{locked:false},copySourceId:null})])).rejects.toMatchObject({code:"42501"});
 });
});

async function commit(
  database: PGlite,
  input: {
    actorId?: string;
    mutationId: string;
    edits: unknown[];
    walkthroughId?: string;
    floorId?: string;
    assetId?: string;
    sourceAssetId?: string;
    pageIndex?: number;
  },
) {
  const result = await database.query<CommitRow>(
    `select * from public.commit_imported_pdf_annotation_edits(
      $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
      $6::integer, $7::uuid, $8::jsonb
    )`,
    [
      input.actorId ?? MEMBER,
      input.walkthroughId ?? WALKTHROUGH,
      input.floorId ?? FLOOR,
      input.assetId ?? ASSET,
      input.sourceAssetId ?? SOURCE,
      input.pageIndex ?? 0,
      input.mutationId,
      JSON.stringify(input.edits),
    ],
  );
  return result.rows;
}

function proposal(
  sourceId: string,
  expectedRevision: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    sourceId,
    expectedRevision,
    leftPct: 0.05,
    topPct: 0.05,
    widthPct: 0.2,
    heightPct: 0.2,
    rotationDeg: 0,
    hidden: false,
    ...overrides,
  };
}

function mutationId(sequence: number): string {
  return `00000000-0000-4000-8000-${sequence.toString().padStart(12, "0")}`;
}

async function fillRetainedReceiptWindow(
  database: PGlite,
  oldestMutation: string,
) {
  await becomePostgres(database);
  await database.exec(`
    update private.imported_pdf_annotation_edit_receipts
    set created_at = now() - interval '2 hours',
        completed_at = now() - interval '2 hours'
    where actor_id = '${MEMBER}' and mutation_id = '${oldestMutation}';
    insert into private.imported_pdf_annotation_edit_receipts(
      actor_id, mutation_id, walkthrough_id, floor_id, asset_id,
      source_asset_id, page_index, payload_hash, result_metadata,
      created_at, completed_at
    )
    select
      '${MEMBER}',
      gen_random_uuid(),
      '${WALKTHROUGH}',
      '${FLOOR}',
      '${ASSET}',
      '${SOURCE}',
      0,
      extensions.digest(convert_to(sequence::text, 'UTF8'), 'sha256'),
      jsonb_build_object('count', 1),
      now() - interval '1 hour' + interval '1 second' * sequence,
      now() - interval '1 hour' + interval '1 second' * sequence
    from generate_series(1, 511) sequence;
  `);
}

async function deployedDatabase({
  applyKal359 = true,
  applyKal363 = true,
}: {
  applyKal359?: boolean;
  applyKal363?: boolean;
} = {}): Promise<PGlite> {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  await database.exec(`
    insert into auth.users(id) values
      ('${OWNER}'), ('${MEMBER}'), ('${OUTSIDER}');
    insert into public.organizations(id, created_by)
    values ('${ORG}', '${OWNER}');
    insert into public.organization_members(organization_id, user_id, role, status)
    values
      ('${ORG}', '${OWNER}', 'owner', 'active'),
      ('${ORG}', '${MEMBER}', 'member', 'active');
    insert into public.walkthroughs(
      id, owner_id, organization_id, name, status
    ) values
      ('${WALKTHROUGH}', '${OWNER}', '${ORG}', 'Shared', 'review'),
      ('${OTHER_WALKTHROUGH}', '${OUTSIDER}', null, 'Other', 'draft');
    insert into public.floors(
      id, owner_id, organization_id, walkthrough_id, name
    ) values
      ('${FLOOR}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', 'Floor'),
      ('${OTHER_FLOOR}', '${OUTSIDER}', null, '${OTHER_WALKTHROUGH}', 'Other');
    insert into public.floor_assets(
      id, owner_id, organization_id, walkthrough_id, floor_id,
      kind, format, source_asset_id, storage_path, original_filename
    ) values
      ('${SOURCE}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}',
       'source', 'pdf', null, 'source.pdf', 'source.pdf'),
      ('${ALT_SOURCE}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}',
       'source', 'pdf', null, 'alternate.pdf', 'alternate.pdf'),
      ('${ASSET}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}',
       'raster', 'pdf', '${SOURCE}', 'active.pdf', 'active.pdf'),
      ('${OTHER_SOURCE}', '${OUTSIDER}', null, '${OTHER_WALKTHROUGH}', '${OTHER_FLOOR}',
       'source', 'pdf', null, 'other-source.pdf', 'other-source.pdf'),
      ('${OTHER_ASSET}', '${OUTSIDER}', null, '${OTHER_WALKTHROUGH}', '${OTHER_FLOOR}',
       'raster', 'pdf', '${OTHER_SOURCE}', 'other.pdf', 'other.pdf');
    update public.floors set active_asset_id = '${ASSET}' where id = '${FLOOR}';
    update public.floors set active_asset_id = '${OTHER_ASSET}' where id = '${OTHER_FLOOR}';
    insert into public.share_links(token_hash, walkthrough_id, expires_at)
    values (
      encode(extensions.digest('share-token', 'sha256'), 'hex'),
      '${WALKTHROUGH}',
      now() + interval '1 day'
    );
  `);
  await database.exec(migrationSql);
  await installKal358BoundaryFixture(database);
  if (applyKal359 && rpcInvokerMigrationSql) {
    await database.exec(rpcInvokerMigrationSql);
  }
  if (applyKal359 && applyKal363) {
    await database.exec(aspectBoundsMigrationSql);
  }
  return database;
}

async function installKal358BoundaryFixture(database: PGlite) {
  await database.exec(`
    create function private.mutate_saved_annotations_internal(
      p_walkthrough_id uuid,
      p_mutation_id uuid,
      p_operations jsonb
    ) returns jsonb
    language sql
    security definer
    set search_path = ''
    as 'select jsonb_build_object(''ok'', true)';
    revoke all on function private.mutate_saved_annotations_internal(
      uuid, uuid, jsonb
    ) from public, anon, authenticated, service_role;
    grant execute on function private.mutate_saved_annotations_internal(
      uuid, uuid, jsonb
    ) to authenticated;

    create function public.mutate_saved_annotations(
      p_walkthrough_id uuid,
      p_mutation_id uuid,
      p_operations jsonb
    ) returns jsonb
    language sql
    security invoker
    set search_path = ''
    as 'select private.mutate_saved_annotations_internal($1, $2, $3)';
    revoke all on function public.mutate_saved_annotations(uuid, uuid, jsonb)
      from public, anon, authenticated, service_role;
    grant execute on function public.mutate_saved_annotations(uuid, uuid, jsonb)
      to authenticated;
  `);
}

async function functionBody(database: PGlite, identity: string) {
  const result = await database.query<{
    source: string;
    securityDefiner: boolean;
  }>(`
    select prosrc source, prosecdef "securityDefiner"
    from pg_proc
    where oid = '${identity}'::regprocedure
  `);
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

async function checkConstraintNames(database: PGlite) {
  const result = await database.query<{ name: string }>(`
    select constraint_record.conname name
    from pg_constraint constraint_record
    where constraint_record.conrelid =
      'public.imported_pdf_annotation_edits'::regclass
      and constraint_record.contype = 'c'
    order by constraint_record.conname
  `);
  return result.rows.map(({ name }) => name);
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    set session authorization authenticated;
  `);
}

async function becomeAnon(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '', false);
    set session authorization anon;
  `);
}

async function becomeServiceRole(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '', false);
    set session authorization service_role;
  `);
}

async function becomePostgres(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '', false);
    set session authorization postgres;
  `);
}

async function one<T extends Record<string, unknown>>(
  database: PGlite,
  statement: string,
) {
  const result = await database.query<T>(statement);
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

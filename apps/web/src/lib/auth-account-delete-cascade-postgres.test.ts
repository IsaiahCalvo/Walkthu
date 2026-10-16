import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260715062638_kal_362_auth_account_delete_cascade.sql",
  ),
  "utf8",
);
const orchestrationMigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260715070404_kal_362_account_deletion_orchestration.sql",
  ),
  "utf8",
);
const storageReconcileNoopMigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260715182639_kal_362_allow_storage_reconcile_noop.sql",
  ),
  "utf8",
);
const storageGeneratedColumnNoopMigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260715201000_kal_362_allow_storage_reconcile_with_generated_path_tokens.sql",
  ),
  "utf8",
);
const rollbackStorageGeneratedColumnNoopSql = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260715201000_rollback_kal_362_storage_generated_column_noop.sql",
  ),
  "utf8",
);
const pendingScaffoldAuthCascadeMigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260715190859_kal_362_allow_prepared_auth_pending_scaffold_cascade.sql",
  ),
  "utf8",
);
const rollbackPendingScaffoldAuthCascadeSql = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260715190859_rollback_kal_362_pending_scaffold_auth_cascade.sql",
  ),
  "utf8",
);
const audioUploadMigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
  ),
  "utf8",
);
const kal187MigrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
  ),
  "utf8",
);
const restoreAccountDeletionSql = readFileSync(
  join(
    repoRoot,
    "supabase/contract/20260715072000_restore_kal_362_after_reforward.sql",
  ),
  "utf8",
);

const DELETING_USER = "11111111-1111-4111-8111-111111111111";
const SURVIVING_USER = "22222222-2222-4222-8222-222222222222";
const PERSONAL_WALKTHROUGH = "33333333-3333-4333-8333-333333333333";
const PERSONAL_RECORDING = "44444444-4444-4444-8444-444444444444";
const ORGANIZATION = "55555555-5555-4555-8555-555555555555";
const ORGANIZATION_WALKTHROUGH = "66666666-6666-4666-8666-666666666666";
const ORGANIZATION_RECORDING = "77777777-7777-4777-8777-777777777777";
const COLLABORATOR_RECORDING = "88888888-8888-4888-8888-888888888888";
const DELETING_MEMBER = "99999999-9999-4999-8999-999999999999";
const SURVIVING_MEMBER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LONE_ORGANIZATION = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const LONE_MEMBER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ORGANIZATION_FLOOR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ORGANIZATION_ASSET = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PENDING_FLOOR = "14141414-1414-4414-8414-141414141414";
const PENDING_ASSET = "15151515-1515-4515-8515-151515151515";
const PERSONAL_OBJECT = `${DELETING_USER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recordings/${PERSONAL_RECORDING}.m4a`;
const ORGANIZATION_OBJECT = `${SURVIVING_USER}/walkthroughs/${ORGANIZATION_WALKTHROUGH}/recordings/${ORGANIZATION_RECORDING}.m4a`;
const COLLABORATOR_OBJECT = `${DELETING_USER}/walkthroughs/${ORGANIZATION_WALKTHROUGH}/recordings/${COLLABORATOR_RECORDING}.m4a`;
const SURVIVOR_OWNED_OBJECT = `${DELETING_USER}/walkthroughs/${ORGANIZATION_WALKTHROUGH}/survivor-owned.pdf`;

// DB fixture/cleanup budgets are centralized in the postgres-integration
// project in vitest.config.ts; explicit per-case limits stay local.
const databases: PGlite[] = [];
let preparedDatabase: PGlite | undefined;

// WASM startup is fixture work: cold readiness exceeded the assertion deadline.
// Keep migration/security SQL in each test, and retain a fresh database per case.
beforeEach(async () => {
  preparedDatabase = new PGlite();
  databases.push(preparedDatabase);
  await preparedDatabase.waitReady;
}, 30_000);



afterEach(async () => {
  preparedDatabase = undefined;
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-362 Supabase Auth account deletion cascade", () => {
  it("serializes prepare against the Auth cascade and rechecks user existence", () => {
    const manifestStart = orchestrationMigrationSql.indexOf(
      "create or replace function private.account_deletion_storage_manifest_internal(",
    );
    const manifestEnd = orchestrationMigrationSql.indexOf(
      "create or replace function public.prepare_account_deletion(",
      manifestStart,
    );
    const manifest = orchestrationMigrationSql.slice(manifestStart, manifestEnd);
    const manifestLock = manifest.indexOf(
      "hashtextextended('account-deletion:' || p_user_id::text, 0)",
    );
    const authUserRecheck = manifest.indexOf(
      "from auth.users auth_user where auth_user.id = p_user_id",
      manifestLock,
    );
    const requestUpsert = manifest.indexOf(
      "insert into private.account_deletion_requests(",
    );

    const cascadeStart = orchestrationMigrationSql.indexOf(
      "create or replace function private.prepare_supabase_auth_user_delete_cascade()",
    );
    const cascadeEnd = orchestrationMigrationSql.indexOf(
      "create or replace function private.is_supabase_auth_user_delete_cascade(",
      cascadeStart,
    );
    const cascade = orchestrationMigrationSql.slice(cascadeStart, cascadeEnd);
    const cascadeLock = cascade.indexOf(
      "hashtextextended('account-deletion:' || old.id::text, 0)",
    );
    const cascadeUpdate = cascade.indexOf(
      "update private.account_deletion_requests request",
    );

    expect(manifestLock).toBeGreaterThan(-1);
    expect(authUserRecheck).toBeGreaterThan(manifestLock);
    expect(requestUpsert).toBeGreaterThan(authUserRecheck);
    expect(cascadeLock).toBeGreaterThan(-1);
    expect(cascadeUpdate).toBeGreaterThan(cascadeLock);
  });

  it("keeps the Auth exception local to prepared nested deletion triggers", () => {
    expect(migrationSql.trimStart()).toMatch(/^-- KAL-362:/);
    expect(migrationSql).toContain("begin;");
    expect(migrationSql.trimEnd()).toMatch(/commit;$/);
    expect(migrationSql).toContain(
      "create or replace function private.prepare_supabase_auth_user_delete_cascade()",
    );
    expect(migrationSql).toContain(
      "before delete on auth.users",
    );
    expect(migrationSql).toContain(
      "session_user = 'supabase_auth_admin'",
    );
    expect(migrationSql).toContain("pg_trigger_depth() > 1");
    expect(migrationSql).toContain(
      "from public.walkthrough_deletion_tombstones tombstone",
    );
    expect(migrationSql).toContain("security invoker");
    expect(migrationSql).not.toContain(
      "create or replace function private.is_trusted_audio_server_request()",
    );
    expect(migrationSql).not.toMatch(/grant\s+.*supabase_auth_admin/i);
    expect(migrationSql).not.toMatch(/alter\s+role/i);
    expect(migrationSql).not.toMatch(/alter\s+table/i);
  });

  it("reproduces the protected-trigger failure before the successor migration", async () => {
    const database = await createDatabase();

    await expect(deleteAuthUser(database, DELETING_USER)).rejects.toThrow(
      "walkthrough deletion requires trusted server scheduling",
    );
    await database.exec("rollback");

    expect(await count(database, "auth.users", `id = '${DELETING_USER}'`)).toBe(1);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${PERSONAL_WALKTHROUGH}'`,
      ),
    ).toBe(1);

  });

  it("allows only the nested GoTrue FK cascade and preserves unrelated organization data", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);

    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();

    expect(await count(database, "auth.users", `id = '${DELETING_USER}'`)).toBe(0);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${PERSONAL_WALKTHROUGH}'`,
      ),
    ).toBe(0);
    expect(
      await count(
        database,
        "public.audio_recordings",
        `id = '${PERSONAL_RECORDING}'`,
      ),
    ).toBe(0);
    expect(
      await count(
        database,
        "public.organization_members",
        `organization_id = '${ORGANIZATION}' and user_id = '${DELETING_USER}'`,
      ),
    ).toBe(0);
    expect(await count(database, "public.organizations", `id = '${ORGANIZATION}'`)).toBe(1);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${ORGANIZATION_WALKTHROUGH}'`,
      ),
    ).toBe(1);
    expect(
      await count(
        database,
        "public.audio_recordings",
        `id = '${ORGANIZATION_RECORDING}'`,
      ),
    ).toBe(1);

    await database.exec("set session authorization postgres");
    const tombstone = await database.query<{
      owner_id: string;
      organization_id: string | null;
      object_names: string[];
      status: string;
    }>(`
      select owner_id, organization_id, object_names, status
      from public.walkthrough_deletion_tombstones
      where walkthrough_id = '${PERSONAL_WALKTHROUGH}';
    `);
    expect(tombstone.rows).toEqual([
      {
        owner_id: DELETING_USER,
        organization_id: null,
        object_names: [PERSONAL_OBJECT],
        status: "pending",
      },
    ]);
    expect(
      await count(
        database,
        "public.walkthrough_deletion_tombstones",
        `walkthrough_id = '${ORGANIZATION_WALKTHROUGH}'`,
      ),
    ).toBe(0);
    const reservation = await database.query<{
      status: string;
      reserved_bytes: number;
      claim_id: string | null;
    }>(`
      select status, reserved_bytes::integer reserved_bytes,
        finalization_claim_id::text claim_id
      from public.audio_upload_reservations
      where recording_id = '${PERSONAL_RECORDING}';
    `);
    expect(reservation.rows).toEqual([
      { status: "rejected", reserved_bytes: 0, claim_id: null },
    ]);

    const contexts = await database.query<{
      table_name: string;
      function_user: string;
      session_user_name: string;
      trigger_depth: number;
      owner_exists: boolean;
      walkthrough_exists: boolean | null;
    }>(`
      select table_name, function_user, session_user_name, trigger_depth,
        owner_exists, walkthrough_exists
      from private.delete_trigger_context
      order by table_name;
    `);
    expect(contexts.rows).toEqual([
      {
        table_name: "audio_recordings",
        function_user: "postgres",
        session_user_name: "supabase_auth_admin",
        trigger_depth: 2,
        owner_exists: false,
        walkthrough_exists: false,
      },
      {
        table_name: "walkthroughs",
        function_user: "postgres",
        session_user_name: "supabase_auth_admin",
        trigger_depth: 2,
        owner_exists: false,
        walkthrough_exists: null,
      },
    ]);
  });

  it("rejects direct and merely nested Auth-role hard deletes", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);

    await expect(deleteAuthUser(database, DELETING_USER)).rejects.toThrow(
      "account deletion requires prepared server orchestration",
    );
    await database.exec("rollback");

    await database.exec("set session authorization service_role");
    await database.query(
      `select * from public.prepare_account_deletion('${DELETING_USER}')`,
    );

    await database.exec("set session authorization postgres");
    await database.exec(`
      grant select, delete on public.walkthroughs, public.audio_recordings
        to supabase_auth_admin;
      create table public.auth_admin_delete_probe(id integer primary key);
      insert into public.auth_admin_delete_probe values (1);
      grant select, delete on public.auth_admin_delete_probe to supabase_auth_admin;
      create or replace function private.run_nested_walkthrough_delete()
      returns trigger
      language plpgsql
      security invoker
      set search_path = pg_catalog, public, pg_temp
      as $$
      begin
        delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
        return old;
      end;
      $$;
      create trigger run_nested_walkthrough_delete
        before delete on public.auth_admin_delete_probe
        for each row execute function private.run_nested_walkthrough_delete();
    `);

    await expect(
      database.exec(`
        set session authorization supabase_auth_admin;
        delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).rejects.toThrow("walkthrough deletion requires trusted server scheduling");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization supabase_auth_admin;
        delete from public.auth_admin_delete_probe where id = 1;
      `),
    ).rejects.toThrow("walkthrough deletion requires trusted server scheduling");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization authenticated;
        delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).rejects.toThrow(/permission denied|trusted server scheduling/);
    await database.exec("rollback");

    await database.exec("set session authorization postgres");
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${PERSONAL_WALKTHROUGH}'`,
      ),
    ).toBe(1);
  });

  it("does not broaden existing trusted service cleanup or public function access", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);

    await expect(
      database.exec(`
        set session authorization service_role;
        delete from public.walkthroughs where id = '${PERSONAL_WALKTHROUGH}';
      `),
    ).resolves.toBeDefined();

    await database.exec("set session authorization postgres");
    const privileges = await database.query<{ role_name: string; executable: boolean }>(`
      select role_name, has_function_privilege(
        role_name,
        'private.is_supabase_auth_user_delete_cascade(uuid,uuid)'::regprocedure,
        'execute'
      ) executable
      from (values
        ('anon'),
        ('authenticated'),
        ('service_role'),
        ('supabase_auth_admin')
      ) roles(role_name)
      order by role_name;
    `);
    expect(privileges.rows).toEqual([
      { role_name: "anon", executable: false },
      { role_name: "authenticated", executable: false },
      { role_name: "service_role", executable: false },
      { role_name: "supabase_auth_admin", executable: false },
    ]);

    const finalBoundaryPrivileges = await database.query<{
      role_name: string;
      executable: boolean;
    }>(`
      select role_name, has_function_privilege(
        role_name,
        'private.account_deletion_has_untransferred_shared_ownership(uuid)'::regprocedure,
        'execute'
      ) executable
      from (values
        ('anon'),
        ('authenticated'),
        ('service_role'),
        ('supabase_auth_admin')
      ) roles(role_name)
      order by role_name;
    `);
    expect(finalBoundaryPrivileges.rows).toEqual([
      { role_name: "anon", executable: false },
      { role_name: "authenticated", executable: false },
      { role_name: "service_role", executable: false },
      { role_name: "supabase_auth_admin", executable: false },
    ]);

    const storageBoundaryPrivileges = await database.query<{
      role_name: string;
      executable: boolean;
    }>(`
      select role_name, has_function_privilege(
        role_name,
        'private.prevent_deleting_account_storage_owner_write()'::regprocedure,
        'execute'
      ) executable
      from (values
        ('anon'),
        ('authenticated'),
        ('service_role'),
        ('supabase_auth_admin')
      ) roles(role_name)
      order by role_name;
    `);
    expect(storageBoundaryPrivileges.rows).toEqual([
      { role_name: "anon", executable: false },
      { role_name: "authenticated", executable: false },
      { role_name: "service_role", executable: false },
      { role_name: "supabase_auth_admin", executable: false },
    ]);

    const preparationPrivileges = await database.query<{
      role_name: string;
      executable: boolean;
    }>(`
      select role_name, has_function_privilege(
        role_name,
        'public.prepare_account_deletion(uuid)'::regprocedure,
        'execute'
      ) executable
      from (values
        ('anon'),
        ('authenticated'),
        ('service_role'),
        ('supabase_auth_admin')
      ) roles(role_name)
      order by role_name;
    `);
    expect(preparationPrivileges.rows).toEqual([
      { role_name: "anon", executable: false },
      { role_name: "authenticated", executable: false },
      { role_name: "service_role", executable: true },
      { role_name: "supabase_auth_admin", executable: false },
    ]);
  });

  it("transfers collaborator-owned audio while preserving its survivor-owned organization walkthrough", async () => {
    const database = await createDatabase();
    await insertCollaboratorAudio(database);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(`
      create table public.future_org_owned_rows(
        id integer primary key,
        owner_id uuid not null references auth.users(id) on delete cascade,
        organization_id uuid references public.organizations(id) on delete cascade
      );
      insert into public.future_org_owned_rows(id, owner_id, organization_id) values
        (1, '${DELETING_USER}', '${ORGANIZATION}'),
        (2, '${DELETING_USER}', null),
        (3, '${SURVIVING_USER}', '${ORGANIZATION}');
    `);
    await prepareAccountDeletion(database, DELETING_USER);

    const preparedOwners = await database.query<{
      table_name: string;
      owner_id: string;
    }>(`
      select 'walkthroughs' table_name, owner_id
      from public.walkthroughs where id = '${ORGANIZATION_WALKTHROUGH}'
      union all
      select 'floors', owner_id
      from public.floors where id = '${ORGANIZATION_FLOOR}'
      union all
      select 'floor_assets', owner_id
      from public.floor_assets where id = '${ORGANIZATION_ASSET}'
      union all
      select 'audio_recordings', owner_id
      from public.audio_recordings where id = '${ORGANIZATION_RECORDING}'
      union all
      select 'collaborator_audio_recording', owner_id
      from public.audio_recordings where id = '${COLLABORATOR_RECORDING}'
      union all
      select 'audio_upload_reservations', owner_id
      from public.audio_upload_reservations
      where recording_id = '${ORGANIZATION_RECORDING}'
      union all
      select 'walkthrough_storage_ledger', owner_id
      from public.walkthrough_storage_ledger
      where object_name = '${ORGANIZATION_OBJECT}'
      union all
      select 'storage.objects', owner_id::uuid
      from storage.objects where name = '${ORGANIZATION_OBJECT}'
      union all
      select 'collaborator_storage_object', owner_id::uuid
      from storage.objects where name = '${COLLABORATOR_OBJECT}'
      union all
      select 'future_org_owned_rows', owner_id
      from public.future_org_owned_rows where id = 1
      order by table_name;
    `);
    expect(preparedOwners.rows.every(({ owner_id }) => owner_id === SURVIVING_USER)).toBe(
      true,
    );
    const untouchedFutureRows = await database.query<{
      id: number;
      owner_id: string;
      organization_id: string | null;
    }>(`
      select id, owner_id, organization_id
      from public.future_org_owned_rows where id in (2, 3) order by id;
    `);
    expect(untouchedFutureRows.rows).toEqual([
      { id: 2, owner_id: DELETING_USER, organization_id: null },
      { id: 3, owner_id: SURVIVING_USER, organization_id: ORGANIZATION },
    ]);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${PERSONAL_WALKTHROUGH}' and owner_id = '${DELETING_USER}'`,
      ),
    ).toBe(1);

    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();

    expect(
      await count(
        database,
        "public.audio_recordings",
        `id = '${COLLABORATOR_RECORDING}'`,
      ),
    ).toBe(1);
    await database.exec("set session authorization postgres");
    const recording = await database.query<{ owner_id: string }>(`
      select owner_id from public.audio_recordings
      where id = '${COLLABORATOR_RECORDING}';
    `);
    expect(recording.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    const object = await database.query<{ owner_id: string }>(`
      select owner_id from storage.objects
      where bucket_id = 'walkthrough-assets'
        and name = '${COLLABORATOR_OBJECT}';
    `);
    expect(object.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${ORGANIZATION_WALKTHROUGH}'`,
      ),
    ).toBe(1);
    expect(
      await count(
        database,
        "public.audio_recordings",
        `id = '${ORGANIZATION_RECORDING}'`,
      ),
    ).toBe(1);
  });

  it("fails preparation atomically when a survivor-organization owner row cannot transfer", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(`
      create table public.blocked_org_owned_rows(
        id integer primary key,
        owner_id uuid not null references auth.users(id) on delete cascade,
        organization_id uuid not null references public.organizations(id) on delete cascade
      );
      insert into public.blocked_org_owned_rows(id, owner_id, organization_id)
      values (1, '${DELETING_USER}', '${ORGANIZATION}');
      create or replace function private.block_owner_transfer()
      returns trigger language plpgsql as $$
      begin
        raise exception 'owner transfer blocked';
      end;
      $$;
      create trigger block_owner_transfer
        before update of owner_id on public.blocked_org_owned_rows
        for each row execute function private.block_owner_transfer();
      set session authorization service_role;
    `);

    await expect(
      database.query(
        `select * from public.prepare_account_deletion('${DELETING_USER}')`,
      ),
    ).rejects.toThrow("owner transfer blocked");
    await database.exec("rollback; set session authorization postgres");

    expect(
      await count(
        database,
        "public.blocked_org_owned_rows",
        `owner_id = '${DELETING_USER}'`,
      ),
    ).toBe(1);
    expect(
      await count(
        database,
        "private.account_deletion_requests",
        `user_id = '${DELETING_USER}'`,
      ),
    ).toBe(0);
    const organization = await database.query<{ created_by: string }>(`
      select created_by from public.organizations where id = '${ORGANIZATION}';
    `);
    expect(organization.rows).toEqual([{ created_by: SURVIVING_USER }]);
  });

  it("transfers a creator-owned organization to a deterministic survivor and preserves its graph", async () => {
    const database = await createDatabase();
    await database.exec(`
      update public.organizations
      set created_by = '${DELETING_USER}'
      where id = '${ORGANIZATION}';
      update public.organization_members
      set role = case when user_id = '${DELETING_USER}' then 'owner' else 'admin' end;
      update public.walkthroughs
      set owner_id = '${DELETING_USER}'
      where id = '${ORGANIZATION_WALKTHROUGH}';
      update public.audio_recordings
      set owner_id = '${DELETING_USER}'
      where id = '${ORGANIZATION_RECORDING}';
      update public.walkthrough_storage_ledger
      set owner_id = '${DELETING_USER}'
      where object_name = '${ORGANIZATION_OBJECT}';
      update storage.objects
      set owner_id = '${DELETING_USER}'
      where name = '${ORGANIZATION_OBJECT}';
      insert into public.floors(
        id, owner_id, organization_id, walkthrough_id
      ) values (
        '${ORGANIZATION_FLOOR}', '${DELETING_USER}', '${ORGANIZATION}',
        '${ORGANIZATION_WALKTHROUGH}'
      );
      insert into public.floor_assets(
        id, owner_id, organization_id, walkthrough_id, floor_id, storage_path
      ) values (
        '${ORGANIZATION_ASSET}', '${DELETING_USER}', '${ORGANIZATION}',
        '${ORGANIZATION_WALKTHROUGH}', '${ORGANIZATION_FLOOR}',
        '${ORGANIZATION_OBJECT}'
      );
      insert into public.audio_upload_reservations(
        recording_id, owner_id, organization_id, walkthrough_id, storage_path, status,
        reserved_bytes, expires_at
      ) values (
        '${ORGANIZATION_RECORDING}', '${DELETING_USER}', '${ORGANIZATION}',
        '${ORGANIZATION_WALKTHROUGH}', '${ORGANIZATION_OBJECT}', 'pending',
        1, now() + interval '1 hour'
      );
      insert into public.organizations(id, created_by)
      values (
        '14141414-1414-4414-8414-141414141414',
        '${SURVIVING_USER}'
      );
      insert into public.organization_members(
        id, organization_id, user_id, role, status
      ) values (
        '15151515-1515-4515-8515-151515151515',
        '14141414-1414-4414-8414-141414141414',
        '${SURVIVING_USER}', 'owner', 'active'
      );
    `);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    const remainingOrganizationOwners = await database.query<{ count: number }>(`
      select sum(remaining)::integer count
      from (
        select count(*) remaining from public.walkthroughs
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from public.audio_recordings
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from public.floors
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from public.floor_assets
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from public.audio_upload_reservations
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from public.walkthrough_storage_ledger
        where organization_id = '${ORGANIZATION}' and owner_id = '${DELETING_USER}'
        union all
        select count(*) from storage.objects object
        join public.walkthrough_storage_ledger ledger
          on ledger.bucket_id = object.bucket_id and ledger.object_name = object.name
        where ledger.organization_id = '${ORGANIZATION}'
          and object.owner_id = '${DELETING_USER}'
      ) owner_counts;
    `);
    expect(remainingOrganizationOwners.rows).toEqual([{ count: 0 }]);
    const preparedOrganizations = await database.query<{
      organization_id: string;
    }>(`
      select organization_id
      from private.account_deletion_organization_transfers
      where user_id = '${DELETING_USER}'
      order by organization_id;
    `);
    expect(preparedOrganizations.rows).toEqual([
      { organization_id: ORGANIZATION },
    ]);
    expect(
      await count(
        database,
        "private.account_deletion_organization_candidates",
        `user_id = '${DELETING_USER}'`,
      ),
    ).toBe(0);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${PERSONAL_WALKTHROUGH}' and owner_id = '${DELETING_USER}'`,
      ),
    ).toBe(1);

    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();
    await database.exec("set session authorization postgres");

    const organization = await database.query<{ created_by: string }>(`
      select created_by from public.organizations where id = '${ORGANIZATION}';
    `);
    expect(organization.rows).toEqual([{ created_by: SURVIVING_USER }]);
    const survivor = await database.query<{ role: string; status: string }>(`
      select role, status from public.organization_members
      where organization_id = '${ORGANIZATION}' and user_id = '${SURVIVING_USER}';
    `);
    expect(survivor.rows).toEqual([{ role: "owner", status: "active" }]);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${ORGANIZATION_WALKTHROUGH}'`,
      ),
    ).toBe(1);
    const transferredRows = await database.query<{
      table_name: string;
      owner_id: string;
    }>(`
      select 'walkthroughs' table_name, owner_id
      from public.walkthroughs where id = '${ORGANIZATION_WALKTHROUGH}'
      union all
      select 'floors', owner_id
      from public.floors where id = '${ORGANIZATION_FLOOR}'
      union all
      select 'floor_assets', owner_id
      from public.floor_assets where id = '${ORGANIZATION_ASSET}'
      union all
      select 'audio_recordings', owner_id
      from public.audio_recordings where id = '${ORGANIZATION_RECORDING}'
      order by table_name;
    `);
    expect(transferredRows.rows).toEqual([
      { table_name: "audio_recordings", owner_id: SURVIVING_USER },
      { table_name: "floor_assets", owner_id: SURVIVING_USER },
      { table_name: "floors", owner_id: SURVIVING_USER },
      { table_name: "walkthroughs", owner_id: SURVIVING_USER },
    ]);
    const reservation = await database.query<{ owner_id: string }>(`
      select owner_id from public.audio_upload_reservations
      where recording_id = '${ORGANIZATION_RECORDING}';
    `);
    expect(reservation.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    const ledger = await database.query<{ owner_id: string }>(`
      select owner_id from public.walkthrough_storage_ledger
      where object_name = '${ORGANIZATION_OBJECT}';
    `);
    expect(ledger.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    const storageObject = await database.query<{ owner_id: string }>(`
      select owner_id from storage.objects
      where name = '${ORGANIZATION_OBJECT}';
    `);
    expect(storageObject.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    expect(
      await count(
        database,
        "public.audio_recordings",
        `id = '${ORGANIZATION_RECORDING}'`,
      ),
    ).toBe(1);
  });

  it("prepares surviving organization ownership through the KAL-321 Storage reconciliation chain", async () => {
    const database = await createDatabase();
    await installKal321FloorAssetStorageReconciliation(database);
    await database.exec(`
      update public.organizations
      set created_by = '${DELETING_USER}'
      where id = '${ORGANIZATION}';
      update public.organization_members
      set role = case when user_id = '${DELETING_USER}' then 'owner' else 'admin' end;
      update public.walkthroughs
      set owner_id = '${DELETING_USER}'
      where id = '${ORGANIZATION_WALKTHROUGH}';
      insert into public.floors(
        id, owner_id, organization_id, walkthrough_id
      ) values (
        '${ORGANIZATION_FLOOR}', '${DELETING_USER}', '${ORGANIZATION}',
        '${ORGANIZATION_WALKTHROUGH}'
      );
      insert into public.floor_assets(
        id, owner_id, organization_id, walkthrough_id, floor_id, storage_path
      ) values (
        '${ORGANIZATION_ASSET}', '${DELETING_USER}', '${ORGANIZATION}',
        '${ORGANIZATION_WALKTHROUGH}', '${ORGANIZATION_FLOOR}',
        '${ORGANIZATION_OBJECT}'
      );
      update public.walkthrough_storage_ledger
      set owner_id = '${DELETING_USER}'
      where object_name = '${ORGANIZATION_OBJECT}';
      update storage.objects
      set owner_id = '${DELETING_USER}'
      where name = '${ORGANIZATION_OBJECT}';
    `);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);

    await expect(
      prepareAccountDeletion(database, DELETING_USER),
    ).rejects.toMatchObject({
      code: "42501",
      message: "account deletion is in progress",
    });
    await database.exec("rollback");
    await database.exec("set session authorization postgres");

    await database.exec(storageReconcileNoopMigrationSql);

    await expect(
      prepareAccountDeletion(database, DELETING_USER),
    ).rejects.toMatchObject({
      code: "42501",
      message: "account deletion is in progress",
    });
    await database.exec("rollback");
    await database.exec("set session authorization postgres");

    await database.exec(storageGeneratedColumnNoopMigrationSql);

    await expect(
      prepareAccountDeletion(database, DELETING_USER),
    ).resolves.toBeUndefined();

    await database.exec("set session authorization postgres");
    const transferred = await database.query<{ table_name: string; owner_id: string }>(`
      select 'floor_assets' table_name, owner_id::text owner_id
      from public.floor_assets where id = '${ORGANIZATION_ASSET}'
      union all
      select 'storage.objects', owner_id::text
      from storage.objects where name = '${ORGANIZATION_OBJECT}'
      order by table_name;
    `);
    expect(transferred.rows).toEqual([
      { table_name: "floor_assets", owner_id: SURVIVING_USER },
      { table_name: "storage.objects", owner_id: SURVIVING_USER },
    ]);
  });

  it("allows only exact Storage no-op reconciliation while deletion is pending", async () => {
    const database = await createDatabase();
    await installKal321FloorAssetStorageReconciliation(database);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(storageReconcileNoopMigrationSql);
    await database.exec(storageGeneratedColumnNoopMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set updated_at = updated_at
        where name = '${PERSONAL_OBJECT}';
      `),
    ).resolves.toBeDefined();

    await expect(
      database.exec(`
        update storage.objects
        set metadata = '{"qa": true}'::jsonb
        where name = '${PERSONAL_OBJECT}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set name = name || '.changed'
        where name = '${PERSONAL_OBJECT}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set owner_id = '${DELETING_USER}'
        where name = '${ORGANIZATION_OBJECT}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        insert into storage.objects(bucket_id, name, owner_id)
        values (
          'walkthrough-assets', '${DELETING_USER}/signed-after-prepare.pdf',
          '${DELETING_USER}'
        );
      `),
    ).rejects.toThrow("account deletion is in progress");
  });

  it("cascades a prepared Auth deletion through a pending upload scaffold", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(storageReconcileNoopMigrationSql);
    await insertPendingScaffold(database);
    await prepareAccountDeletion(database, DELETING_USER);

    await expect(
      deleteAuthUser(database, DELETING_USER),
    ).rejects.toMatchObject({
      code: "42501",
      message: "pending upload scaffold is server-managed",
    });
    await database.exec("rollback");
    await database.exec("set session authorization postgres");

    await database.exec(pendingScaffoldAuthCascadeMigrationSql);
    await expect(
      deleteAuthUser(database, DELETING_USER),
    ).resolves.toBeDefined();
    expect(await count(database, "auth.users", `id = '${DELETING_USER}'`)).toBe(0);
    expect(
      await count(
        database,
        "private.walkthrough_upload_scaffolds",
        `walkthrough_id = '${PERSONAL_WALKTHROUGH}'`,
      ),
    ).toBe(0);
  });

  it("keeps unprepared pending-scaffold Auth deletes blocked", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(storageReconcileNoopMigrationSql);
    await database.exec(pendingScaffoldAuthCascadeMigrationSql);
    await insertPendingScaffold(database);

    await expect(
      deleteAuthUser(database, DELETING_USER),
    ).rejects.toThrow("account deletion requires prepared server orchestration");
    await database.exec("rollback");
    await database.exec("set session authorization postgres");

    await prepareAccountDeletion(database, DELETING_USER);
    await expectDirectPendingDeletesBlocked(database);
    expect(pendingScaffoldAuthCascadeMigrationSql).not.toMatch(
      /session_user\s*=\s*'supabase_auth_admin'/i,
    );
  });

  it("restores strict pending-scaffold guards on rollback and re-forward", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(storageReconcileNoopMigrationSql);
    await database.exec(pendingScaffoldAuthCascadeMigrationSql);
    await insertPendingScaffold(database);
    await prepareAccountDeletion(database, DELETING_USER);

    await database.exec(rollbackPendingScaffoldAuthCascadeSql);
    await expectDirectPendingDeletesBlocked(database);
    await expect(
      deleteAuthUser(database, DELETING_USER),
    ).rejects.toThrow("pending upload scaffold is server-managed");
    await database.exec("rollback");
    await database.exec("set session authorization postgres");

    await database.exec(restoreAccountDeletionSql);
    await expectDirectPendingDeletesBlocked(database);
    await expect(
      deleteAuthUser(database, DELETING_USER),
    ).resolves.toBeDefined();
  });

  it("rolls the generated-column Storage no-op back and restores it after re-forward", async () => {
    const database = await createDatabase();
    await installKal321FloorAssetStorageReconciliation(database);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(storageReconcileNoopMigrationSql);
    await database.exec(storageGeneratedColumnNoopMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await database.exec(rollbackStorageGeneratedColumnNoopSql);
    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set updated_at = updated_at
        where name = '${PERSONAL_OBJECT}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await database.exec(storageGeneratedColumnNoopMigrationSql);
    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set updated_at = updated_at
        where name = '${PERSONAL_OBJECT}';
      `),
    ).resolves.toBeDefined();
    await database.exec("set session authorization postgres");
    await database.exec(rollbackStorageGeneratedColumnNoopSql);

    await database.exec(restoreAccountDeletionSql);
    await expect(
      database.exec(`
        set session authorization service_role;
        update storage.objects
        set updated_at = updated_at
        where name = '${PERSONAL_OBJECT}';
      `),
    ).resolves.toBeDefined();

    await expect(
      database.exec(`
        update storage.objects
        set metadata = '{"qa": true}'::jsonb
        where name = '${PERSONAL_OBJECT}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        insert into storage.objects(bucket_id, name, owner_id)
        values (
          'walkthrough-assets', '${DELETING_USER}/restored-fence.pdf',
          '${DELETING_USER}'
        );
      `),
    ).rejects.toThrow("account deletion is in progress");
  });

  it("fails closed when shared organization content appears after preparation", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    const lateWalkthrough = "16161616-1616-4616-8616-161616161616";
    await database.exec(`
      insert into public.walkthroughs(id, owner_id, organization_id, client_id)
      values (
        '${lateWalkthrough}', '${DELETING_USER}', '${ORGANIZATION}',
        'late-shared-write'
      );
    `);

    await expect(deleteAuthUser(database, DELETING_USER)).rejects.toThrow(
      /shared organization ownership changed after preparation/i,
    );
    expect(await count(database, "auth.users", `id = '${DELETING_USER}'`)).toBe(1);
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${lateWalkthrough}' and owner_id = '${DELETING_USER}'`,
      ),
    ).toBe(1);

    await prepareAccountDeletion(database, DELETING_USER);
    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();
    expect(
      await count(
        database,
        "public.walkthroughs",
        `id = '${lateWalkthrough}' and owner_id = '${SURVIVING_USER}'`,
      ),
    ).toBe(1);
  });

  it("fails closed when a survivor organization appears after preparation", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    const lateOrganization = "17171717-1717-4717-8717-171717171717";
    await database.exec(`
      insert into public.organizations(id, created_by)
      values ('${lateOrganization}', '${DELETING_USER}');
      insert into public.organization_members(
        id, organization_id, user_id, role, status
      ) values
        ('18181818-1818-4818-8818-181818181818', '${lateOrganization}',
         '${DELETING_USER}', 'owner', 'active'),
        ('19191919-1919-4919-8919-191919191919', '${lateOrganization}',
         '${SURVIVING_USER}', 'admin', 'active');
    `);

    await expect(deleteAuthUser(database, DELETING_USER)).rejects.toThrow(
      /shared organization ownership changed after preparation/i,
    );
    expect(
      await count(
        database,
        "public.organizations",
        `id = '${lateOrganization}' and created_by = '${DELETING_USER}'`,
      ),
    ).toBe(1);

    await prepareAccountDeletion(database, DELETING_USER);
    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();
    expect(
      await count(
        database,
        "public.organizations",
        `id = '${lateOrganization}' and created_by = '${SURVIVING_USER}'`,
      ),
    ).toBe(1);
  });

  it("fails closed when the prepared successor is no longer active", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await database.exec(`
      update public.organization_members
      set status = 'removed'
      where organization_id = '${ORGANIZATION}'
        and user_id = '${SURVIVING_USER}';
    `);

    await expect(deleteAuthUser(database, DELETING_USER)).rejects.toThrow(
      /shared organization ownership changed after preparation/i,
    );
    expect(await count(database, "auth.users", `id = '${DELETING_USER}'`)).toBe(1);
    expect(
      await count(
        database,
        "public.organizations",
        `id = '${ORGANIZATION}' and created_by = '${SURVIVING_USER}'`,
      ),
    ).toBe(1);
  });

  it("deletes a creator-only organization when no active survivor exists", async () => {
    const database = await createDatabase();
    await database.exec(`
      insert into public.organizations(id, created_by)
      values ('${LONE_ORGANIZATION}', '${DELETING_USER}');
      insert into public.organization_members(
        id, organization_id, user_id, role, status
      ) values (
        '${LONE_MEMBER}', '${LONE_ORGANIZATION}', '${DELETING_USER}',
        'owner', 'active'
      );
    `);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();

    expect(
      await count(
        database,
        "public.organizations",
        `id = '${LONE_ORGANIZATION}'`,
      ),
    ).toBe(0);
  });

  it("prepares an exact Storage-owner manifest without selecting survivor-owned organization assets", async () => {
    const database = await createDatabase();
    await insertCollaboratorAudio(database);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(`
      set session authorization authenticated;
      select set_config('request.jwt.claim.sub', '${DELETING_USER}', false);
    `);
    const activeBefore = await database.query<{ active: boolean }>(`
      select private.current_user_account_is_active() active;
    `);
    expect(activeBefore.rows).toEqual([{ active: true }]);
    await database.exec("set session authorization service_role");

    const manifest = await database.query<{
      bucket_id: string;
      object_name: string;
    }>(`
      select * from public.prepare_account_deletion('${DELETING_USER}');
    `);
    expect(manifest.rows).toEqual([
      { bucket_id: "walkthrough-assets", object_name: PERSONAL_OBJECT },
    ]);
    expect(
      manifest.rows.some((object) => object.object_name === SURVIVOR_OWNED_OBJECT),
    ).toBe(false);

    await database.exec(`
      set session authorization authenticated;
      select set_config('request.jwt.claim.sub', '${DELETING_USER}', false);
    `);
    const activeAfter = await database.query<{ active: boolean }>(`
      select private.current_user_account_is_active() active;
    `);
    expect(activeAfter.rows).toEqual([{ active: false }]);
    await expect(
      database.query(
        `select * from public.prepare_account_deletion('${DELETING_USER}')`,
      ),
    ).rejects.toThrow(/permission denied/);

    await database.exec("set session authorization postgres");
    const request = await database.query<{ requested: boolean }>(`
      select exists(
        select 1 from private.account_deletion_requests
        where user_id = '${DELETING_USER}'
      ) requested;
    `);
    expect(request.rows).toEqual([{ requested: true }]);
    expect(orchestrationMigrationSql).not.toMatch(/delete\s+from\s+storage\.objects/i);
    expect(orchestrationMigrationSql).not.toMatch(
      /drop policy if exists walkthrough_assets_(?:owner_insert|collaborator_update)/i,
    );
    expect(restoreAccountDeletionSql).not.toMatch(
      /drop policy if exists walkthrough_assets_(?:owner_insert|collaborator_update)/i,
    );
  });

  it("blocks privileged Storage writes owned by the deleting user after preparation", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await expect(
      database.exec(`
        set session authorization service_role;
        insert into storage.objects(bucket_id, name, owner_id)
        values (
          'walkthrough-assets',
          '${DELETING_USER}/signed-after-prepare.pdf',
          '${DELETING_USER}'
        );
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec(`
      rollback;
      set session authorization service_role;
      delete from storage.objects where owner_id = '${DELETING_USER}';
    `);

    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();
    await database.exec(`
      set session authorization service_role;
      select public.complete_account_deletion('${DELETING_USER}');
    `);
    await expect(
      database.exec(`
        insert into storage.objects(bucket_id, name, owner_id)
        values (
          'walkthrough-assets',
          '${DELETING_USER}/signed-after-delete.pdf',
          '${DELETING_USER}'
        );
      `),
    ).rejects.toThrow("account deletion is in progress");
  });

  it("freezes signed-audio reservation writes while account deletion is pending", async () => {
    const database = await createDatabase();
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await prepareAccountDeletion(database, DELETING_USER);

    await expect(
      database.exec(`
        set session authorization service_role;
        insert into public.audio_upload_reservations(
          recording_id, owner_id, walkthrough_id, storage_path, status,
          reserved_bytes, expires_at
        ) values (
          '12121212-1212-4212-8212-121212121212', '${DELETING_USER}',
          '${PERSONAL_WALKTHROUGH}', '${DELETING_USER}/staging/new.m4a',
          'pending', 1, now() + interval '1 hour'
        );
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        update public.audio_upload_reservations
        set status = 'pending'
        where recording_id = '${PERSONAL_RECORDING}';
      `),
    ).rejects.toThrow("account deletion is in progress");
    await database.exec("rollback");

    await expect(
      database.exec(`
        set session authorization service_role;
        insert into public.audio_upload_reservations(
          recording_id, owner_id, organization_id, walkthrough_id,
          storage_path, status, reserved_bytes, expires_at
        ) values (
          '13131313-1313-4313-8313-131313131313', '${SURVIVING_USER}',
          '${ORGANIZATION}', '${ORGANIZATION_WALKTHROUGH}',
          '${SURVIVING_USER}/staging/new.m4a', 'pending', 1,
          now() + interval '1 hour'
        );
      `),
    ).resolves.toBeDefined();
  });

  it("fails closed unless both protected triggers retain their exact functions and event contracts", async () => {
    const disabled = await createDatabase();
    await disabled.exec(migrationSql);
    await disabled.exec(`
      alter table public.audio_recordings
      disable trigger protect_audio_recording_deletion_fields;
    `);
    await expect(disabled.exec(orchestrationMigrationSql)).rejects.toThrow(
      "KAL-321 protected deletion trigger contract is required",
    );
    await disabled.exec("rollback");

    const wrongFunction = await createDatabase();
    await wrongFunction.exec(migrationSql);
    await wrongFunction.exec(`
      drop trigger protect_walkthrough_deletion_fields on public.walkthroughs;
      create trigger protect_walkthrough_deletion_fields
        before update or delete on public.walkthroughs
        for each row execute function private.capture_delete_trigger_context();
    `);
    await expect(wrongFunction.exec(orchestrationMigrationSql)).rejects.toThrow(
      "KAL-321 protected deletion trigger contract is required",
    );
    await wrongFunction.exec("rollback");

    const wrongEvents = await createDatabase();
    await wrongEvents.exec(migrationSql);
    await wrongEvents.exec(`
      drop trigger protect_audio_recording_deletion_fields on public.audio_recordings;
      create trigger protect_audio_recording_deletion_fields
        before delete on public.audio_recordings
        for each row execute function private.protect_audio_recording_deletion_fields();
    `);
    await expect(wrongEvents.exec(orchestrationMigrationSql)).rejects.toThrow(
      "KAL-321 protected deletion trigger contract is required",
    );
    await wrongEvents.exec("rollback");
  });

  it("restores the account-deletion boundary after KAL-355 rollback and re-forward", async () => {
    const database = await createDatabase();
    await insertCollaboratorAudio(database);
    await database.exec(migrationSql);
    await database.exec(orchestrationMigrationSql);
    await database.exec(`
      drop trigger protect_walkthrough_deletion_fields on public.walkthroughs;
      drop trigger protect_audio_recording_deletion_fields on public.audio_recordings;
      drop function private.protect_walkthrough_deletion_fields();
      drop function private.protect_audio_recording_deletion_fields();

      create function private.protect_walkthrough_deletion_fields()
      returns trigger language plpgsql security definer
      set search_path = pg_catalog, pg_temp as $$
      begin
        if tg_op = 'DELETE' then
          raise exception 'walkthrough deletion requires trusted server scheduling';
        end if;
        return new;
      end;
      $$;
      create trigger protect_walkthrough_deletion_fields
        before update or delete on public.walkthroughs
        for each row execute function private.protect_walkthrough_deletion_fields();

      create function private.protect_audio_recording_deletion_fields()
      returns trigger language plpgsql security definer
      set search_path = pg_catalog, pg_temp as $$
      begin
        if tg_op = 'DELETE' then
          raise exception 'audio recording deletion requires trusted server scheduling';
        end if;
        return new;
      end;
      $$;
      create trigger protect_audio_recording_deletion_fields
        before insert or update or delete on public.audio_recordings
        for each row execute function private.protect_audio_recording_deletion_fields();

    `);

    await database.exec(restoreAccountDeletionSql);
    await prepareAccountDeletion(database, DELETING_USER);
    await expect(deleteAuthUser(database, DELETING_USER)).resolves.toBeDefined();
    await database.exec("set session authorization postgres");

    const recording = await database.query<{ owner_id: string }>(`
      select owner_id from public.audio_recordings
      where id = '${COLLABORATOR_RECORDING}';
    `);
    expect(recording.rows).toEqual([{ owner_id: SURVIVING_USER }]);
    const storagePolicies = await database.query<{
      policy_name: string;
      permissive: boolean;
      definition: string;
    }>(`
      select policy.polname policy_name, policy.polpermissive permissive,
        pg_get_expr(policy.polwithcheck, policy.polrelid) definition
      from pg_policy policy
      where policy.polrelid = 'storage.objects'::regclass
        and policy.polname in (
          'walkthrough_assets_owner_insert',
          'walkthrough_assets_collaborator_update',
          'account_deletion_active_insert',
          'account_deletion_active_update'
        )
      order by policy.polname;
    `);
    expect(storagePolicies.rows).toEqual([
      {
        policy_name: "account_deletion_active_insert",
        permissive: false,
        definition: expect.stringContaining("current_user_account_is_active"),
      },
      {
        policy_name: "account_deletion_active_update",
        permissive: false,
        definition: expect.stringContaining("current_user_account_is_active"),
      },
      {
        policy_name: "walkthrough_assets_collaborator_update",
        permissive: true,
        definition: expect.stringContaining("finalized-preview.locked"),
      },
      {
        policy_name: "walkthrough_assets_owner_insert",
        permissive: true,
        definition: expect.stringContaining("finalized-preview.locked"),
      },
    ]);
  });
});

async function createDatabase() {
  const database = preparedDatabase ?? new PGlite();
  if (!preparedDatabase) databases.push(database);
  preparedDatabase = undefined;
  await database.exec(BASELINE_SQL);
  await database.exec(seedSql());
  await installKal187PendingScaffoldGuards(database);
  return database;
}

async function deleteAuthUser(database: PGlite, userId: string) {
  return database.exec(`
    set session authorization supabase_auth_admin;
    delete from auth.users where id = '${userId}';
  `);
}

async function count(database: PGlite, table: string, predicate: string) {
  await database.exec("set session authorization postgres");
  const result = await database.query<{ count: number }>(
    `select count(*)::integer count from ${table} where ${predicate}`,
  );
  return result.rows[0]?.count;
}

async function prepareAccountDeletion(database: PGlite, userId: string) {
  await database.exec("set session authorization service_role");
  await database.query(`select * from public.prepare_account_deletion('${userId}')`);
  await database.exec("set session authorization postgres");
}

async function insertCollaboratorAudio(database: PGlite) {
  await database.exec(`
    insert into public.audio_recordings(
      id, owner_id, organization_id, walkthrough_id, client_id
    ) values (
      '${COLLABORATOR_RECORDING}', '${DELETING_USER}', '${ORGANIZATION}',
      '${ORGANIZATION_WALKTHROUGH}', 'collaborator-audio'
    );
    insert into public.walkthrough_storage_ledger(
      bucket_id, object_name, owner_id, organization_id, walkthrough_id,
      workspace_kind, workspace_id, present
    ) values (
      'walkthrough-assets', '${COLLABORATOR_OBJECT}', '${DELETING_USER}',
      '${ORGANIZATION}', '${ORGANIZATION_WALKTHROUGH}', 'organization',
      '${ORGANIZATION}', true
    );
    insert into storage.objects(bucket_id, name, owner_id) values
      ('walkthrough-assets', '${COLLABORATOR_OBJECT}', '${DELETING_USER}'),
      ('walkthrough-assets', '${SURVIVOR_OWNED_OBJECT}', '${SURVIVING_USER}');
  `);
}

async function installKal321FloorAssetStorageReconciliation(database: PGlite) {
  await database.exec(`
    alter table storage.objects
      add column updated_at timestamptz not null default now(),
      add column metadata jsonb not null default '{}'::jsonb;
    ${migrationSection(
      audioUploadMigrationSql,
      "create or replace function private.refresh_walkthrough_storage_ledger_object(",
      "drop trigger if exists reconcile_audio_upload_reservation_storage_reference",
    )}
    ${migrationSection(
      audioUploadMigrationSql,
      "drop trigger if exists reconcile_floor_asset_storage_reference",
      "drop trigger if exists reconcile_media_asset_storage_reference",
    )}
  `);
}

async function installKal187PendingScaffoldGuards(database: PGlite) {
  await database.exec(`
    ${migrationSection(
      kal187MigrationSql,
      "create table if not exists private.walkthrough_upload_scaffolds (",
      "-- A pending upload is not yet workspace content.",
    )}
    ${migrationSection(
      kal187MigrationSql,
      "create or replace function private.protect_pending_upload_scaffold_delete()",
      "-- The metadata rows and private proof are born in one transaction.",
    )}
    ${migrationSection(
      kal187MigrationSql,
      "create or replace function private.enforce_pending_walkthrough_scaffold()",
      "create or replace function private.enforce_pending_sync_scaffold()",
    )}
  `);
}

async function insertPendingScaffold(database: PGlite) {
  await database.exec(`
    insert into public.floors(
      id, owner_id, walkthrough_id
    ) values (
      '${PENDING_FLOOR}', '${DELETING_USER}', '${PERSONAL_WALKTHROUGH}'
    );
    insert into public.floor_assets(
      id, owner_id, walkthrough_id, floor_id, storage_path
    ) values (
      '${PENDING_ASSET}', '${DELETING_USER}', '${PERSONAL_WALKTHROUGH}',
      '${PENDING_FLOOR}', '${DELETING_USER}/pending-upload.pdf'
    );
    insert into private.walkthrough_upload_scaffolds(
      walkthrough_id, floor_id, asset_id, actor_id, storage_path, status
    ) values (
      '${PERSONAL_WALKTHROUGH}', '${PENDING_FLOOR}', '${PENDING_ASSET}',
      '${DELETING_USER}', '${DELETING_USER}/pending-upload.pdf', 'pending'
    );
  `);
}

async function expectDirectPendingDeletesBlocked(database: PGlite) {
  await database.exec(`
    set session authorization postgres;
    alter role supabase_auth_admin bypassrls;
    grant usage on schema private to supabase_auth_admin;
    grant select, delete on public.walkthroughs,
      private.walkthrough_upload_scaffolds to supabase_auth_admin;
  `);
  await expect(
    database.exec(`
      set session authorization supabase_auth_admin;
      delete from public.walkthroughs
      where id = '${PERSONAL_WALKTHROUGH}';
    `),
  ).rejects.toThrow("pending upload scaffold is server-managed");
  await database.exec("rollback");

  await expect(
    database.exec(`
      set session authorization supabase_auth_admin;
      delete from private.walkthrough_upload_scaffolds
      where walkthrough_id = '${PERSONAL_WALKTHROUGH}';
    `),
  ).rejects.toThrow("pending upload scaffold is server-managed");
  await database.exec("rollback");
  await database.exec("set session authorization postgres");
}

function migrationSection(sql: string, start: string, end: string) {
  const startIndex = sql.indexOf(start);
  const endIndex = sql.indexOf(end, startIndex);
  if (startIndex < 0 || endIndex < 0) {
    throw new Error(`Missing migration section: ${start}`);
  }
  return sql.slice(startIndex, endIndex);
}

function seedSql() {
  return `
    insert into auth.users(id) values ('${DELETING_USER}'), ('${SURVIVING_USER}');
    insert into public.organizations(id, created_by)
    values ('${ORGANIZATION}', '${SURVIVING_USER}');
    insert into public.organization_members(
      id, organization_id, user_id, role, status
    ) values
      ('${DELETING_MEMBER}', '${ORGANIZATION}', '${DELETING_USER}', 'member', 'active'),
      ('${SURVIVING_MEMBER}', '${ORGANIZATION}', '${SURVIVING_USER}', 'owner', 'active');
    insert into public.walkthroughs(id, owner_id, organization_id, client_id)
    values
      ('${PERSONAL_WALKTHROUGH}', '${DELETING_USER}', null, 'personal'),
      ('${ORGANIZATION_WALKTHROUGH}', '${SURVIVING_USER}', '${ORGANIZATION}', 'organization');
    insert into public.audio_recordings(
      id, owner_id, organization_id, walkthrough_id, client_id
    ) values
      ('${PERSONAL_RECORDING}', '${DELETING_USER}', null, '${PERSONAL_WALKTHROUGH}', 'personal-audio'),
      ('${ORGANIZATION_RECORDING}', '${SURVIVING_USER}', '${ORGANIZATION}', '${ORGANIZATION_WALKTHROUGH}', 'organization-audio');
    insert into public.walkthrough_storage_ledger(
      bucket_id, object_name, owner_id, organization_id, walkthrough_id,
      workspace_kind, workspace_id, present
    ) values
      ('walkthrough-assets', '${PERSONAL_OBJECT}', '${DELETING_USER}', null,
       '${PERSONAL_WALKTHROUGH}', 'personal', '${DELETING_USER}', true),
      ('walkthrough-assets', '${ORGANIZATION_OBJECT}', '${SURVIVING_USER}', '${ORGANIZATION}',
       '${ORGANIZATION_WALKTHROUGH}', 'organization', '${ORGANIZATION}', true);
    insert into storage.objects(bucket_id, name, owner_id) values
      ('walkthrough-assets', '${PERSONAL_OBJECT}', '${DELETING_USER}'),
      ('walkthrough-assets', '${ORGANIZATION_OBJECT}', '${SURVIVING_USER}');
    insert into public.audio_upload_reservations(
      recording_id, owner_id, walkthrough_id, storage_path, status,
      reserved_bytes, expires_at
    ) values (
      '${PERSONAL_RECORDING}', '${DELETING_USER}', '${PERSONAL_WALKTHROUGH}',
      '${PERSONAL_OBJECT}', 'finalizing', 104857600, now() + interval '1 hour'
    );
  `;
}

const BASELINE_SQL = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;
  create schema auth;
  create schema private;
  create schema storage;

  create table private.delete_trigger_context(
    table_name text not null,
    function_user text not null,
    session_user_name text not null,
    trigger_depth integer not null,
    owner_exists boolean not null,
    walkthrough_exists boolean
  );

  create table auth.users(id uuid primary key);
  grant select, delete on auth.users to supabase_auth_admin;

  create or replace function auth.jwt()
  returns jsonb
  language sql
  stable
  as $$ select jsonb_build_object('role', session_user::text) $$;

  create or replace function auth.uid()
  returns uuid
  language sql
  stable
  as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  create or replace function storage.foldername(path text)
  returns text[]
  language sql
  immutable
  as $$ select string_to_array(path, '/') $$;

  create table public.organizations(
    id uuid primary key,
    created_by uuid not null references auth.users(id) on delete cascade,
    updated_at timestamptz not null default now()
  );
  create table public.organization_members(
    id uuid primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role text not null check (role in ('owner', 'admin', 'member')),
    status text not null check (status in ('active', 'removed')),
    joined_at timestamptz default now(),
    updated_at timestamptz not null default now(),
    unique (organization_id, user_id)
  );
  create table public.organization_invites(
    id uuid primary key,
    organization_id uuid not null references public.organizations(id) on delete cascade,
    invited_by uuid not null references auth.users(id) on delete cascade
  );
  create table storage.objects(
    id uuid primary key default gen_random_uuid(),
    bucket_id text not null,
    name text not null,
    owner_id text,
    path_tokens text[] generated always as (
      string_to_array(name, '/')
    ) stored,
    unique(bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create policy walkthrough_assets_owner_insert on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'walkthrough-assets'
      and name <> 'finalized-preview.locked'
    );
  create policy walkthrough_assets_collaborator_update on storage.objects
    for update to authenticated
    using (
      bucket_id = 'walkthrough-assets'
      and name <> 'finalized-preview.locked'
    )
    with check (
      bucket_id = 'walkthrough-assets'
      and name <> 'finalized-preview.locked'
    );
  create table public.walkthroughs(
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    client_id text not null,
    deleted_at timestamptz
  );
  create table public.audio_recordings(
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
    client_id text not null,
    version integer not null default 1,
    storage_path text,
    duration_ms integer,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    deleted_at timestamptz
  );
  create table public.floors(
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade
  );
  create table public.floor_assets(
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete cascade,
    organization_id uuid references public.organizations(id) on delete set null,
    walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
    floor_id uuid not null references public.floors(id) on delete cascade,
    storage_path text
  );
  create table public.walkthrough_deletion_tombstones(
    walkthrough_id uuid primary key,
    owner_id uuid not null,
    organization_id uuid,
    object_names text[] not null default array[]::text[],
    purge_after timestamptz not null,
    status text not null,
    purge_claim_id uuid,
    purge_lease_expires_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create table public.walkthrough_storage_ledger(
    bucket_id text not null,
    object_name text not null,
    owner_id uuid,
    organization_id uuid,
    walkthrough_id uuid,
    workspace_kind text not null,
    workspace_id uuid,
    present boolean not null,
    updated_at timestamptz not null default now(),
    primary key (bucket_id, object_name)
  );
  create table public.audio_upload_reservations(
    recording_id uuid primary key,
    owner_id uuid not null,
    organization_id uuid references public.organizations(id) on delete cascade,
    walkthrough_id uuid not null,
    storage_path text not null,
    status text not null,
    reserved_bytes bigint not null,
    expires_at timestamptz not null,
    finalization_claim_id uuid,
    finalization_lease_expires_at timestamptz,
    updated_at timestamptz not null default now()
  );

  grant usage on schema auth to supabase_auth_admin;
  grant usage on schema public, storage, private
    to authenticated, service_role, supabase_auth_admin;
  grant select, insert, update, delete on storage.objects to service_role;
  grant select, delete on public.walkthroughs, public.audio_recordings to service_role;
  grant select, insert, update, delete on public.audio_upload_reservations
    to service_role;
  grant select, delete on public.walkthroughs, public.audio_recordings to authenticated;

  create or replace function private.is_trusted_audio_server_request()
  returns boolean
  language sql
  stable
  security definer
  set search_path = pg_catalog, public, pg_temp
  as $$
    select coalesce((select auth.jwt() ->> 'role'), '') = 'service_role'
      or session_user in ('postgres', 'supabase_admin');
  $$;

  create or replace function private.is_valid_audio_recording_storage_path(
    p_storage_path text,
    p_recording_id uuid,
    p_owner_id uuid,
    p_walkthrough_id uuid
  )
  returns boolean
  language sql
  immutable
  as $$ select true $$;

  create or replace function private.current_user_can_write_walkthrough_storage_object(
    p_name text
  ) returns boolean
  language sql
  stable
  as $$ select true $$;

  create or replace function private.current_user_can_write_unreferenced_storage_object(
    p_name text
  ) returns boolean
  language sql
  stable
  as $$ select true $$;

  create or replace function private.protect_walkthrough_deletion_fields()
  returns trigger
  language plpgsql
  security definer
  set search_path = pg_catalog, public, private, pg_temp
  as $$
  begin
    if private.is_trusted_audio_server_request() then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    if tg_op = 'DELETE' then
      raise exception 'walkthrough deletion requires trusted server scheduling'
        using errcode = '42501';
    end if;
    return new;
  end;
  $$;

  create or replace function private.protect_audio_recording_deletion_fields()
  returns trigger
  language plpgsql
  security definer
  set search_path = pg_catalog, public, private, pg_temp
  as $$
  begin
    if private.is_trusted_audio_server_request() then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    if tg_op = 'DELETE' then
      raise exception 'audio recording deletion requires trusted server scheduling'
        using errcode = '42501';
    end if;
    return new;
  end;
  $$;

  create or replace function private.capture_delete_trigger_context()
  returns trigger
  language plpgsql
  security definer
  set search_path = pg_catalog, auth, public, private, pg_temp
  as $$
  declare
    v_walkthrough_id uuid := nullif(to_jsonb(old) ->> 'walkthrough_id', '')::uuid;
  begin
    insert into private.delete_trigger_context(
      table_name, function_user, session_user_name, trigger_depth,
      owner_exists, walkthrough_exists
    ) values (
      tg_table_name,
      current_user,
      session_user,
      pg_trigger_depth(),
      exists(select 1 from auth.users auth_user where auth_user.id = old.owner_id),
      case when v_walkthrough_id is null then null else exists(
        select 1 from public.walkthroughs walkthrough
        where walkthrough.id = v_walkthrough_id
      ) end
    );
    return old;
  end;
  $$;

  revoke all on function private.is_trusted_audio_server_request()
    from public, anon, authenticated;
  revoke all on function private.protect_walkthrough_deletion_fields()
    from public, anon, authenticated;
  revoke all on function private.protect_audio_recording_deletion_fields()
    from public, anon, authenticated;

  create trigger protect_walkthrough_deletion_fields
    before update or delete on public.walkthroughs
    for each row execute function private.protect_walkthrough_deletion_fields();
  create trigger protect_audio_recording_deletion_fields
    before insert or update or delete on public.audio_recordings
    for each row execute function private.protect_audio_recording_deletion_fields();
  create trigger capture_delete_context
    before delete on public.walkthroughs
    for each row execute function private.capture_delete_trigger_context();
  create trigger capture_delete_context
    before delete on public.audio_recordings
    for each row execute function private.capture_delete_trigger_context();
`;

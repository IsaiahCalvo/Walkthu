import { afterEach, describe, expect, it } from "vitest";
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

const DELETING_USER = "11111111-1111-4111-8111-111111111111";
const SURVIVING_USER = "22222222-2222-4222-8222-222222222222";
const PERSONAL_WALKTHROUGH = "33333333-3333-4333-8333-333333333333";
const PERSONAL_RECORDING = "44444444-4444-4444-8444-444444444444";
const ORGANIZATION = "55555555-5555-4555-8555-555555555555";
const ORGANIZATION_WALKTHROUGH = "66666666-6666-4666-8666-666666666666";
const ORGANIZATION_RECORDING = "77777777-7777-4777-8777-777777777777";
const PERSONAL_OBJECT = `${DELETING_USER}/walkthroughs/${PERSONAL_WALKTHROUGH}/recordings/${PERSONAL_RECORDING}.m4a`;
const ORGANIZATION_OBJECT = `${SURVIVING_USER}/walkthroughs/${ORGANIZATION_WALKTHROUGH}/recordings/${ORGANIZATION_RECORDING}.m4a`;

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-362 Supabase Auth account deletion cascade", () => {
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
  });
});

async function createDatabase() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(BASELINE_SQL);
  await database.exec(seedSql());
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

function seedSql() {
  return `
    insert into auth.users(id) values ('${DELETING_USER}'), ('${SURVIVING_USER}');
    insert into public.organizations(id, created_by)
    values ('${ORGANIZATION}', '${SURVIVING_USER}');
    insert into public.organization_members(organization_id, user_id)
    values ('${ORGANIZATION}', '${DELETING_USER}'), ('${ORGANIZATION}', '${SURVIVING_USER}');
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

  create table public.organizations(
    id uuid primary key,
    created_by uuid not null references auth.users(id) on delete cascade
  );
  create table public.organization_members(
    organization_id uuid not null references public.organizations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    primary key (organization_id, user_id)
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
    primary key (bucket_id, object_name)
  );
  create table public.audio_upload_reservations(
    recording_id uuid primary key,
    owner_id uuid not null,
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
  grant usage on schema public to authenticated, service_role, supabase_auth_admin;
  grant select, delete on public.walkthroughs, public.audio_recordings to service_role;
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

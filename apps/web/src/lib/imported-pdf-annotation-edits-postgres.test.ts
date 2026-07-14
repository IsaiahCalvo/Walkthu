import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260714115000_imported_pdf_annotation_edit_contract.sql",
  ),
  "utf8",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "33333333-3333-4333-8333-333333333333";
const ORG = "44444444-4444-4444-8444-444444444444";
const WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const FLOOR = "66666666-6666-4666-8666-666666666666";
const ASSET = "77777777-7777-4777-8777-777777777777";
const OTHER_ASSET = "88888888-8888-4888-8888-888888888888";
const MUTATION_ONE = "99999999-9999-4999-8999-999999999999";
const MUTATION_TWO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("imported PDF annotation edit database contract", () => {
  it("commits an exact asset-scoped batch and makes retries idempotent", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);

    const first = await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0, { leftPct: 0.1 })],
    });
    expect(first).toEqual([
      expect.objectContaining({
        status: "committed",
        source_id: "ink-1",
        revision: 1,
        asset_id: ASSET,
        source_asset_id: ASSET,
      }),
    ]);

    const retry = await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0, { leftPct: 0.1 })],
    });
    expect(retry).toEqual([
      expect.objectContaining({
        status: "idempotent",
        source_id: "ink-1",
        revision: 1,
      }),
    ]);

    const stored = await one<{ count: number; revision: number }>(
      database,
      `select count(*)::integer count, min(revision)::integer revision
       from public.imported_pdf_annotation_edits`,
    );
    expect(stored).toEqual({ count: 1, revision: 1 });
    const indexes = await database.query<{ indexname: string }>(`
      select indexname
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'imported_pdf_annotation_edits'
    `);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        "imported_pdf_annotation_edits_owner_idx",
        "imported_pdf_annotation_edits_organization_idx",
      ]),
    );
    const triggers = await database.query<{ trigger_name: string }>(`
      select trigger.tgname trigger_name
      from pg_trigger trigger
      join pg_class relation on relation.oid = trigger.tgrelid
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relname = 'imported_pdf_annotation_edits'
        and not trigger.tgisinternal
    `);
    expect(triggers.rows).toEqual([]);
  });

  it("rejects a stale member batch atomically and preserves every row", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0), proposal("ink-2", 0)],
    });

    const conflict = await commit(database, {
      mutationId: MUTATION_TWO,
      edits: [
        proposal("ink-1", 1, { leftPct: 0.2 }),
        proposal("ink-2", 0, { leftPct: 0.3 }),
      ],
    });
    expect(conflict.every((row) => row.status === "conflict")).toBe(true);

    const state = await database.query<{
      source_annotation_id: string;
      left_pct: number;
      revision: number;
    }>(`
      select source_annotation_id, left_pct::double precision, revision
      from public.imported_pdf_annotation_edits
      order by source_annotation_id
    `);
    expect(state.rows).toEqual([
      { source_annotation_id: "ink-1", left_pct: 0.05, revision: 1 },
      { source_annotation_id: "ink-2", left_pct: 0.05, revision: 1 },
    ]);
  });

  it("denies outsiders, mismatched assets, invalid rotations, and direct DML", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OUTSIDER);
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [proposal("ink-1", 0)],
      }),
    ).rejects.toThrow("walkthrough write authorization failed");

    await becomeAuthenticated(database, MEMBER);
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        assetId: OTHER_ASSET,
        edits: [proposal("ink-1", 0)],
      }),
    ).rejects.toThrow("asset scope mismatch");
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [
          proposal("ink-1", 0, {
            leftPct: 0,
            topPct: 0,
            widthPct: 1,
            heightPct: 1,
            rotationDeg: 45,
          }),
        ],
      }),
    ).rejects.toThrow("rotated edit exceeds page bounds");
    await expect(
      commit(database, {
        mutationId: MUTATION_ONE,
        edits: [proposal("ink-1", 0.5)],
      }),
    ).rejects.toThrow("invalid imported PDF edit payload");
    await expect(
      database.exec(`
        insert into public.imported_pdf_annotation_edits(
          owner_id, walkthrough_id, floor_id, asset_id, source_asset_id,
          page_index, source_annotation_id, left_pct, top_pct, width_pct,
          height_pct, rotation_deg, hidden, revision, last_mutation_id
        ) values (
          '${MEMBER}', '${WALKTHROUGH}', '${FLOOR}', '${ASSET}', '${ASSET}',
          0, 'direct', .1, .1, .1, .1, 0, false, 1, '${MUTATION_ONE}'
        )
      `),
    ).rejects.toThrow("permission denied");
  });

  it("lets collaborators read but exposes token-bound rows only to service role", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await commit(database, {
      mutationId: MUTATION_ONE,
      edits: [proposal("ink-1", 0)],
    });

    const selected = await database.query<{ source_annotation_id: string }>(
      "select source_annotation_id from public.imported_pdf_annotation_edits",
    );
    expect(selected.rows).toEqual([{ source_annotation_id: "ink-1" }]);
    await expect(
      database.query(
        "select * from public.get_public_imported_pdf_annotation_edits('share-token')",
      ),
    ).rejects.toThrow("permission denied");

    await becomeServiceRole(database);
    const shared = await database.query<{
      source_id: string;
      asset_id: string;
    }>(
      "select source_id, asset_id from public.get_public_imported_pdf_annotation_edits('share-token')",
    );
    expect(shared.rows).toEqual([{ source_id: "ink-1", asset_id: ASSET }]);
    const wrongToken = await database.query(
      "select * from public.get_public_imported_pdf_annotation_edits('wrong-token')",
    );
    expect(wrongToken.rows).toEqual([]);
  });
});

type CommitRow = {
  status: string;
  asset_id: string;
  source_asset_id: string;
  source_id: string;
  left_pct: number;
  top_pct: number;
  width_pct: number;
  height_pct: number;
  rotation_deg: number;
  hidden: boolean;
  revision: number;
  updated_at: string;
};

async function commit(
  database: PGlite,
  input: {
    mutationId: string;
    edits: unknown[];
    assetId?: string;
  },
) {
  const result = await database.query<CommitRow>(
    `select * from public.commit_imported_pdf_annotation_edits(
      '${MEMBER}', '${WALKTHROUGH}', '${FLOOR}', '${input.assetId ?? ASSET}',
      0, '${input.mutationId}', '${JSON.stringify(input.edits).replaceAll("'", "''")}'::jsonb
    )`,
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

async function deployedDatabase() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema private;
    create schema extensions;

    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create table auth.users(id uuid primary key);
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select jsonb_build_object('role', current_user::text);
    $$;
    create or replace function extensions.digest(value text, algorithm text)
    returns bytea language sql immutable as $$
      select decode(md5(value || algorithm), 'hex');
    $$;

    create table public.organizations(id uuid primary key);
    create table public.organization_members(
      organization_id uuid not null,
      user_id uuid not null,
      role text not null,
      status text not null,
      primary key (organization_id, user_id)
    );
    create table public.walkthroughs(
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      deleted_at timestamptz
    );
    create table public.floors(
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      deleted_at timestamptz
    );
    create table public.floor_assets(
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid,
      walkthrough_id uuid not null,
      floor_id uuid not null,
      source_asset_id uuid,
      format text not null,
      deleted_at timestamptz
    );
    create table public.share_links(
      token_hash text primary key,
      walkthrough_id uuid not null,
      revoked_at timestamptz,
      expires_at timestamptz not null
    );

    create or replace function private.user_can_write_walkthrough(
      actor_id uuid, target_walkthrough_id uuid
    ) returns boolean language sql stable security definer
    set search_path = pg_catalog, public as $$
      select exists (
        select 1 from public.walkthroughs w
        where w.id = target_walkthrough_id and w.deleted_at is null
          and (
            (w.organization_id is null and w.owner_id = actor_id)
            or exists (
              select 1 from public.organization_members m
              where m.organization_id = w.organization_id
                and m.user_id = actor_id and m.status = 'active'
            )
          )
      );
    $$;
    create or replace function private.current_user_can_read_walkthrough(
      target_walkthrough_id uuid
    ) returns boolean language sql stable security definer
    set search_path = pg_catalog, public, auth as $$
      select private.user_can_write_walkthrough((select auth.uid()), target_walkthrough_id);
    $$;
    create or replace function private.lock_actor_walkthrough_write_access(
      actor_id uuid, target_walkthrough_id uuid
    ) returns uuid language plpgsql security definer
    set search_path = pg_catalog, public as $$
    declare organization_id uuid;
    begin
      select w.organization_id into organization_id
      from public.walkthroughs w
      where w.id = target_walkthrough_id and w.deleted_at is null
      for share;
      if not found or not private.user_can_write_walkthrough(actor_id, target_walkthrough_id) then
        raise exception 'walkthrough write authorization failed' using errcode = '42501';
      end if;
      return organization_id;
    end;
    $$;
    create or replace function private.enforce_row_owner_can_write_walkthrough()
    returns trigger language plpgsql security definer
    set search_path = pg_catalog, public, auth as $$
    begin
      if new.owner_id is distinct from (select auth.uid()) then
        raise exception 'child row owner must match actor' using errcode = '42501';
      end if;
      if not private.user_can_write_walkthrough((select auth.uid()), new.walkthrough_id) then
        raise exception 'actor cannot write parent walkthrough' using errcode = '42501';
      end if;
      select organization_id into new.organization_id
      from public.walkthroughs where id = new.walkthrough_id;
      return new;
    end;
    $$;
    revoke all on function private.lock_actor_walkthrough_write_access(uuid, uuid)
      from public, anon, authenticated;
    grant usage on schema private, auth to authenticated, service_role;
    grant execute on function private.current_user_can_read_walkthrough(uuid)
      to authenticated;

    insert into public.organizations values ('${ORG}');
    insert into auth.users values ('${OWNER}'), ('${MEMBER}'), ('${OUTSIDER}');
    insert into public.organization_members values
      ('${ORG}', '${OWNER}', 'owner', 'active'),
      ('${ORG}', '${MEMBER}', 'member', 'active');
    insert into public.walkthroughs values ('${WALKTHROUGH}', '${OWNER}', '${ORG}', null);
    insert into public.floors values ('${FLOOR}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', null);
    insert into public.floor_assets values
      ('${ASSET}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}', null, 'pdf', null),
      ('${OTHER_ASSET}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', '${FLOOR}', null, 'png', null);
    insert into public.share_links values
      (encode(extensions.digest('share-token', 'sha256'), 'hex'), '${WALKTHROUGH}', null, now() + interval '1 day');
  `);
  await database.exec(migrationSql);
  return database;
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);
    set session authorization authenticated;
  `);
}

async function becomeServiceRole(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', 'service_role', false);
    set session authorization service_role;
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

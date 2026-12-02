import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Walkthru #579: optimistic version check on public.upsert_walkthrough_note_content
// prevents a stale offline reconnect from overwriting a newer saved note, while
// counting a matching retry (lost-reply case) as saved and keeping the migration
// strictly idempotent (unchanged OID, grants, SECURITY DEFINER, and search_path).

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const readSql = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const baselineSql = readSql("apps/web/src/test/audio-rollout-postgres-baseline.sql");
const authorizationBaselineSql = readSql(
  "apps/web/src/test/walkthrough-authorization-postgres-baseline.sql",
);
const expandSql = readSql(
  "supabase/migrations/20260712022000_audio_upload_quota_reservations.sql",
);
const contractSql = readSql(
  "supabase/contract/20260712023000_server_validated_audio_finalization.sql",
);
const authorizationSql = readSql(
  "supabase/migrations/20260714060852_kal_187_canonical_org_walkthrough_access.sql",
);
const noteVersionMigrationSql = readSql(
  "supabase/migrations/20261202030000_note_version_conflict_check.sql",
);

const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER = "11111111-1111-4111-8111-111111111111";
const COLLABORATOR = "22222222-2222-4222-8222-222222222222";
const WALKTHROUGH = "33333333-3333-4333-8333-333333333333";
const NODE = "44444444-4444-4444-8444-444444444444";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function createMigratedDatabase() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(baselineSql);
  await db.exec(authorizationBaselineSql);
  await db.exec(`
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
  `);
  await db.exec(expandSql);
  await db.exec(`
    update private.audio_upload_rollout_config
    set ledger_backfilled_at = now() - interval '29 hours'
    where singleton;
    delete from private.audio_upload_rollout_metrics;
  `);
  await db.exec(contractSql);
  await db.exec(authorizationSql);
  await db.exec(noteVersionMigrationSql);

  await db.exec(`
    insert into public.organizations(id, created_by)
    values ('${ORG}', '${OWNER}');
    insert into public.organization_members(
      organization_id, user_id, role, status, joined_at, removed_at
    ) values
      ('${ORG}', '${OWNER}', 'owner', 'active', now(), null),
      ('${ORG}', '${COLLABORATOR}', 'member', 'active', now(), null);
    insert into public.walkthroughs(
      id, owner_id, organization_id, client_id, name, deleted_at
    ) values (
      '${WALKTHROUGH}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', 'Main Walk', null
    );
    insert into public.nodes(
      id, owner_id, organization_id, walkthrough_id, deleted_at
    ) values (
      '${NODE}', '${OWNER}', '${ORG}', '${WALKTHROUGH}', null
    );
  `);

  return db;
}

async function becomeServiceRole(db: PGlite) {
  await db.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.role', 'service_role', false);
    set session authorization service_role;
  `);
}

async function becomeAuthenticated(db: PGlite, userId: string) {
  await db.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${userId}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);
    set session authorization authenticated;
  `);
}

describe("upsert_walkthrough_note_content optimistic concurrency (#579)", () => {
  it("refuses a stale offline walkthrough note write with PT409 and preserves the newer saved note", async () => {
    const db = await createMigratedDatabase();
    await becomeServiceRole(db);

    // Initial save from empty (expected_version = 0 -> version 1), then line 1 -> version 2.
    const first = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'client-1', 0
      )`,
      [OWNER, WALKTHROUGH, "Initial note"],
    );
    expect(first.rows[0]?.version).toBe(1);

    const shared = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'client-2', 1
      )`,
      [OWNER, WALKTHROUGH, "Initial note\nShared line"],
    );
    expect(shared.rows[0]?.version).toBe(2);

    // Online session B appends ladder line from version 2 -> advances stored row to version 3.
    const sessionBText =
      "Initial note\nShared line\nBring the 12-foot ladder for the west stair.";
    const sessionB = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'client-b', 2
      )`,
      [COLLABORATOR, WALKTHROUGH, sessionBText],
    );
    expect(sessionB.rows[0]?.version).toBe(3);

    // Reconnecting session A sends its offline wiring line from base version 2 -> MUST fail PT409.
    const sessionAText =
      "Initial note\nShared line\nConfirm door wiring on the west wall.";
    await expect(
      db.query(
        `select * from public.upsert_walkthrough_note_content(
          $1, $2, null, $3, 'typed', null, 'client-a', 2
        )`,
        [OWNER, WALKTHROUGH, sessionAText],
      ),
    ).rejects.toMatchObject({
      code: "PT409",
      message: expect.stringContaining("note version conflict"),
    });

    // Stored row must still contain session B's ladder line at version 3.
    const stored = await db.query<{ text: string; version: number }>(
      `select text, version from public.notes
       where walkthrough_id = $1 and node_id is null and floor_id is null and deleted_at is null`,
      [WALKTHROUGH],
    );
    expect(stored.rows).toEqual([{ text: sessionBText, version: 3 }]);
  });

  it("refuses a stale offline write for node notes and when creating against an already-created note (expected_version = 0)", async () => {
    const db = await createMigratedDatabase();
    await becomeServiceRole(db);

    // Session B creates the node note first (version 0 -> 1).
    const created = await db.query<{ version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, $3, $4, 'typed', null, 'client-b', 0
      )`,
      [COLLABORATOR, WALKTHROUGH, NODE, "Session B node note"],
    );
    expect(created.rows[0]?.version).toBe(1);

    // Session A was offline when the note didn't exist (base version 0) and tries to save different text.
    await expect(
      db.query(
        `select * from public.upsert_walkthrough_note_content(
          $1, $2, $3, $4, 'typed', null, 'client-a', 0
        )`,
        [OWNER, WALKTHROUGH, NODE, "Session A offline node note"],
      ),
    ).rejects.toMatchObject({
      code: "PT409",
      message: expect.stringContaining("note version conflict"),
    });

    // Rejects expecting a positive version when no live row exists (e.g. walkthrough note doesn't exist yet).
    await expect(
      db.query(
        `select * from public.upsert_walkthrough_note_content(
          $1, $2, null, $3, 'typed', null, 'client-a', 2
        )`,
        [OWNER, WALKTHROUGH, "Stale edit against missing note"],
      ),
    ).rejects.toMatchObject({
      code: "PT409",
    });

    const stored = await db.query<{ text: string; version: number }>(
      `select text, version from public.notes
       where walkthrough_id = $1 and node_id = $2 and deleted_at is null`,
      [WALKTHROUGH, NODE],
    );
    expect(stored.rows).toEqual([{ text: "Session B node note", version: 1 }]);
  });

  it("counts a matching retry as saved without bumping version (lost-reply case)", async () => {
    const db = await createMigratedDatabase();
    await becomeServiceRole(db);

    // Lost reply on initial create (expected_version = 0).
    const initial = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'first-attempt', 0
      )`,
      [OWNER, WALKTHROUGH, "First offline note"],
    );
    expect(initial.rows[0]?.version).toBe(1);

    const retryInitial = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'retry-attempt', 0
      )`,
      [OWNER, WALKTHROUGH, "First offline note"],
    );
    expect(retryInitial.rows[0]).toEqual(initial.rows[0]);

    // Lost reply on update (expected_version = 1 -> stored version 2).
    const updated = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'second-attempt', 1
      )`,
      [OWNER, WALKTHROUGH, "Updated note text"],
    );
    expect(updated.rows[0]?.version).toBe(2);

    const retryUpdated = await db.query<{ note_id: string; updated_at: string; version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, $3, 'typed', null, 'second-retry', 1
      )`,
      [OWNER, WALKTHROUGH, "Updated note text"],
    );
    expect(retryUpdated.rows[0]).toEqual(updated.rows[0]);

    const stored = await db.query<{ text: string; version: number }>(
      `select text, version from public.notes
       where walkthrough_id = $1 and node_id is null and floor_id is null and deleted_at is null`,
      [WALKTHROUGH],
    );
    expect(stored.rows).toEqual([{ text: "Updated note text", version: 2 }]);
  });

  it("keeps legacy 7-argument calls working and preserves idempotent OID, security settings, and service_role-only grants", async () => {
    const db = await createMigratedDatabase();

    const inspectFn = async () => {
      const res = await db.query<{
        oid: number;
        argtypes: string;
        prosecdef: boolean;
        proconfig: string[];
        result_type: string;
        service_can_exec: boolean;
        auth_can_exec: boolean;
        anon_can_exec: boolean;
        public_can_exec: boolean;
      }>(`
        select
          p.oid::integer as oid,
          pg_catalog.oidvectortypes(p.proargtypes) as argtypes,
          p.prosecdef,
          p.proconfig,
          pg_catalog.pg_get_function_result(p.oid) as result_type,
          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_can_exec,
          has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_exec,
          has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_exec,
          has_function_privilege('public', p.oid, 'EXECUTE') as public_can_exec
        from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname = 'upsert_walkthrough_note_content'
      `);
      return res.rows;
    };

    const before = await inspectFn();
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({
      argtypes: "uuid, uuid, uuid, text, text, uuid, text, integer",
      prosecdef: true,
      proconfig: ["search_path=pg_catalog, public, private, pg_temp"],
      service_can_exec: true,
      auth_can_exec: false,
      anon_can_exec: false,
      public_can_exec: false,
    });
    expect(before[0]?.result_type).toContain("version integer");

    // Second run must be a true no-op with unchanged OID.
    await db.exec(noteVersionMigrationSql);
    const after = await inspectFn();
    expect(after).toEqual(before);

    // Authenticated callers remain denied.
    await becomeAuthenticated(db, OWNER);
    await expect(
      db.query(
        `select * from public.upsert_walkthrough_note_content(
          $1, $2, null, 'denied', 'typed', null, 'client-denied', 0
        )`,
        [OWNER, WALKTHROUGH],
      ),
    ).rejects.toThrow("permission denied");

    // Legacy 7-argument service_role call still works via default null.
    await becomeServiceRole(db);
    const legacy = await db.query<{ version: number }>(
      `select * from public.upsert_walkthrough_note_content(
        $1, $2, null, 'legacy write', 'typed', null, 'legacy-client'
      )`,
      [OWNER, WALKTHROUGH],
    );
    expect(legacy.rows[0]?.version).toBe(1);
  });
});

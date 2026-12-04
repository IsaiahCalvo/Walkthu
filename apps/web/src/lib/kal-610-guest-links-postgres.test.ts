import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// KAL-610 guest edit links on a small stand-in for the Walkthru database:
// the tables and access helpers the migration reads, plus the real storage
// ledger function (copied out of its migration) that it patches.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (name: string) => readFileSync(join(repoRoot, "supabase/migrations", name), "utf8");
const migration = read("20261116090000_kal_610_guest_edit_links.sql");
const capMigration = read("20261204030100_guest_link_redemption_cap.sql");
const ledger = /create or replace function private\.resolve_walkthrough_storage_identity\([\s\S]*?\n\$\$;/.exec(
  read("20260712022000_audio_upload_quota_reservations.sql"),
)![0];

const FIXTURE = `
set check_function_bodies = off;
do $r$ begin if not exists (select 1 from pg_roles where rolname=$q$anon$q$) then create role anon nologin; create role authenticated nologin; create role service_role nologin; end if; end $r$;
create schema auth; create schema private;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('t.jwt', true), ''), '{}')::jsonb $$;
grant usage on schema auth, private, public to authenticated, anon, service_role;
grant execute on all functions in schema auth to authenticated, anon;

create table public.organizations (id uuid primary key default gen_random_uuid(), name text, created_by uuid);
create table public.organization_members (organization_id uuid, user_id uuid, role text, status text);
create table public.organization_invites (id uuid primary key default gen_random_uuid(), organization_id uuid);
create table public.walkthroughs (id uuid primary key default gen_random_uuid(), name text, owner_id uuid, organization_id uuid, deleted_at timestamptz);
create table public.walkthrough_shares (id uuid primary key default gen_random_uuid(), walkthrough_id uuid, invitee_user_id uuid, invitee_email text, revoked_at timestamptz);
create table public.share_links (id uuid primary key default gen_random_uuid(), walkthrough_id uuid);
create table public.templates (id uuid primary key default gen_random_uuid(), owner_id uuid);
create table public.template_share_invites (id uuid primary key default gen_random_uuid());
create table public.node_types (id uuid primary key default gen_random_uuid(), walkthrough_id uuid, name text);
create table public.profiles (id uuid primary key, email text, display_name text, updated_at timestamptz default now());
create table public.walkthrough_storage_ledger (bucket_id text, object_name text, workspace_kind text, walkthrough_id uuid, owner_id uuid, organization_id uuid, path_owner_id uuid, recording_id uuid, workspace_id uuid, attribution text, primary key (bucket_id, object_name));
create table public.audio_upload_reservations (storage_path text, walkthrough_id uuid, recording_id uuid);
create table public.audio_recordings (id uuid, storage_path text, owner_id uuid, walkthrough_id uuid);
create table public.floor_assets (storage_path text, walkthrough_id uuid);
create table public.media_assets (storage_path text, walkthrough_id uuid);
create table public.transcripts (storage_path text, walkthrough_id uuid, recording_id uuid);
create table public.tts_assets (storage_path text, walkthrough_id uuid);
create table public.movement_paths (path_storage_path text, walkthrough_id uuid);
alter table public.node_types add column owner_id uuid, add column organization_id uuid, add column icon_storage_path text;
create table public.walkthrough_deletion_tombstones (walkthrough_id uuid, owner_id uuid, organization_id uuid);

create function private.is_valid_audio_recording_storage_path(text, uuid, uuid, uuid) returns boolean language sql as $$ select true $$;
create function private.path_owner_can_attribute_organization(p_path_owner_id uuid, p_canonical_owner_id uuid, p_organization_id uuid, p_object_created_at timestamptz) returns boolean language sql as $$
  select exists (select 1 from public.organization_members m where m.organization_id = p_organization_id and m.user_id = p_path_owner_id) $$;
create function private.user_can_access_pending_walkthrough(uuid, uuid) returns boolean language sql as $$ select true $$;
create function private.current_user_has_active_walkthrough_share(p uuid) returns boolean language sql as $$ select false $$;
create function private.user_can_manage_walkthrough(p_user_id uuid, p_walkthrough_id uuid) returns boolean language sql security definer as $$
  select exists (select 1 from public.walkthroughs w where w.id = p_walkthrough_id and (
    (w.organization_id is null and w.owner_id = p_user_id)
    or exists (select 1 from public.organization_members m where m.organization_id = w.organization_id and m.user_id = p_user_id and m.role in ('owner','admin')))) $$;
create function private.current_user_can_manage_walkthrough(p uuid) returns boolean language sql security definer as $$ select private.user_can_manage_walkthrough(auth.uid(), p) $$;
create function private.current_user_can_write_walkthrough(p uuid) returns boolean language sql security definer as $$ select private.user_can_write_walkthrough(auth.uid(), p) $$;
create function private.user_can_write_walkthrough(uuid, uuid) returns boolean language sql as $$ select false $$;
create function private.user_can_read_walkthrough(uuid, uuid) returns boolean language sql as $$ select false $$;


`;

const OWNER = "00000000-0000-4000-8000-00000000000a";
const ADMIN = "00000000-0000-4000-8000-00000000000b";
const MEMBER = "00000000-0000-4000-8000-00000000000c";
const GUEST = "00000000-0000-4000-8000-00000000000d";
const STRANGER = "00000000-0000-4000-8000-00000000000e";
const ORG = "00000000-0000-4000-8000-0000000000f1";
const W1 = "00000000-0000-4000-8000-000000000001";
const W2 = "00000000-0000-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(FIXTURE);
  await db.exec(ledger);
  await db.exec(migration);
  await db.exec(migration); // a second run changes nothing
  await db.exec(capMigration);
  await db.exec(`
    insert into auth.users values ('${OWNER}','o@x'),('${ADMIN}','a@x'),('${MEMBER}','m@x'),('${GUEST}',null),('${STRANGER}','s@x');
    insert into public.profiles(id) select id from auth.users;
    insert into public.organization_members values ('${ORG}','${ADMIN}','admin','active'),('${ORG}','${MEMBER}','member','active');
    insert into public.walkthroughs(id,name,owner_id,organization_id) values ('${W1}','W1','${OWNER}',null),('${W2}','W2','${ADMIN}','${ORG}');
  `);
}, 30_000);
afterAll(() => db.close());

async function as(user: string, anonymous = false) {
  await db.query("select set_config('t.uid', $1, false), set_config('t.jwt', $2, false)", [
    user,
    JSON.stringify({ sub: user, is_anonymous: anonymous }),
  ]);
}
async function one<T>(sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows[0]!;
}
async function refused(sql: string, params: unknown[] = []) {
  await expect(db.query(sql, params)).rejects.toThrow();
}
const can = (fn: string, user: string, w: string) =>
  one<{ ok: boolean }>(`select private.${fn}($1, $2) as ok`, [user, w]).then((r) => r.ok);
const ledgerKind = (path: string) =>
  one<{ kind: string }>(
    "select resolved_workspace_kind as kind from private.resolve_walkthrough_storage_identity('walkthrough-assets', $1)",
    [path],
  ).then((r) => r.kind);

describe("KAL-610 guest edit links in the database", () => {
  let token = "";
  let linkId = "";

  it("lets only a manager make a link, and keeps only its hash", async () => {
    await as(MEMBER);
    await refused("select * from public.create_walkthrough_guest_link($1, '1 day')", [W2]);
    await as(OWNER);
    await refused("select * from public.create_walkthrough_guest_link($1, '3 days')", [W1]);
    const row = await one<{ id: string; token: string; role: string }>(
      "select * from public.create_walkthrough_guest_link($1, '1 week')",
      [W1],
    );
    token = row.token;
    linkId = row.id;
    expect(row.role).toBe("editor");
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect((await one<{ n: number }>("select count(*)::int n from public.walkthrough_guest_links where token_hash = $1", [token])).n).toBe(0);
  });

  it("gives a guest edit rights on that one walkthrough after redeeming", async () => {
    await as(GUEST, true);
    expect(await can("user_can_write_walkthrough", GUEST, W1)).toBe(false);
    await refused("select * from public.redeem_walkthrough_guest_link('nope', 'Gus')");
    await refused("select * from public.redeem_walkthrough_guest_link($1, '  ')", [token]);
    const joined = await one<{ walkthrough_name: string }>("select * from public.redeem_walkthrough_guest_link($1, ' Gus ')", [token]);
    expect(joined.walkthrough_name).toBe("W1");
    expect(await can("user_can_read_walkthrough", GUEST, W1)).toBe(true);
    expect(await can("user_can_write_walkthrough", GUEST, W1)).toBe(true);
    expect(await can("audio_actor_can_write_walkthrough", GUEST, W1)).toBe(true);
    expect(await can("user_can_manage_walkthrough", GUEST, W1)).toBe(false);
    expect(await can("user_can_write_walkthrough", GUEST, W2)).toBe(false);
    expect((await one<{ r: string }>("select public.current_user_walkthrough_guest_role($1) r", [W1])).r).toBe("editor");
    await db.query("select private.lock_actor_walkthrough_write_access($1, $2)", [GUEST, W1]);
    expect((await one<{ n: string }>("select display_name n from public.profiles where id = $1", [GUEST])).n).toBe("Gus");
  });

  it("lets a guest session make nothing of its own", async () => {
    await as(GUEST, true);
    await refused("insert into public.walkthroughs(name, owner_id) values ('mine', $1)", [GUEST]);
    await refused("insert into public.organizations(name, created_by) values ('o', $1)", [GUEST]);
    await refused("insert into public.node_types(name) values ('library')");
    await refused("select * from public.create_walkthrough_guest_link($1, '1 day')", [W1]);
    await db.query("insert into public.node_types(name, walkthrough_id) values ('scoped', $1)", [W1]);
    await db.query("update public.walkthroughs set name = 'W1 renamed' where id = $1", [W1]);
  });

  it("files a guest's uploads under the walkthrough, and no one else's", async () => {
    await as(GUEST, true);
    expect(await ledgerKind(`${GUEST}/walkthroughs/${W1}/nodes/n/media/a.jpg`)).toBe("personal");
    expect(await ledgerKind(`${STRANGER}/walkthroughs/${W1}/nodes/n/media/a.jpg`)).toBe("unclassified");
    expect(await ledgerKind(`${GUEST}/walkthroughs/${W2}/m/a.jpg`)).toBe("unclassified");
    expect(await ledgerKind(`${MEMBER}/walkthroughs/${W2}/m/a.jpg`)).toBe("organization");
  });

  it("cuts the guest off when the link is turned off or runs out", async () => {
    await as(OWNER);
    expect((await one<{ ok: boolean }>("select public.revoke_walkthrough_guest_link($1) ok", [linkId])).ok).toBe(true);
    expect(await can("user_can_write_walkthrough", GUEST, W1)).toBe(false);
    await refused("select private.lock_actor_walkthrough_write_access($1, $2)", [GUEST, W1]);
    // Files added while the link was live stay the walkthrough's.
    expect(await ledgerKind(`${GUEST}/walkthroughs/${W1}/nodes/n/media/a.jpg`)).toBe("personal");

    await as(ADMIN);
    const second = await one<{ id: string; token: string }>("select * from public.create_walkthrough_guest_link($1, '4 hours')", [W2]);
    await as(STRANGER);
    await db.query("select * from public.redeem_walkthrough_guest_link($1, 'Sam')", [second.token]);
    expect(await can("user_can_write_walkthrough", STRANGER, W2)).toBe(true);
    await as(GUEST, true);
    await refused("select * from public.redeem_walkthrough_guest_link($1, 'Gus')", [second.token]);
    await as(STRANGER);
    await db.query("update public.walkthrough_guest_links set expires_at = now() - interval '1 minute' where id = $1", [second.id]);
    expect(await can("user_can_write_walkthrough", STRANGER, W2)).toBe(false);
  });
});

it.each(["public", "walkthru"])("reapplies the cap migration and enforces new defaults in %s", async (schema) => {
  const fixture = (sql: string) => schema === "public" ? sql : sql
    .replace(/\bpublic\./g, "walkthru.")
    .replace(/\bprivate\./g, "walkthru_private.")
    .replace(/(search_path = [^\n]*|grant usage on schema [^\n]*)/gi, (line) =>
      line.replace(/\bpublic\b/g, "walkthru").replace(/\bprivate\b/g, "walkthru_private"))
    .replace("create schema private;", "create schema walkthru_private;");
  const database = new PGlite();
  try {
    if (schema === "walkthru") await database.exec("create schema walkthru");
    await database.exec(fixture(FIXTURE));
    await database.exec(fixture(ledger));
    await database.exec(fixture(migration));
    await database.exec(`
      insert into auth.users values ('${OWNER}','o@x'), ('${GUEST}',null), ('${STRANGER}','s@x');
      insert into ${schema}.profiles(id) select id from auth.users;
      insert into ${schema}.walkthroughs(id,name,owner_id) values ('${W1}','W1','${OWNER}');
      select set_config('t.uid', '${OWNER}', false);
      select * from ${schema}.create_walkthrough_guest_link('${W1}', '1 week');
    `);
    await database.exec(capMigration);
    const { rows: [made] } = await database.query<{ token: string; id: string; hours: number }>(`
      select token, id, round(extract(epoch from expires_at - now()) / 3600)::int as hours
      from ${schema}.create_walkthrough_guest_link($1)
    `, [W1]);
    expect(made.hours).toBe(24);
    await database.exec(capMigration);
    const caps = await database.query<{ max_guests: number }>(
      `select max_guests from ${schema}.walkthrough_guest_links order by max_guests`,
    );
    expect(caps.rows.map((row) => row.max_guests)).toEqual([1, 50]);

    await database.exec(`
      set role authenticated;
      select set_config('t.uid', '${GUEST}', false);
      select set_config('t.jwt', '{"is_anonymous":true}', false);
    `);
    const redeem = `select * from ${schema}.redeem_walkthrough_guest_link($1, 'Guest')`;
    await database.query(redeem, [made.token]);
    await database.query(redeem, [made.token]);
    await database.query("select set_config('t.uid', $1, false)", [STRANGER]);
    await expect(database.query(redeem, [made.token])).rejects.toThrow("This guest link is full");
    await database.exec("set role anon");
    await expect(database.query(redeem, [made.token])).rejects.toThrow("permission denied");
  } finally {
    await database.close();
  }
}, 30_000);

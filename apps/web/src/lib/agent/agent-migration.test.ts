import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const migration = readFileSync(new URL(
  "../../../../../supabase/migrations/20261203211618_kal_869_walkthru_agent_api.sql",
  import.meta.url,
), "utf8");
const writeToolsMigration = readFileSync(new URL(
  "../../../../../supabase/migrations/20261204010100_walkthru_agent_write_tools.sql",
  import.meta.url,
), "utf8");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [actor, other, company, walk, floor, otherFloor, template, category, otherNode] =
  Array.from({ length: 9 }, (_, index) => id(index + 1));

describe("agent database migration", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select '${other}'::uuid $$;
      grant usage on schema auth to authenticated;
      create table public.agent_links (
        user_id uuid, token_hash text, status text, token_expires_at timestamptz, scopes text[]
      );
      grant select on public.agent_links to service_role;
      insert into public.agent_links values
        ('${actor}', 'original', 'approved', now() + interval '1 hour', array['read']),
        ('${other}', 'revoked', 'revoked', now() + interval '1 hour', array['read']);

      create schema walkthru;
      grant usage on schema walkthru to authenticated, service_role;
      set search_path = walkthru, public;
      create table walkthroughs (id uuid primary key, owner_id uuid, organization_id uuid, deleted_at timestamptz);
      create table organization_members (user_id uuid, organization_id uuid, status text, role text);
      create table floors (id uuid primary key, owner_id uuid, walkthrough_id uuid, deleted_at timestamptz);
      create table templates (like walkthroughs including all);
      create table node_types (
        id uuid primary key, owner_id uuid, organization_id uuid, walkthrough_id uuid,
        template_id uuid, deleted_at timestamptz
      );
      create table nodes (
        id uuid primary key default gen_random_uuid(), owner_id uuid, organization_id uuid, walkthrough_id uuid,
        floor_id uuid, node_type_id uuid, client_id text unique, title text, page_index integer,
        x_pct numeric, y_pct numeric, deleted_at timestamptz
      );
      create table notes (owner_id uuid, node_id uuid, walkthrough_id uuid, deleted_at timestamptz);
      create table media_assets (like notes);
      create table audio_ranges (like notes);
      grant select, insert, update on all tables in schema walkthru to authenticated, service_role;
      insert into walkthroughs values ('${walk}', '${actor}', '${company}', null);
      insert into organization_members values ('${actor}', '${company}', 'active', 'member');
      insert into floors values ('${floor}', '${actor}', '${walk}', null), ('${otherFloor}', '${other}', '${walk}', null);
      insert into templates values ('${template}', '${actor}', '${company}', null);
      insert into node_types values ('${category}', '${actor}', '${company}', null, '${template}', null);
      insert into nodes (id, owner_id, walkthrough_id, title) values ('${otherNode}', '${other}', '${walk}', 'Node 99');
    `);
    await db.exec(migration);
    await db.exec(migration);
  }, 20_000);

  afterAll(async () => db?.close());

  it("makes issuer rotation and revocation visible without exposing the hashes to users", async () => {
    await db.exec("set role authenticated");
    await expect(db.query("select token_hash from public.agent_tokens")).rejects.toMatchObject({ code: "42501" });
    await db.exec("reset role");
    await db.exec("set role service_role");
    expect((await db.query("select token_hash, scopes from public.agent_tokens")).rows)
      .toEqual([{ token_hash: "original", scopes: ["read"] }]);
    await db.exec("reset role");
    await db.exec("update public.agent_links set token_hash = 'rotated' where token_hash = 'original'");
    expect((await db.query("select token_hash from public.agent_tokens")).rows).toEqual([{ token_hash: "rotated" }]);
    await db.exec("update public.agent_links set status = 'revoked' where token_hash = 'rotated'");
    expect((await db.query("select count(*)::int as count from public.agent_tokens")).rows).toEqual([{ count: 0 }]);
  });

  it("requires the token holder's live membership and floor ownership for a new node", async () => {
    const create = async (floorId: string) => (await db.query<{ created: boolean }>(
      "select walkthru.agent_create_owned_node($1, $2, $3, $4, 0, 0.2, 0.5, $5) as created",
      [actor, walk, floorId, floorId, category],
    )).rows[0]?.created;
    await db.exec("set role authenticated");
    await expect(create(floor)).rejects.toMatchObject({ code: "42501" });
    await db.exec("reset role");
    await db.exec("set role service_role");
    expect(await create(otherFloor)).toBe(false);
    expect(await create(floor)).toBe(true);
    expect((await db.query("select title from walkthru.nodes where owner_id = $1", [actor])).rows)
      .toEqual([{ title: "Node 1" }]);
    await db.exec("update walkthru.organization_members set status = 'removed'");
    expect(await create(floor)).toBe(false);
    await db.exec("update walkthru.organization_members set status = 'active'");
    await db.exec("reset role");
  });

  it("keeps template detachment and node deletion scoped to the actor", async () => {
    const deleteTemplate = async () => (await db.query(
      "select walkthru.agent_delete_template($1, $2) as deleted", [actor, template],
    )).rows;
    await db.exec("set role authenticated");
    expect(await deleteTemplate()).toEqual([{ deleted: false }]);
    await db.exec("reset role");
    await db.exec("set role service_role");
    expect(await deleteTemplate()).toEqual([{ deleted: true }]);
    expect((await db.query("select template_id, agent_fields, agent_defaults from walkthru.node_types")).rows)
      .toEqual([{ template_id: null, agent_fields: {}, agent_defaults: {} }]);
    expect((await db.query(
      "select walkthru.agent_delete_node($1, $2, $3) as deleted", [actor, walk, otherNode],
    )).rows).toEqual([{ deleted: false }]);
    await db.exec("reset role");
  });
  it("creates a node and Location atomically in the shared schema", async () => {
    await db.exec(`
      alter table walkthru.nodes add column location text check (length(location) <= 200);
      create schema storage;
      create table storage.objects (bucket_id text, name text, metadata jsonb);
    `);
    await db.exec(writeToolsMigration);
    await db.exec(writeToolsMigration);

    await db.exec("set role service_role");
    try {
      const insert = async (clientId: string, location: string) => db.query(
        "select walkthru.agent_create_node_at_location($1, $2, $3, $4, 0, 0.2, 0.5, $5, $6) as created",
        [walk, floor, actor, clientId, category, location],
      );
      await expect(insert("too-long-location", "x".repeat(201))).rejects.toMatchObject({ code: "23514" });
      expect((await db.query("select id from walkthru.nodes where client_id = 'too-long-location'")).rows).toEqual([]);
      expect((await insert("new-location", "North wall")).rows).toEqual([{ created: true }]);
      expect((await db.query("select location from walkthru.nodes where client_id = 'new-location'")).rows)
        .toEqual([{ location: "North wall" }]);
    } finally {
      await db.exec("reset role");
    }
  });

});

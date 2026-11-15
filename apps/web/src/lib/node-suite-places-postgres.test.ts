import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261115200000_kal_587_node_suite_id_and_places.sql"),
  "utf8",
);

// Just enough of Walkthru's schema for the migration, with the two row
// triggers the backfill must not fire.
const baseline = `
  create role anon; create role authenticated; create role service_role;
  create schema private; create schema app_private;
  create table public.walkthroughs (id uuid primary key);
  create table public.floors (
    id uuid primary key,
    walkthrough_id uuid not null references public.walkthroughs(id)
  );
  create table public.nodes (
    id uuid primary key,
    walkthrough_id uuid not null references public.walkthroughs(id),
    floor_id uuid not null references public.floors(id),
    title text not null,
    updated_at timestamptz not null default '2026-01-01T00:00:00Z'
  );
  create function app_private.set_updated_at() returns trigger language plpgsql as $$
  begin new.updated_at := now(); return new; end; $$;
  create trigger set_nodes_updated_at before update on public.nodes
    for each row execute function app_private.set_updated_at();
  create function private.enforce_row_owner_can_write_walkthrough() returns trigger
  language plpgsql as $$ begin raise exception 'actor cannot write parent walkthrough'; end; $$;
  create trigger enforce_row_owner_can_write_walkthrough before insert or update on public.nodes
    for each row execute function private.enforce_row_owner_can_write_walkthrough();
  create function private.current_user_can_write_walkthrough(uuid) returns boolean
    language sql as $$ select true $$;
  create function private.current_user_can_read_walkthrough(uuid) returns boolean
    language sql as $$ select true $$;
`;

const W1 = "11111111-1111-4111-8111-111111111111";
const W2 = "22222222-2222-4222-8222-222222222222";
const F1 = "33333333-3333-4333-8333-333333333333";
const F2 = "44444444-4444-4444-8444-444444444444";
const OLD = "55555555-5555-4555-8555-555555555555";
const A = "66666666-6666-4666-8666-666666666666";
const B = "77777777-7777-4777-8777-777777777777";
const C = "88888888-8888-4888-8888-888888888888";

const databases: PGlite[] = [];
vi.setConfig({ testTimeout: 20_000 });
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function migrated() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(baseline);
  await db.exec(`
    insert into public.walkthroughs values ('${W1}'), ('${W2}');
    insert into public.floors values ('${F1}', '${W1}'), ('${F2}', '${W2}');
    alter table public.nodes disable trigger user;
    insert into public.nodes (id, walkthrough_id, floor_id, title) values ('${OLD}', '${W1}', '${F1}', 'Old');
    alter table public.nodes enable trigger user;
  `);
  await db.exec(migrationSql);
  // The owner check is not what these tests are about.
  await db.exec(`alter table public.nodes disable trigger enforce_row_owner_can_write_walkthrough`);
  return db;
}

async function one<T>(db: PGlite, sql: string): Promise<T> {
  return (await db.query<T>(sql)).rows[0];
}

describe("KAL-587 node suite id and places", () => {
  it("gives old nodes their own id as suite id without moving updated_at", async () => {
    const db = await migrated();
    expect(
      await one(db, `select suite_id::text, updated_at::text, location from public.nodes where id = '${OLD}'`),
    ).toEqual({ suite_id: OLD, updated_at: "2026-01-01 00:00:00+00", location: null });
  });

  it("sets a new node's suite id to its own id", async () => {
    const db = await migrated();
    await db.exec(`insert into public.nodes (id, walkthrough_id, floor_id, title) values ('${A}', '${W1}', '${F1}', 'C-1-01')`);
    expect(await one(db, `select suite_id::text from public.nodes where id = '${A}'`)).toEqual({ suite_id: A });
  });

  it("keeps a copy's suite id, but a second copy in the same walk gets its own", async () => {
    const db = await migrated();
    // A copy arriving in another walk keeps the device's id.
    await db.exec(`insert into public.nodes (id, walkthrough_id, floor_id, title, suite_id) values ('${A}', '${W2}', '${F2}', 'C-1-01', '${OLD}')`);
    expect(await one(db, `select suite_id::text from public.nodes where id = '${A}'`)).toEqual({ suite_id: OLD });
    // Duplicate page copies whole rows; inside one walk that is a new device.
    await db.exec(`insert into public.nodes (id, walkthrough_id, floor_id, title, suite_id) values ('${B}', '${W1}', '${F1}', 'Old', '${OLD}')`);
    expect(await one(db, `select suite_id::text from public.nodes where id = '${B}'`)).toEqual({ suite_id: B });
  });

  it("never changes a suite id once set, and old clients can still edit", async () => {
    const db = await migrated();
    await db.exec(`update public.nodes set suite_id = '${C}', title = 'Renamed', location = 'Lobby' where id = '${OLD}'`);
    expect(await one(db, `select suite_id::text, title, location from public.nodes where id = '${OLD}'`)).toEqual({
      suite_id: OLD,
      title: "Renamed",
      location: "Lobby",
    });
  });

  it("refuses a location over 200 characters", async () => {
    const db = await migrated();
    await expect(
      db.exec(`update public.nodes set location = repeat('x', 201) where id = '${OLD}'`),
    ).rejects.toThrow();
  });

  it("stores a page's Building, Wing and Floor and keeps it inside its walkthrough", async () => {
    const db = await migrated();
    await db.exec(`insert into public.page_places (floor_id, page_index, walkthrough_id, building, wing, floor_level) values ('${F1}', 0, '${W1}', 'A', 'East', '2')`);
    expect(
      await one(db, `select n.title, p.building, p.wing, p.floor_level from public.nodes n join public.page_places p on p.floor_id = n.floor_id and p.page_index = 0 where n.id = '${OLD}'`),
    ).toEqual({ title: "Old", building: "A", wing: "East", floor_level: "2" });

    await expect(
      db.exec(`insert into public.page_places (floor_id, page_index, walkthrough_id, building) values ('${F1}', 1, '${W2}', 'B')`),
    ).rejects.toThrow(/another walkthrough/);
  });
});

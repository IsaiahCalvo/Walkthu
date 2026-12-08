// Walkthru #690 (Grok, Nightly f413fdb): Home's Nodes count kept the Node on
// a page the walk deleted (8 for a walk showing 7). A deleted page stays in
// walkthroughs.page_order as hidden, so Undo can bring it back; the count now
// leaves out Nodes on hidden pages of a plan's current file.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");
const baseline = read("../../test/imported-pdf-annotation-edit-postgres-baseline.sql");
const pagination = read("../../../../../supabase/migrations/20260530113000_walkthrough_home_summary_pagination.sql");
const archive = read("../../../../../supabase/migrations/20261207190000_walkthru_document_archive.sql");
const migration = read("../../../../../supabase/migrations/20261208150000_home_summary_skips_deleted_pages.sql");

const WALK = "10000000-0000-0000-0000-000000000001";
const FLOOR = "10000000-0000-0000-0000-000000000002";
const ASSET = "10000000-0000-0000-0000-000000000003";
const BLANK = 1_000_002;

async function setUp() {
  const db = new PGlite();
  await db.exec(baseline);
  await db.exec(`
    alter table public.walkthroughs add page_order jsonb default '[]';
    alter table public.floors add created_at timestamptz default now();
    alter table public.floor_assets add created_at timestamptz default now();
    insert into public.walkthroughs (id, owner_id) values ('${WALK}', '10000000-0000-0000-0000-000000000100');
    insert into public.floors (id, owner_id, walkthrough_id, active_asset_id)
      values ('${FLOOR}', '10000000-0000-0000-0000-000000000100', '${WALK}', '${ASSET}');
    insert into public.nodes (id, walkthrough_id, floor_id, title, page_index) values
      ('10000000-0000-0000-0000-000000000004', '${WALK}', '${FLOOR}', 'Node 1', 0),
      ('10000000-0000-0000-0000-000000000005', '${WALK}', '${FLOOR}', 'Node 2', ${BLANK});
  `);
  await db.exec(pagination);
  await db.exec(archive);
  return db;
}

async function nodesCount(db: PGlite, schema = "public") {
  const result = await db.query<{ nodes_count: number }>(
    `select nodes_count from ${schema}.get_walkthrough_home_summary()`,
  );
  return result.rows[0].nodes_count;
}

async function setOrder(db: PGlite, blank: Record<string, unknown>, schema = "public") {
  await db.query(`update ${schema}.walkthroughs set page_order = $1::jsonb`, [
    JSON.stringify([
      { floorId: FLOOR, assetId: ASSET, pageIndex: 0 },
      { floorId: FLOOR, assetId: ASSET, pageIndex: BLANK, sourcePageIndex: 0, blank: true, ...blank },
    ]),
  ]);
}

it("leaves out a Node on a deleted page, and counts it again after Undo", async () => {
  const db = await setUp();
  try {
    await db.exec(migration);
    expect(await nodesCount(db)).toBe(2);
    await setOrder(db, { hidden: true });
    expect(await nodesCount(db)).toBe(1);
    await setOrder(db, {});
    expect(await nodesCount(db)).toBe(2);
  } finally {
    await db.close();
  }
});

it("ignores a deleted page from the plan's older file", async () => {
  const db = await setUp();
  try {
    await db.exec(migration);
    await setOrder(db, { hidden: true, assetId: "10000000-0000-0000-0000-000000000099" });
    expect(await nodesCount(db)).toBe(2);
  } finally {
    await db.close();
  }
});

it("matches page list ids in upper case, and a list that is not a list counts every Node", async () => {
  const db = await setUp();
  try {
    await db.exec(migration);
    await db.query("update public.walkthroughs set page_order = $1::jsonb", [
      JSON.stringify([{ floorId: FLOOR.toUpperCase(), assetId: ASSET.toUpperCase(), pageIndex: BLANK, hidden: true }]),
    ]);
    expect(await nodesCount(db)).toBe(1);
    await db.query(`update public.walkthroughs set page_order = '{"bad": true}'::jsonb`);
    expect(await nodesCount(db)).toBe(2);
  } finally {
    await db.close();
  }
});

it("edits the shared walkthru copy too, keeps its archive filter, and running twice changes nothing", async () => {
  const db = await setUp();
  try {
    // A copy of the RPC in the walkthru schema, as on the shared suite database.
    await db.exec(`
      create schema walkthru;
      create table walkthru.walkthroughs (like public.walkthroughs including all);
      create table walkthru.floors (like public.floors including all);
      create table walkthru.nodes (like public.nodes including all);
      create table walkthru.notes (like public.notes including all);
      create table walkthru.media_assets (like public.media_assets including all);
      create table walkthru.audio_recordings (like public.audio_recordings including all);
      create table walkthru.floor_assets (like public.floor_assets including all);
      insert into walkthru.walkthroughs select * from public.walkthroughs;
      insert into walkthru.floors select * from public.floors;
      insert into walkthru.nodes select * from public.nodes;
    `);
    const def = await db.query<{ def: string }>(
      "select pg_get_functiondef('public.get_walkthrough_home_summary(integer,timestamptz,uuid)'::regprocedure) as def",
    );
    await db.exec(def.rows[0].def.replaceAll("public.", "walkthru.").replace("search_path TO 'public'", "search_path TO 'walkthru'"));
    await db.exec(migration);
    await db.exec(migration);
    await setOrder(db, { hidden: true }, "walkthru");
    expect(await nodesCount(db, "walkthru")).toBe(1);
    const shared = await db.query<{ def: string }>(
      "select pg_get_functiondef('walkthru.get_walkthrough_home_summary(integer,timestamptz,uuid)'::regprocedure) as def",
    );
    expect(shared.rows[0].def).toContain("w.archived_at is null");
    expect(shared.rows[0].def.match(/hidden_page_nodes/g)).toHaveLength(1);
    await db.query("update walkthru.walkthroughs set archived_at = now()");
    expect((await db.query("select * from walkthru.get_walkthrough_home_summary()")).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
});

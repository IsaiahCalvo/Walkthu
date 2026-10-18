import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../../../..", import.meta.url)),
  migrations = join(root, "supabase/migrations");
const read = (name: string) => readFileSync(join(migrations, name), "utf8");
const OWNER = "11111111-1111-4111-8111-111111111111",
  OUTSIDER = "22222222-2222-4222-8222-222222222222",
  WT = "33333333-3333-4333-8333-333333333333",
  FLOOR = "44444444-4444-4444-8444-444444444444",
  ASSET = "55555555-5555-4555-8555-555555555555",
  NODE = "66666666-6666-4666-8666-666666666666",
  COPY = "77777777-7777-4777-8777-777777777777",
  MEDIA = "88888888-8888-4888-8888-888888888888",
  NEW_MEDIA = "99999999-9999-4999-8999-999999999999";
const page = (pageIndex: number) => ({
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex,
});
const order = [page(0), { ...page(1000001), sourcePageIndex: 0 }, page(1)];
const destination = `${OWNER}/walkthroughs/${WT}/nodes/${COPY}/media/${NEW_MEDIA}.png`;
const copies = [
  {
    floorId: FLOOR,
    sourcePageIndex: 0,
    pageIndex: 1000001,
    nodeMap: { [NODE]: COPY },
    mediaMap: {
      [MEDIA]: { id: NEW_MEDIA, path: destination, sourcePath: "original.png" },
    },
    blobMap: { "original.png": destination },
  },
];
const databases: PGlite[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});
async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(
    readFileSync(
      join(
        root,
        "apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql",
      ),
      "utf8",
    ),
  );
  await db.exec(`
  alter table public.nodes add column owner_id uuid,add column client_id text,add column version integer default 1,add column created_at timestamptz default now();
  alter table public.notes add column owner_id uuid,add column client_id text,add column version integer default 1,add column drawing_path text,add column created_at timestamptz default now();
  alter table public.media_assets add column owner_id uuid,add column client_id text,add column version integer default 1,add column local_path text,add column created_at timestamptz default now(),add column updated_at timestamptz default now();
  create table public.annotations(id uuid primary key,owner_id uuid,walkthrough_id uuid,floor_id uuid,page_index integer,kind text,stroke jsonb,client_id uuid,version integer default 1,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
  create table public.note_links(id uuid primary key,owner_id uuid,walkthrough_id uuid,note_id uuid,node_id uuid,selection jsonb,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
  create table public.audio_ranges(id uuid primary key,owner_id uuid,walkthrough_id uuid,node_id uuid,media_asset_id uuid,recording_id uuid,start_ms integer,end_ms integer,duration_ms integer,created_at timestamptz default now(),updated_at timestamptz default now(),deleted_at timestamptz);
  insert into auth.users values('${OWNER}'),('${OUTSIDER}');
  insert into public.walkthroughs(id,owner_id) values('${WT}','${OWNER}');
  insert into public.floors(id,owner_id,walkthrough_id,active_asset_id) values('${FLOOR}','${OWNER}','${WT}','${ASSET}');
  insert into public.floor_assets(id,owner_id,walkthrough_id,floor_id,kind,format) values('${ASSET}','${OWNER}','${WT}','${FLOOR}','source','pdf');
  insert into public.nodes(id,owner_id,walkthrough_id,floor_id,title,page_index,x_pct,y_pct) values('${NODE}','${OWNER}','${WT}','${FLOOR}','Wall note',0,.2,.4);
  insert into public.media_assets(id,owner_id,walkthrough_id,node_id,kind,storage_path) values('${MEDIA}','${OWNER}','${WT}','${NODE}','photo','original.png');
  insert into public.notes(id,owner_id,walkthrough_id,node_id,input_kind,text) values(gen_random_uuid(),'${OWNER}','${WT}','${NODE}','typed','{"type":"doc","content":[{"type":"image","attrs":{"src":"original.png"}}]}');
  insert into public.audio_ranges(id,owner_id,walkthrough_id,node_id,media_asset_id,recording_id,start_ms,end_ms) values(gen_random_uuid(),'${OWNER}','${WT}','${NODE}','${MEDIA}',gen_random_uuid(),100,500);
  insert into public.annotations(id,owner_id,walkthrough_id,floor_id,page_index,kind,stroke,client_id) values(gen_random_uuid(),'${OWNER}','${WT}','${FLOOR}',0,'pen','{"points":[{"xPct":0.1,"yPct":0.1}],"color":"#000000","widthPx":2,"opacity":1}',gen_random_uuid());
 `);
  await db.exec(
    read("20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql"),
  );
  await db.exec(
    `alter function public.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb) set schema private;alter function private.commit_imported_pdf_annotation_edits(uuid,uuid,uuid,uuid,uuid,integer,uuid,jsonb) rename to commit_imported_pdf_annotation_edits_internal;`,
  );
  await db.exec(read("20261017215856_walkthrough_page_display_order.sql"));
  const name = readdirSync(migrations).find((name) =>
    name.endsWith("_survey_page_operations.sql"),
  );
  if (!name) throw new Error("Missing page operations migration");
  await db.exec(read(name));
  const boundary = readdirSync(migrations).find((name) =>
    name.endsWith("_survey_page_copy_rpc_boundary.sql"),
  );
  if (!boundary) throw new Error("Missing page copy RPC boundary migration");
  await db.exec(read(boundary));
  await db.exec(
    `grant usage on schema public,auth,private to authenticated;grant select,update on public.walkthroughs to authenticated;grant select on public.floors,public.floor_assets to authenticated;set role authenticated;select set_config('request.jwt.claim.sub','${OWNER}',false);`,
  );
  return db;
}
async function copy(
  db: PGlite,
  proposals: unknown = copies,
  layout: unknown = order,
  revision = 0,
) {
  return (
    await db.query<{
      result: { status: string; revision: number; order: unknown };
    }>(
      "select public.copy_walkthrough_pages($1,$2,$3::jsonb,$4::jsonb) result",
      [WT, revision, JSON.stringify(layout), JSON.stringify(proposals)],
    )
  ).rows[0].result;
}
async function inspect(db: PGlite, query: string) {
  await db.exec("reset role");
  return (await db.query(query)).rows;
}
describe("atomic Survey page operations", () => {
  it("exposes only an authenticated invoker wrapper around the private copy transaction", async () => {
    const db = await database();
    const result = await db.query(`
      select n.nspname as schema, p.prosecdef as definer,
        has_function_privilege('authenticated',p.oid,'execute') as authenticated,
        has_function_privilege('anon',p.oid,'execute') as anon,
        has_function_privilege('service_role',p.oid,'execute') as service
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where p.proname in ('copy_walkthrough_pages','copy_walkthrough_pages_internal')
      order by n.nspname;
    `);
    expect(result.rows).toEqual([
      {
        schema: "private",
        definer: true,
        authenticated: true,
        anon: false,
        service: false,
      },
      {
        schema: "public",
        definer: false,
        authenticated: true,
        anon: false,
        service: false,
      },
    ]);
  });
  it("copies nodes, notes, files, audio ranges and strokes with independent identities", async () => {
    const db = await database();
    expect(await copy(db)).toMatchObject({ status: "saved", revision: 1 });
    const rows = await inspect(
      db,
      `select n.id,n.title,n.x_pct,n.page_index,m.id media_id,m.storage_path,t.text,r.media_asset_id from public.nodes n join public.media_assets m on m.node_id=n.id join public.notes t on t.node_id=n.id join public.audio_ranges r on r.node_id=n.id where n.id='${COPY}'`,
    );
    expect(rows).toEqual([
      expect.objectContaining({
        id: COPY,
        title: "Wall note",
        x_pct: 0.2,
        page_index: 1000001,
        media_id: NEW_MEDIA,
        storage_path: destination,
        media_asset_id: NEW_MEDIA,
        text: expect.stringContaining(destination),
      }),
    ]);
    expect(
      await inspect(
        db,
        "select page_index from public.annotations order by page_index",
      ),
    ).toEqual([{ page_index: 0 }, { page_index: 1000001 }]);
    expect(
      await inspect(
        db,
        `select storage_path from public.media_assets where id='${MEDIA}'`,
      ),
    ).toEqual([{ storage_path: "original.png" }]);
  });
  it("acknowledges a retry once and restores copies through page-order undo and redo", async () => {
    const db = await database();
    await copy(db);
    expect(await copy(db)).toMatchObject({ status: "saved", revision: 1 });
    await db.query(
      "select public.save_walkthrough_page_order($1,1,$2::jsonb)",
      [WT, JSON.stringify([page(0), page(1)])],
    );
    const restored = await db.query<{ result: { revision: number } }>(
      "select public.save_walkthrough_page_order($1,2,$2::jsonb) result",
      [WT, JSON.stringify(order)],
    );
    expect(restored.rows[0].result.revision).toBe(3);
    expect(
      await inspect(db, "select count(*)::int total from public.nodes"),
    ).toEqual([{ total: 2 }]);
  });
  it("rolls back the page order and all cloned rows when attachment mappings are stale", async () => {
    const db = await database(),
      broken = structuredClone(copies);
    broken[0].mediaMap[MEDIA].sourcePath = "changed.png";
    await expect(copy(db, broken)).rejects.toMatchObject({ code: "40001" });
    expect(
      await inspect(db, "select page_order_revision from public.walkthroughs"),
    ).toEqual([{ page_order_revision: 0 }]);
    expect(
      await inspect(db, "select count(*)::int total from public.nodes"),
    ).toEqual([{ total: 1 }]);
  });
  it("rejects unrelated actors and malformed virtual sources", async () => {
    const db = await database();
    await db.exec(
      `select set_config('request.jwt.claim.sub','${OUTSIDER}',false)`,
    );
    await expect(copy(db)).rejects.toMatchObject({ code: "42501" });
    await db.exec(
      `select set_config('request.jwt.claim.sub','${OWNER}',false)`,
    );
    await expect(
      copy(db, copies, [{ ...page(1000001), sourcePageIndex: 1.5 }, page(0)]),
    ).rejects.toMatchObject({ code: "22023" });
  });
});

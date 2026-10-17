import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OWNER = "11111111-1111-4111-8111-111111111111";
const EDITOR = "22222222-2222-4222-8222-222222222222";
const READER = "33333333-3333-4333-8333-333333333333";
const OUTSIDER = "44444444-4444-4444-8444-444444444444";
const WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const FLOOR = "66666666-6666-4666-8666-666666666666";
const ASSET = "77777777-7777-4777-8777-777777777777";
const FOREIGN_FLOOR = "88888888-8888-4888-8888-888888888888";
const FOREIGN_ASSET = "99999999-9999-4999-8999-999999999999";
const page = (pageIndex: number) => ({
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex,
});
const migration = readFileSync(
  join(
    fileURLToPath(new URL("../../../..", import.meta.url)),
    "supabase/migrations/20261017215856_walkthrough_page_display_order.sql",
  ),
  "utf8",
);
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function database(actor = OWNER) {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.walkthroughs(id uuid primary key, owner_id uuid not null, deleted_at timestamptz);
    create table public.floors(id uuid primary key, walkthrough_id uuid not null references public.walkthroughs, active_asset_id uuid, deleted_at timestamptz);
    create table public.floor_assets(id uuid primary key, floor_id uuid not null references public.floors, deleted_at timestamptz);
    create table private.access(actor_id uuid, walkthrough_id uuid, can_write boolean);
    create function private.current_user_can_write_walkthrough(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select 1 from public.walkthroughs w where w.id=p_id and w.deleted_at is null and (w.owner_id=auth.uid() or exists(select 1 from private.access a where a.actor_id=auth.uid() and a.walkthrough_id=w.id and a.can_write)))
    $$;
    create function private.can_read(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
      select exists(select 1 from public.walkthroughs w where w.id=p_id and (w.owner_id=auth.uid() or exists(select 1 from private.access a where a.actor_id=auth.uid() and a.walkthrough_id=w.id)))
    $$;
    alter table public.walkthroughs enable row level security;
    create policy readable on public.walkthroughs for select to authenticated using(private.can_read(id));
    create policy writable on public.walkthroughs for update to authenticated using(private.current_user_can_write_walkthrough(id)) with check(private.current_user_can_write_walkthrough(id));
    alter table public.floors enable row level security;
    create policy readable on public.floors for select to authenticated using(private.can_read(walkthrough_id));
    alter table public.floor_assets enable row level security;
    create policy readable on public.floor_assets for select to authenticated using(exists(select 1 from public.floors f where f.id=floor_id));
    grant usage on schema auth, private to authenticated;
    grant select, update on public.walkthroughs to authenticated;
    grant select on public.floors, public.floor_assets to authenticated;
    insert into public.walkthroughs values ('${WALKTHROUGH}', '${OWNER}', null), ('${OUTSIDER}', '${OUTSIDER}', null);
    insert into public.floors values ('${FLOOR}', '${WALKTHROUGH}', '${ASSET}', null), ('${FOREIGN_FLOOR}', '${OUTSIDER}', '${FOREIGN_ASSET}', null);
    insert into public.floor_assets values ('${ASSET}', '${FLOOR}', null), ('${FOREIGN_ASSET}', '${FOREIGN_FLOOR}', null);
    insert into private.access values ('${EDITOR}', '${WALKTHROUGH}', true), ('${READER}', '${WALKTHROUGH}', false);
  `);
  await db.exec(migration);
  const root=fileURLToPath(new URL("../../../..",import.meta.url)),name=readdirSync(join(root,"supabase/migrations")).find(name=>name.endsWith("_survey_page_delete_restore.sql"));
  if(!name)throw new Error("Missing page deletion migration");
  await db.exec(readFileSync(join(root,"supabase/migrations",name),"utf8"));
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${actor}', false);`,
  );
  return db;
}

async function save(db: PGlite, order: unknown, revision = 0) {
  const result = await db.query<{
    result: { status: string; revision: number; order: unknown };
  }>(
    "select public.save_walkthrough_page_order($1::uuid,$2::integer,$3::jsonb) as result",
    [WALKTHROUGH, revision, JSON.stringify(order)],
  );
  return result.rows[0].result;
}

describe("persisted page order", () => {
  it("commits atomically, recognizes an acknowledged retry and refuses a stale overwrite", async () => {
    const db = await database();
    const order = [page(2), page(0), page(1)];
    expect(await save(db, order)).toEqual({
      status: "saved",
      revision: 1,
      order,
    });
    expect(await save(db, order)).toEqual({
      status: "saved",
      revision: 1,
      order,
    });
    expect(await save(db, [page(1), page(0), page(2)])).toEqual({
      status: "conflict",
      revision: 1,
      order,
    });
    const rows = await db.query<{ page_order: unknown }>(
      "select page_order from public.walkthroughs where id=$1",
      [WALKTHROUGH],
    );
    expect(rows.rows[0].page_order).toEqual(order);
  });

  it("saves page deletion and restoration with revisions and rejects a fully hidden document",async()=>{
    const db=await database(),hidden=[page(0),{...page(1),hidden:true}];
    expect(await save(db,hidden)).toMatchObject({status:"saved",revision:1,order:hidden});
    expect(await save(db,[page(0),page(1)],1)).toMatchObject({status:"saved",revision:2});
    for(const invalid of [[{...page(0),hidden:true}],[{...page(0),hidden:false},page(1)],[{...page(0),hidden:"true"},page(1)]]) await expect(save(db,invalid,2)).rejects.toMatchObject({code:"22023"});
  });

  it("uses existing write access for editors and rejects read-only or unrelated actors", async () => {
    expect(
      await save(await database(EDITOR), [page(1), page(0)]),
    ).toMatchObject({ status: "saved", revision: 1 });
    for (const actor of [READER, OUTSIDER])
      await expect(
        save(await database(actor), [page(1), page(0)]),
      ).rejects.toMatchObject({ code: "42501" });
  });

  it("rejects foreign, replaced, duplicate and malformed identities without changing the order", async () => {
    const db = await database();
    for (const order of [
      [{ floorId: FOREIGN_FLOOR, assetId: FOREIGN_ASSET, pageIndex: 0 }],
      [{ ...page(0), assetId: FOREIGN_ASSET }],
      [page(0), page(0)],
      [{ ...page(0), pageIndex: 1.5 }],
      [{ ...page(0), extra: true }],
      Array.from({ length: 2001 }, (_, index) => page(index)),
    ])
      await expect(save(db, order)).rejects.toMatchObject({ code: "22023" });
    expect(await save(db, [])).toEqual({
      status: "saved",
      revision: 0,
      order: [],
    });
  });

  it("keeps the RPC invoker-only and unavailable to anonymous callers", async () => {
    const db = await database();
    const info = await db.query<{
      definer: boolean;
      anon: boolean;
      authenticated: boolean;
    }>(
      "select prosecdef as definer, has_function_privilege('anon',oid,'EXECUTE') as anon, has_function_privilege('authenticated',oid,'EXECUTE') as authenticated from pg_proc where oid='public.save_walkthrough_page_order(uuid,integer,jsonb)'::regprocedure",
    );
    expect(info.rows[0]).toEqual({
      definer: false,
      anon: false,
      authenticated: true,
    });
  });
});

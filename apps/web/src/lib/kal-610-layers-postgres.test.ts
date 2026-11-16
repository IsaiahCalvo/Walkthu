import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261116060000_kal_610_annotation_layers.sql"),
  "utf8",
);
const databases: PGlite[] = [];
const walkthroughId = "00000000-0000-4000-8000-000000000001";

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

// Stand-ins for Supabase's auth.uid(), the write check and the older stroke rules.
async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create table private.who (uid uuid, can_write boolean);
    insert into private.who values ('00000000-0000-4000-8000-0000000000aa', true);
    create function auth.uid() returns uuid language sql stable as $$ select uid from private.who $$;
    create function private.current_user_can_write_walkthrough(p uuid) returns boolean
      language sql stable as $$ select can_write from private.who $$;
    create table public.walkthroughs (id uuid primary key, deleted_at timestamptz);
    insert into public.walkthroughs (id) values ('${walkthroughId}');
    create function private.annotation_stroke_point_count(p jsonb) returns integer
    language plpgsql immutable set search_path = '' as $$
    begin
      if exists (select 1 from jsonb_object_keys(p) k where k not in ('points','color')) then return -1; end if;
      return jsonb_array_length(p->'points');
    end $$;
  `);
  await db.exec(migration);
  const save = async (revision: number, layers: unknown) => {
    const result = await db.query<{ r: { status: string; revision: number; layers: unknown } }>(
      "select public.save_walkthrough_annotation_layers($1, $2, $3::jsonb) as r",
      [walkthroughId, revision, JSON.stringify(layers)],
    );
    return result.rows[0]!.r;
  };
  const count = async (stroke: unknown) =>
    (
      await db.query<{ n: number }>("select private.annotation_stroke_point_count($1::jsonb) as n", [
        JSON.stringify(stroke),
      ])
    ).rows[0]!.n;
  return { db, save, count };
}

const two = {
  layers: [
    { id: "default", name: "Default layer", visible: true },
    { id: "layer-1", name: "Layer 1", visible: false },
  ],
  pdfOpacity: 0.5,
};

describe("KAL-610 layers in the database", () => {
  it("saves with a revision and reports a stale save as a conflict", async () => {
    const { save } = await database();
    expect(await save(0, two)).toMatchObject({ status: "saved", revision: 1, layers: two });
    // The same list again changes nothing.
    expect(await save(0, two)).toMatchObject({ status: "saved", revision: 1 });
    const one = { layers: [two.layers[0]], pdfOpacity: 1 };
    expect(await save(0, one)).toMatchObject({ status: "conflict", revision: 1, layers: two });
    expect(await save(1, one)).toMatchObject({ status: "saved", revision: 2, layers: one });
  });

  it("refuses bad lists and writers without access", async () => {
    const { db, save } = await database();
    await expect(save(0, { layers: [{ id: "x", name: "X", visible: true }], pdfOpacity: 1 })).rejects.toThrow(
      /default layer/,
    );
    await expect(save(0, { ...two, pdfOpacity: 2 })).rejects.toThrow(/Invalid layers/);
    await expect(save(0, { layers: [...two.layers, two.layers[1]], pdfOpacity: 1 })).rejects.toThrow(/Invalid layer/);
    await expect(save(0, { ...two, extra: 1 })).rejects.toThrow(/Invalid layers/);
    await db.exec("update private.who set can_write = false");
    await expect(save(0, two)).rejects.toThrow(/not writable/);
  });

  it("lets a mark name its layer and keeps the older rules", async () => {
    const { count } = await database();
    expect(await count({ points: [1, 2] })).toBe(2);
    expect(await count({ points: [1, 2], layerId: "layer-1" })).toBe(2);
    expect(await count({ points: [1, 2], layerId: "bad id" })).toBe(-1);
    expect(await count({ points: [1, 2], layerId: 3 })).toBe(-1);
    expect(await count({ points: [1, 2], other: 1 })).toBe(-1);
  });
});

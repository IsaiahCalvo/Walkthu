import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261116050000_kal_610_hatch_curve_group.sql"),
  "utf8",
);
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

// The older rules know none of the new keys: they stand in for the real chain.
async function database() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create function private.annotation_stroke_point_count(p jsonb) returns integer
    language plpgsql immutable set search_path = '' as $$
    begin
      if exists (select 1 from jsonb_object_keys(p) k where k not in ('points','geometry','color','shape','measure')) then return -1; end if;
      if p ? 'shape' and exists (select 1 from jsonb_object_keys(p->'shape') k where k not in ('kind','fillColor')) then return -1; end if;
      return jsonb_array_length(p->'points');
    end $$;
  `);
  await db.exec(migration);
  return async (stroke: unknown) => {
    const result = await db.query<{ n: number }>(
      "select private.annotation_stroke_point_count($1::jsonb) as n",
      [JSON.stringify(stroke)],
    );
    return result.rows[0]!.n;
  };
}

describe("KAL-610 stroke rules in the database", () => {
  it("accepts hatch, curve and group and keeps every older rule", async () => {
    const count = await database();
    const rect = { points: [1, 2, 3], shape: { kind: "rect" } };
    expect(await count(rect)).toBe(3);
    expect(await count({ ...rect, shape: { kind: "rect", hatch: "crosshatch", fillColor: "#fff" } })).toBe(3);
    expect(await count({ ...rect, shape: { kind: "line", hatch: "grid" } })).toBe(-1);
    expect(await count({ ...rect, shape: { kind: "rect", hatch: "dots" } })).toBe(-1);
    expect(await count({ ...rect, shape: { kind: "rect", hatch: "grid" }, measure: {} })).toBe(-1);
    const curve = { points: [1, 2, 3, 4, 5], shape: { kind: "polyline", spline: { step: 2 } } };
    expect(await count(curve)).toBe(5);
    expect(await count({ ...curve, points: [1, 2, 3, 4] })).toBe(-1);
    expect(await count({ ...curve, shape: { kind: "polyline", spline: { step: 2, bend: true } } })).toBe(-1);
    expect(await count({ ...curve, shape: { kind: "polygon", spline: { step: 2 } } })).toBe(-1);
    expect(await count({ ...rect, groupId: "0b7f3c1e-1234-4abc-8def-0123456789ab" })).toBe(3);
    expect(await count({ ...rect, groupId: "0B7F3C1E-1234-4ABC-8DEF-0123456789AB" })).toBe(-1);
    expect(await count({ ...rect, other: 1 })).toBe(-1);
  });
});

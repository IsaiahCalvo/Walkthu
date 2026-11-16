import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261116080000_kal_610_inserted_images.sql"),
  "utf8",
);
let db: PGlite;

// A stand-in for the older stroke rules: they know points, color and shape only.
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create function private.annotation_stroke_point_count(p jsonb) returns integer
    language plpgsql immutable set search_path = '' as $$
    begin
      if exists (select 1 from jsonb_object_keys(p) k where k not in ('points','color','shape')) then return -1; end if;
      return jsonb_array_length(p->'points');
    end $$;
  `);
  await db.exec(migration);
}, 30_000);
afterAll(() => db.close());

async function count(stroke: unknown) {
  const result = await db.query<{ n: number }>("select private.annotation_stroke_point_count($1::jsonb) as n", [
    JSON.stringify(stroke),
  ]);
  return result.rows[0]!.n;
}

const ring = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.3, yPct: 0.1 },
  { xPct: 0.3, yPct: 0.2 },
  { xPct: 0.1, yPct: 0.2 },
  { xPct: 0.1, yPct: 0.1 },
];
const image = { src: "data:image/png;base64,iVBORw0KGgo=", width: 40, height: 20 };
const mark = { points: ring, color: "#000000", shape: { kind: "rect" }, image };

describe("KAL-610 images in the database", () => {
  it("takes a rect mark with a picture and strips it for the older rules", async () => {
    expect(await count(mark)).toBe(5);
    expect(await count({ ...mark, image: { ...image, src: "data:image/jpeg;base64,/9j/4AAQ" } })).toBe(5);
    // Marks without a picture still reach the older rules unchanged.
    expect(await count({ points: ring, color: "#000000" })).toBe(5);
  });

  it("refuses bad pictures", async () => {
    for (const bad of [
      { ...image, src: "data:image/svg+xml;base64,PHN2Zz4=" },
      { ...image, src: "https://example.com/a.png" },
      { ...image, src: `data:image/png;base64,${"A".repeat(360_000)}` },
      { ...image, width: 0 },
      { ...image, height: 1601 },
      { ...image, width: 1.5 },
      { ...image, extra: true },
      "picture",
    ]) {
      expect(await count({ ...mark, image: bad })).toBe(-1);
    }
    expect(await count({ ...mark, shape: { kind: "ellipse" } })).toBe(-1);
    expect(await count({ ...mark, points: ring.slice(0, 4) })).toBe(-1);
    expect(await count({ ...mark, text: { kind: "text", value: "x", fontSizePx: 12 } })).toBe(-1);
  });
});

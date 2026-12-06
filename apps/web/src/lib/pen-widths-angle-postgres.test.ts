import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";

// GitHub #709 / #710: the database turned down Pro and Calligraphy pen strokes
// and angle measures. The stand-in below plays the older stroke rules: they
// know no pen fields and only length, area and perimeter measures.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261206160000_pen_widths_and_angle_measure.sql"),
  "utf8",
);

const olderRules = (schema: string) => `
  create schema ${schema};
  create function ${schema}.annotation_stroke_point_count(p_stroke jsonb) returns integer
  language plpgsql immutable set search_path = '' as $$
  begin
    if exists (select 1 from jsonb_object_keys(p_stroke) k
               where k not in ('points','geometry','color','opacity','widthPx','shape','measure')) then
      return -1;
    end if;
    if p_stroke ? 'measure' and not (
      (p_stroke#>>'{measure,kind}' = 'length' and p_stroke#>>'{shape,kind}' in ('line','polyline'))
      or (p_stroke#>>'{measure,kind}' in ('area','perimeter') and p_stroke#>>'{shape,kind}' = 'polygon')
    ) then
      return -1;
    end if;
    return jsonb_array_length(p_stroke->'points');
  end $$;
`;

const pts = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.2, yPct: 0.25 },
  { xPct: 0.3, yPct: 0.1 },
];
const basic = {
  points: pts,
  geometry: { type: "centerline", segments: [pts] },
  color: "#000000",
  opacity: 1,
  widthPx: 3,
};
const pro = { ...basic, penType: "pro", penWidths: [0.6, 1.2, 0.9] };
const calligraphy = { ...basic, penType: "calligraphy", penWidths: [1.8, 0.5, 1] };
const angle = { ...basic, shape: { kind: "polyline" }, measure: { kind: "angle" } };

describe.each(["walkthru_private", "private"])("pen widths and angles in %s", (schema) => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;`);
    await db.exec(olderRules(schema));
    await db.exec(migration);
    // A second run keeps the saved older rules instead of wrapping itself.
    await db.exec(migration);
  }, 30_000);
  afterAll(() => db.close());

  async function count(stroke: unknown) {
    const result = await db.query<{ n: number }>(
      `select ${schema}.annotation_stroke_point_count($1::jsonb) as n`,
      [JSON.stringify(stroke)],
    );
    return result.rows[0]!.n;
  }

  it("keeps Pro and Calligraphy pen strokes the app sends", async () => {
    // What the app actually sends is what the database must take.
    for (const stroke of [pro, calligraphy, { ...basic, penType: "basic" }]) {
      const normalized = normalizeAnnotationStroke(stroke);
      expect(normalized.ok).toBe(true);
      expect(await count(normalized.ok ? normalized.value : null)).toBe(3);
    }
    expect(await count(basic)).toBe(3);
  });

  it("keeps an angle measure on a polyline, with or without a scale", async () => {
    expect(await count(angle)).toBe(3);
    const scale = { ptPerUnit: 72, unit: "ft", label: '1" = 1\'' };
    expect(await count({ ...angle, measure: { kind: "angle", scale } })).toBe(3);
    // Other measures reach the older rules unchanged.
    expect(await count({ ...angle, measure: { kind: "length" } })).toBe(3);
  });

  it("still turns down what the app would turn down", async () => {
    for (const bad of [
      { ...pro, penType: "brush" },
      { ...pro, penType: 3 },
      { ...pro, penWidths: [1, 1] },
      { ...pro, penWidths: [1, 0, 1] },
      { ...pro, penWidths: [1, 5.5, 1] },
      { ...pro, penWidths: [1, "1", 1] },
      { ...pro, penWidths: "wide" },
      { ...pro, geometry: { type: "outline", polygons: [[pts]] } },
      { ...angle, shape: { kind: "line" } },
      { ...angle, shape: undefined },
      { ...angle, measure: { kind: "angle", extra: 1 } },
      { ...basic, measure: { kind: "volume" }, shape: { kind: "polyline" } },
    ]) {
      expect(await count(bad), JSON.stringify(bad)).toBe(-1);
    }
  });

  it("keeps the older rules under their saved name, closed to app roles", async () => {
    const saved = await db.query<{ n: number }>(
      `select ${schema}.annotation_stroke_point_count_before_pen_widths($1::jsonb) as n`,
      [JSON.stringify(pro)],
    );
    expect(saved.rows[0]!.n).toBe(-1);
    const grants = await db.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', '${schema}.annotation_stroke_point_count_before_pen_widths(jsonb)', 'execute') as ok`,
    );
    expect(grants.rows[0]!.ok).toBe(false);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";

// KAL-990: "Set page scale" saves how lengths read (units, rounding, what was
// typed). The stand-in plays the older rule: a scale is exactly three keys.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(
  join(repoRoot, "supabase/migrations/20261223060000_kal_990_measure_number_formats.sql"),
  "utf8",
);

const olderRules = (schema: string) => `
  create schema ${schema};
  create function ${schema}.annotation_stroke_point_count(p_stroke jsonb) returns integer
  language plpgsql immutable set search_path = '' as $$
  declare s jsonb;
  begin
    foreach s in array array[p_stroke#>'{measure,scale}', p_stroke->'pageScale'] loop
      if s is not null and (
        not (s ?& array['ptPerUnit','unit','label'])
        or exists (select 1 from jsonb_object_keys(s) k where k not in ('ptPerUnit','unit','label'))
      ) then
        return -1;
      end if;
    end loop;
    return jsonb_array_length(p_stroke->'points');
  end $$;
`;

const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.4, yPct: 0.1 }];
const line = {
  points,
  geometry: { type: "centerline", segments: [points] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
  shape: { kind: "line" },
};
const plain = { ptPerUnit: 18, unit: "ft", label: `1/4" = 1'` };
const formatted = { ...plain, display: "ftin", precision: 4 };
const typed = { ...formatted, custom: { paper: "1", paperUnit: "in", real: `8' 6"`, title: "Lobby" } };

describe.each(["walkthru_private", "private"])("measure scale formats in %s", (schema) => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(olderRules(schema));
    await db.exec(migration);
    // A second run keeps the saved older rules instead of wrapping itself.
    await db.exec(migration);
  }, 30_000);
  afterAll(() => db.close());

  const count = async (stroke: unknown) =>
    (
      await db.query<{ n: number }>(`select ${schema}.annotation_stroke_point_count($1::jsonb) as n`, [
        JSON.stringify(stroke),
      ])
    ).rows[0]!.n;
  const measured = (scale: unknown) => ({ ...line, measure: { kind: "length", scale } });

  it("keeps every scale the app sends, on a measurement and on a page", async () => {
    for (const scale of [plain, formatted, typed, { ...plain, display: "m", precision: 0 }]) {
      const normalized = normalizeAnnotationStroke(measured(scale));
      expect(normalized.ok).toBe(true);
      if (normalized.ok) {
        expect(normalized.value.measure?.scale).toEqual(scale);
        expect(await count(normalized.value)).toBe(2);
      }
      expect(await count({ ...line, pageScale: scale })).toBe(2);
    }
    expect(await count(line)).toBe(2);
  });

  it("turns down what the app also turns down", async () => {
    for (const scale of [
      { ...plain, display: "ftin" },
      { ...plain, precision: 4 },
      { ...plain, custom: typed.custom },
      { ...formatted, display: "furlong" },
      { ...formatted, precision: 3 },
      { ...plain, display: "m", precision: 8 },
      { ...typed, custom: { ...typed.custom, paperUnit: "ft" } },
      { ...typed, custom: { ...typed.custom, extra: "x" } },
      { ...typed, custom: { ...typed.custom, real: 8 } },
      { ...typed, custom: "8 ft" },
      { ...formatted, extra: 1 },
    ]) {
      expect(normalizeAnnotationStroke(measured(scale)).ok, JSON.stringify(scale)).toBe(false);
      expect(await count(measured(scale)), JSON.stringify(scale)).toBe(-1);
      expect(await count({ ...line, pageScale: scale }), JSON.stringify(scale)).toBe(-1);
    }
  });

  it("only the database itself can call the saved older rules", async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('authenticated', '${schema}.annotation_stroke_point_count_before_scale_format(jsonb)', 'execute') as ok`,
    );
    expect(rows[0]!.ok).toBe(false);
  });
});

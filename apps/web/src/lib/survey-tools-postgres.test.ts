import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// KAL-1000: the marks Survey's measure and insert tools make, and page pins.
// The stand-in plays the older rules: only the older keys and measure kinds.
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migration = readFileSync(join(repoRoot, "supabase/migrations/20261224100000_kal_1000_survey_tools.sql"), "utf8");
const W = "00000000-0000-4000-8000-000000000001";
const F = "00000000-0000-4000-8000-000000000002";
const F2 = "00000000-0000-4000-8000-000000000003";
const OWNER = "00000000-0000-4000-8000-0000000000aa";

const p = (xPct: number, yPct: number) => ({ xPct, yPct });
const mark = (kind: string, points: { xPct: number; yPct: number }[], more: object = {}) => ({
  points,
  geometry: { type: "centerline", segments: [points] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
  shape: { kind },
  ...more,
});
const line = [p(0.1, 0.1), p(0.4, 0.1)];
const run = [p(0.1, 0.1), p(0.4, 0.1), p(0.4, 0.4)];
const ring = [...run, p(0.1, 0.1)];
const box = [p(0.1, 0.1), p(0.4, 0.1), p(0.4, 0.4), p(0.1, 0.4), p(0.1, 0.1)];
const image = { src: "data:image/png;base64,AAAA", width: 32, height: 32 };
const counter = { seriesId: "s1", createdAt: 1, seriesStart: 1, displayNumber: 3, pointerAngle: 225, seriesName: "Cameras", numberColor: "#FFFFFF" };
const audio = { src: "data:audio/webm;codecs=opus;base64,AAAA", durationMs: 1200, name: "Audio note" };

describe.each([
  ["walkthru", "walkthru_private"],
  ["public", "private"],
])("Survey's tools in %s", (schema, priv) => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema if not exists ${schema}; create schema ${priv};
      create table auth.users (id uuid primary key);
      insert into auth.users values ('${OWNER}');
      create table ${priv}.who (can_write boolean);
      insert into ${priv}.who values (true);
      create function auth.uid() returns uuid language sql stable as $$ select '${OWNER}'::uuid $$;
      create function ${priv}.current_user_can_write_walkthrough(p uuid) returns boolean language sql stable as $$ select can_write from ${priv}.who $$;
      create function ${priv}.annotation_comment_clean_mentions(w uuid, m uuid[]) returns uuid[] language sql stable as $$ select coalesce(m, '{}') $$;
      create table ${schema}.floors (id uuid primary key, walkthrough_id uuid);
      insert into ${schema}.floors values ('${F}', '${W}'), ('${F2}', '${W}');
      create table ${schema}.annotation_comments (
        id uuid primary key default gen_random_uuid(), walkthrough_id uuid not null, thread_id uuid, annotation_id uuid,
        floor_id uuid not null, page_index integer not null, author_id uuid, body text not null, mentions uuid[] not null default '{}',
        created_at timestamptz default now(), deleted_at timestamptz, imported_mark jsonb);
      create table ${priv}.annotation_mutation_receipts (result_metadata jsonb,
        constraint annotation_mutation_receipts_result_metadata_size check (result_metadata is null or octet_length(convert_to(result_metadata::text, 'UTF8')) <= 524288));
      create function ${priv}.mutate_saved_annotations_internal(n integer) returns boolean language plpgsql as $$ begin return n <= 524288; end $$;
      create function ${priv}.annotation_stroke_point_count(p_stroke jsonb) returns integer language plpgsql immutable as $$
      begin
        if exists (select 1 from jsonb_object_keys(p_stroke) k where k not in ('points','geometry','color','opacity','widthPx','shape','measure','image'))
           or exists (select 1 from jsonb_object_keys(coalesce(p_stroke->'measure', '{}')) k where k not in ('kind','scale'))
           or coalesce(p_stroke#>>'{measure,kind}', 'length') not in ('length','area','perimeter','angle') then
          return -1;
        end if;
        return jsonb_array_length(p_stroke->'points');
      end $$;
    `);
    await db.exec(migration);
    // A second run changes nothing and does not wrap itself.
    await db.exec(migration);
  }, 60_000);
  afterAll(() => db.close());

  const count = async (stroke: unknown) =>
    (await db.query<{ n: number }>(`select ${priv}.annotation_stroke_point_count($1::jsonb) as n`, [JSON.stringify(stroke)])).rows[0]!.n;

  it("takes every new mark", async () => {
    const good = [
      mark("line", line, { measure: { kind: "length", dim: { leader: 12, caption: "above", size: 9, color: "#E11D2E", bg: "#FFFFFF", bgOpacity: 0.5, captionOffset: { x: 3, y: -4 }, captionTurn: 90 } } }),
      mark("polyline", run, { measure: { kind: "polylength", segments: "upright", captionSize: 16, ownScale: true } }),
      mark("polygon", ring, { measure: { kind: "wallArea", depth: 9, label: "North", fields: ["label", "wallArea", "depth"] } }),
      mark("polygon", ring, { measure: { kind: "volume", depth: 0.5 } }),
      mark("rect", box, { link: { kind: "url", href: "https://example.com/a", style: "dashed" } }),
      mark("rect", box, { link: { kind: "page", floorId: F, pageIndex: 2 } }),
      mark("rect", box, { link: { kind: "area", floorId: F, pageIndex: 0, rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, style: "none" } }),
      mark("rect", box, { image, audio }),
      mark("ellipse", box, { counter }),
      mark("line", line, { measure: { kind: "length" } }),
    ];
    for (const stroke of good) expect(await count(stroke), JSON.stringify(stroke)).toBe(stroke.points.length);
  });

  it("refuses what is not one of them", async () => {
    const bad = [
      mark("line", line, { measure: { kind: "polylength" } }),
      mark("polygon", ring, { measure: { kind: "volume" } }),
      mark("polygon", ring, { measure: { kind: "area", depth: 4 } }),
      mark("polygon", ring, { measure: { kind: "wallArea", depth: 0 } }),
      mark("polygon", ring, { measure: { kind: "area", segments: "inline" } }),
      mark("line", line, { measure: { kind: "length", other: 1 } }),
      mark("rect", box, { link: { kind: "url", href: "javascript:alert(1)" } }),
      mark("rect", box, { link: { kind: "page", floorId: F, pageIndex: -1 } }),
      mark("rect", box, { link: { kind: "area", floorId: F, pageIndex: 0 } }),
      mark("ellipse", box, { link: { kind: "url", href: "https://a.b" } }),
      mark("rect", box, { audio }),
      mark("rect", box, { image, audio: { ...audio, src: "data:text/html;base64,AAAA" } }),
      mark("rect", box, { counter }),
      mark("ellipse", box, { counter: { ...counter, displayNumber: 1.5 } }),
    ];
    for (const stroke of bad) expect(await count(stroke), JSON.stringify(stroke)).toBe(-1);
  });

  it("lets one save hold an audio note", async () => {
    const { rows } = await db.query<{ ok: boolean }>(`select ${priv}.mutate_saved_annotations_internal(900000) as ok`);
    expect(rows[0]!.ok).toBe(true);
    await db.query(`insert into ${priv}.annotation_mutation_receipts values ($1::jsonb)`, [JSON.stringify({ a: "x".repeat(900_000) })]);
    await expect(
      db.query(`insert into ${priv}.annotation_mutation_receipts values ($1::jsonb)`, [JSON.stringify({ a: "x".repeat(1_100_000) })]),
    ).rejects.toThrow();
  });

  it("drops, numbers, moves and closes page pins", async () => {
    const add = async (kind: string, id: string | null = null, x = 0.5) =>
      (await db.query<Record<string, unknown>>(`select * from ${schema}.add_page_pin($1,$2,0,$3,0.25,$4,' Fix it ',null,'{}',$5)`, [W, F, x, kind, id])).rows[0]!;
    const id = "11111111-1111-4111-8111-111111111111";
    expect(await add("issue", id)).toMatchObject({ id, pin_kind: "issue", pin_status: "draft", pin_number: 1, body: "Fix it", pin_x: 0.5 });
    // Sent again after a dropped connection: the same pin, no new number.
    expect(await add("issue", id)).toMatchObject({ id, pin_number: 1 });
    expect(await add("issue")).toMatchObject({ pin_number: 2 });
    expect(await add("task")).toMatchObject({ pin_number: 1 });
    const note = await add("comment");
    expect(note).toMatchObject({ pin_status: null, pin_number: null });
    await expect(add("issue", null, 1.2)).rejects.toThrow(/spot/);

    const update = async (args: unknown[]) =>
      (await db.query<Record<string, unknown>>(`select * from ${schema}.update_page_pin($1,$2,$3,$4,$5,$6)`, args)).rows[0]!;
    expect(await update([id, F2, 3, 0.1, 0.2, "closed"])).toMatchObject({ floor_id: F2, page_index: 3, pin_x: 0.1, pin_y: 0.2, pin_status: "closed" });
    await expect(update([note.id, null, null, null, null, "open"])).rejects.toThrow(/no status/);
    await expect(update([id, null, null, null, null, "on-hold"])).rejects.toThrow();

    await db.exec(`update ${priv}.who set can_write = false`);
    await expect(add("issue")).rejects.toThrow(/not found/);
    await expect(update([id, null, null, null, null, "open"])).rejects.toThrow(/not found/);
  });
});

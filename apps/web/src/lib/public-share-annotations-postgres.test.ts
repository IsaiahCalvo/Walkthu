import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Walkthru #574: public share links include saved plan annotations without
// exposing deleted annotations, deleted-floor annotations, hidden-layer
// annotations, other walkthroughs, or owner-only columns, while keeping
// revoked/expired/deleted links dead and execution restricted to service_role.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const baselineSql = read("apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql");
const publicShareAnnotationsSql = read(
  "supabase/migrations/20261202020000_public_share_annotations.sql",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const WALK = "22222222-2222-4222-8222-222222222222";
const OTHER_WALK = "33333333-3333-4333-8333-333333333333";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const DELETED_FLOOR = "55555555-5555-4555-8555-555555555555";
const OTHER_FLOOR = "66666666-6666-4666-8666-666666666666";
const ANN_LIVE = "77777777-7777-4777-8777-777777777771";
const ANN_NULL_FLOOR = "77777777-7777-4777-8777-777777777772";
const ANN_DELETED = "77777777-7777-4777-8777-777777777773";
const ANN_DELETED_FLOOR = "77777777-7777-4777-8777-777777777774";
const ANN_OTHER_WALK = "77777777-7777-4777-8777-777777777775";
const ANN_HIDDEN_LAYER = "77777777-7777-4777-8777-777777777776";
const ANN_DELETED_LAYER = "77777777-7777-4777-8777-777777777777";
const ANN_VISIBLE_NAMED_LAYER = "77777777-7777-4777-8777-777777777778";
const CLIENT_ID = "88888888-8888-4888-8888-888888888888";

const databases: PGlite[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function createDatabase() {
  const db = new PGlite();
  databases.push(db);
  await db.exec(baselineSql);
  await db.exec(`
    alter table public.walkthroughs
      add column if not exists page_order jsonb not null default '[]'::jsonb,
      add column if not exists annotation_layers jsonb not null default '{}'::jsonb;
    create table public.imported_pdf_annotation_edits (
      walkthrough_id uuid not null,
      floor_id uuid not null,
      asset_id uuid not null,
      source_asset_id uuid not null,
      page_index integer not null,
      source_annotation_id text not null,
      left_pct double precision not null,
      top_pct double precision not null,
      width_pct double precision not null,
      height_pct double precision not null,
      rotation_deg double precision not null,
      hidden boolean not null default false,
      style jsonb,
      copy_source_id text,
      copy_origin text,
      revision integer not null default 1,
      updated_at timestamptz not null default now()
    );
    create table public.annotations (
      id uuid primary key,
      owner_id uuid not null,
      walkthrough_id uuid not null,
      floor_id uuid,
      page_index integer not null,
      kind text not null,
      stroke jsonb not null,
      client_id uuid not null,
      version integer not null default 1,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      deleted_at timestamptz
    );
  `);
  await db.exec(publicShareAnnotationsSql);

  const layersJson = JSON.stringify({
    layers: [
      { id: "default", name: "Default layer", visible: true },
      { id: "internal", name: "Internal", visible: false },
      { id: "field", name: "Field", visible: true },
    ],
    pdfOpacity: 1,
  });
  await db.query("insert into auth.users(id) values ($1)", [OWNER]);
  await db.query(
    `insert into public.walkthroughs(id, owner_id, name, page_order, annotation_layers) values
       ($2, $1, 'Main Walk', '[]'::jsonb, $4::jsonb),
       ($3, $1, 'Other Walk', '[]'::jsonb, '{}'::jsonb)`,
    [OWNER, WALK, OTHER_WALK, layersJson],
  );
  await db.query(
    `insert into public.floors(id, owner_id, walkthrough_id, name, level_index, deleted_at) values
       ($1, $4, $5, 'Floor 1', 0, null),
       ($2, $4, $5, 'Deleted Floor', 1, now()),
       ($3, $4, $6, 'Other Floor', 0, null)`,
    [FLOOR, DELETED_FLOOR, OTHER_FLOOR, OWNER, WALK, OTHER_WALK],
  );
  await db.query(
    `insert into public.share_links(token_hash, walkthrough_id, expires_at) values (
       encode(extensions.digest('live-token', 'sha256'), 'hex'),
       $1,
       now() + interval '7 days'
     )`,
    [WALK],
  );

  const stroke = (value: string, layerId?: string) =>
    JSON.stringify({
      points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }],
      color: "#d92d20",
      opacity: 1,
      widthPx: 2,
      ...(layerId ? { layerId } : {}),
      text: { kind: "text", value, fontSizePx: 18 },
    });

  const rows: Array<[string, string, string | null, string, string, string | null]> = [
    [ANN_LIVE, WALK, FLOOR, stroke("Install camera above Door 4.2"), "2026-12-02T00:01:00Z", null],
    [ANN_NULL_FLOOR, WALK, null, stroke("Legacy null-floor note"), "2026-12-02T00:02:00Z", null],
    [ANN_DELETED, WALK, FLOOR, stroke("Soft deleted mark"), "2026-12-02T00:03:00Z", "2026-12-02T00:10:00Z"],
    [ANN_DELETED_FLOOR, WALK, DELETED_FLOOR, stroke("Deleted floor mark"), "2026-12-02T00:04:00Z", null],
    [ANN_OTHER_WALK, OTHER_WALK, OTHER_FLOOR, stroke("Other walkthrough mark"), "2026-12-02T00:05:00Z", null],
    [ANN_HIDDEN_LAYER, WALK, FLOOR, stroke("Internal hidden layer note", "internal"), "2026-12-02T00:06:00Z", null],
    [ANN_DELETED_LAYER, WALK, FLOOR, stroke("Falls back to default layer", "deleted-layer-id"), "2026-12-02T00:07:00Z", null],
    [ANN_VISIBLE_NAMED_LAYER, WALK, FLOOR, stroke("Visible named layer note", "field"), "2026-12-02T00:08:00Z", null],
  ];
  for (const [id, walkthroughId, floorId, strokeJson, createdAt, deletedAt] of rows) {
    await db.query(
      `insert into public.annotations(
         id, owner_id, walkthrough_id, floor_id, page_index, kind, stroke,
         client_id, version, created_at, updated_at, deleted_at
       ) values ($1, $2, $3, $4, 0, 'pen', $5::jsonb, $6, 1, $7, $7, $8)`,
      [id, OWNER, walkthroughId, floorId, strokeJson, CLIENT_ID, createdAt, deletedAt],
    );
  }
  return db;
}

describe("public share annotations migration (#574)", () => {
  it("returns live visible annotations on live or null floors without owner-only columns, excludes hidden layers, and keeps service_role-only access", async () => {
    const db = await createDatabase();

    // Still denied for anon and authenticated.
    await db.exec("set role authenticated;");
    await expect(
      db.query("select * from public.get_public_share_walkthrough('live-token')"),
    ).rejects.toThrow("permission denied");
    await db.exec("reset role; set role anon;");
    await expect(
      db.query("select * from public.get_public_share_walkthrough('live-token')"),
    ).rejects.toThrow("permission denied");

    // Works for service_role.
    await db.exec("reset role; set role service_role;");
    const { rows } = await db.query<{
      walkthrough: { page_order?: unknown; annotation_layers?: unknown };
      annotations: Array<Record<string, unknown>>;
    }>("select walkthrough, annotations from public.get_public_share_walkthrough('live-token')");

    expect(rows).toHaveLength(1);
    expect(rows[0]!.walkthrough.page_order).toEqual([]);
    expect(rows[0]!.walkthrough.annotation_layers).toEqual({
      layers: [
        { id: "default", name: "Default layer", visible: true },
        { id: "internal", name: "Internal", visible: false },
        { id: "field", name: "Field", visible: true },
      ],
      pdfOpacity: 1,
    });
    expect(rows[0]!.annotations.map((a) => a.id)).toEqual([
      ANN_LIVE,
      ANN_NULL_FLOOR,
      ANN_DELETED_LAYER,
      ANN_VISIBLE_NAMED_LAYER,
    ]);
    expect(rows[0]!.annotations[0]).toMatchObject({
      id: ANN_LIVE,
      walkthrough_id: WALK,
      floor_id: FLOOR,
      page_index: 0,
      kind: "pen",
      version: 1,
    });
    expect("owner_id" in rows[0]!.annotations[0]!).toBe(false);
    expect("client_id" in rows[0]!.annotations[0]!).toBe(false);
    expect("deleted_at" in rows[0]!.annotations[0]!).toBe(false);

    // Hiding the default layer hides unlayered marks and deleted-layer marks
    // while keeping marks on an explicitly visible named layer.
    await db.exec("reset role;");
    await db.query(
      `update public.walkthroughs
       set annotation_layers = $2::jsonb
       where id = $1`,
      [
        WALK,
        JSON.stringify({
          layers: [
            { id: "default", name: "Default layer", visible: false },
            { id: "internal", name: "Internal", visible: false },
            { id: "field", name: "Field", visible: true },
          ],
          pdfOpacity: 1,
        }),
      ],
    );
    await db.exec("set role service_role;");
    const defaultHidden = await db.query<{ annotations: Array<{ id: string }> }>(
      "select annotations from public.get_public_share_walkthrough('live-token')",
    );
    expect(defaultHidden.rows[0]!.annotations.map((a) => a.id)).toEqual([
      ANN_VISIBLE_NAMED_LAYER,
    ]);

    // Revoked, expired, wrong token, and deleted walkthrough stay dead.
    const wrong = await db.query("select * from public.get_public_share_walkthrough('wrong-token')");
    expect(wrong.rows).toEqual([]);

    await db.exec("reset role;");
    await db.query("update public.share_links set revoked_at = now() where walkthrough_id = $1", [WALK]);
    await db.exec("set role service_role;");
    const revoked = await db.query("select * from public.get_public_share_walkthrough('live-token')");
    expect(revoked.rows).toEqual([]);

    await db.exec("reset role;");
    await db.query(
      "update public.share_links set revoked_at = null, expires_at = now() - interval '1 second' where walkthrough_id = $1",
      [WALK],
    );
    await db.exec("set role service_role;");
    const expired = await db.query("select * from public.get_public_share_walkthrough('live-token')");
    expect(expired.rows).toEqual([]);

    await db.exec("reset role;");
    await db.query(
      "update public.share_links set expires_at = now() + interval '1 day' where walkthrough_id = $1",
      [WALK],
    );
    await db.query(
      "update public.walkthroughs set deleted_at = now() where id = $1",
      [WALK],
    );
    await db.exec("set role service_role;");
    const deletedWalk = await db.query("select * from public.get_public_share_walkthrough('live-token')");
    expect(deletedWalk.rows).toEqual([]);
  });

  it("is a true no-op on a second run, leaving OID, definition, grants, and SECURITY DEFINER / search_path unchanged", async () => {
    const db = await createDatabase();

    const inspectFn = async () => {
      const { rows } = await db.query<{
        oid: number;
        definition: string;
        result_type: string;
        prosecdef: boolean;
        proconfig: string[] | null;
      }>(
        `select
           p.oid,
           pg_get_functiondef(p.oid) as definition,
           pg_get_function_result(p.oid) as result_type,
           p.prosecdef,
           p.proconfig
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and p.proname = 'get_public_share_walkthrough'
           and oidvectortypes(p.proargtypes) = 'text'`,
      );
      return rows[0]!;
    };

    const before = await inspectFn();
    expect(before.prosecdef).toBe(true);
    expect(before.proconfig).toEqual(['search_path=""']);
    expect(before.result_type).toContain("annotations jsonb");

    await expect(db.exec(publicShareAnnotationsSql)).resolves.toBeDefined();

    const after = await inspectFn();
    expect(after.oid).toBe(before.oid);
    expect(after.definition).toBe(before.definition);
    expect(after.result_type).toBe(before.result_type);
    expect(after.prosecdef).toBe(true);
    expect(after.proconfig).toEqual(['search_path=""']);

    await db.exec("set role authenticated;");
    await expect(
      db.query("select * from public.get_public_share_walkthrough('live-token')"),
    ).rejects.toThrow("permission denied");

    await db.exec("reset role; set role service_role;");
    const { rows } = await db.query<{ annotations: Array<{ id: string }> }>(
      "select annotations from public.get_public_share_walkthrough('live-token')",
    );
    expect(rows[0]!.annotations.map((a) => a.id)).toEqual([
      ANN_LIVE,
      ANN_NULL_FLOOR,
      ANN_DELETED_LAYER,
      ANN_VISIBLE_NAMED_LAYER,
    ]);
  });
});

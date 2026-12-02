import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Walkthru #574: public share links include saved plan annotations without
// exposing deleted annotations, deleted-floor annotations, other walkthroughs,
// or owner-only columns, while keeping revoked/expired/deleted links dead and
// keeping execution restricted to service_role.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

const baselineSql = read("apps/web/src/test/imported-pdf-annotation-edit-postgres-baseline.sql");
const importedEditSql = read(
  "supabase/migrations/20260714183404_kal_353_imported_pdf_annotation_edit_contract.sql",
);
const previewSql = read(
  "supabase/migrations/20260715045624_kal_360_persisted_pdf_first_page_previews.sql",
);
const pageOrderShareSql = read(
  "supabase/migrations/20261113222651_public_share_page_order.sql",
);
const publicShareAnnotationsSql = read(
  "supabase/migrations/20261202020000_public_share_annotations.sql",
);

function extractPublicShareFnFromPreviewMigration(): string {
  const start = previewSql.indexOf("create or replace function public.get_public_share_walkthrough(p_token text)");
  const end = previewSql.indexOf("notify pgrst", start);
  if (start < 0 || end < 0) throw new Error("get_public_share_walkthrough not found in preview migration");
  return previewSql.slice(start, end);
}

const OWNER = "11111111-1111-4111-8111-111111111111";
const WALK = "22222222-2222-4222-8222-222222222222";
const OTHER_WALK = "33333333-3333-4333-8333-333333333333";
const FLOOR = "44444444-4444-4444-8444-444444444444";
const DELETED_FLOOR = "55555555-5555-4555-8555-555555555555";
const OTHER_FLOOR = "66666666-6666-4666-8666-666666666666";
const ANN_LIVE = "77777777-7777-4777-8777-777777777771";
const ANN_SECOND = "77777777-7777-4777-8777-777777777772";
const ANN_DELETED = "77777777-7777-4777-8777-777777777773";
const ANN_DELETED_FLOOR = "77777777-7777-4777-8777-777777777774";
const ANN_OTHER_WALK = "77777777-7777-4777-8777-777777777775";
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
  // Bring get_public_share_walkthrough up to pre-#574 live shape (11 cols + page_order).
  await db.exec("drop function public.get_public_share_walkthrough(text);");
  await db.exec(extractPublicShareFnFromPreviewMigration());
  await db.exec(pageOrderShareSql);
  // Apply the #574 migration under test.
  await db.exec(publicShareAnnotationsSql);

  const layersJson = JSON.stringify({
    layers: [
      { id: "default", name: "Default layer", visible: true },
      { id: "internal", name: "Internal", visible: false },
    ],
    pdfOpacity: 1,
  });
  await db.query("insert into auth.users(id) values ($1)", [OWNER]);
  await db.query(
    `insert into public.walkthroughs(id, owner_id, name, annotation_layers) values
       ($2, $1, 'Main Walk', $4::jsonb),
       ($3, $1, 'Other Walk', '{}'::jsonb)`,
    [OWNER, WALK, OTHER_WALK, layersJson],
  );
  await db.query(
    `insert into public.floors(id, owner_id, walkthrough_id, name, level_index, deleted_at) values
       ($1, $4, $5, 'Floor 1', 0, null),
       ($2, $4, $5, 'Deleted Floor', 1, now()),
       ($3, $4, $6, 'Other Floor', 0, null);`,
    [FLOOR, DELETED_FLOOR, OTHER_FLOOR, OWNER, WALK, OTHER_WALK],
  );
  await db.query(
    `insert into public.share_links(token_hash, walkthrough_id, expires_at) values (
       encode(extensions.digest('live-token', 'sha256'), 'hex'),
       $1,
       now() + interval '7 days'
     );`,
    [WALK],
  );
  const stroke = (value: string) =>
    JSON.stringify({
      points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }],
      color: "#d92d20",
      opacity: 1,
      widthPx: 2,
      text: { kind: "text", value, fontSizePx: 18 },
    });
  await db.query(
    `insert into public.annotations(id, owner_id, walkthrough_id, floor_id, page_index, kind, stroke, client_id, version, created_at, updated_at, deleted_at) values
       ($1, $6, $7, $9, 0, 'pen', $12::jsonb, $11, 1, '2026-12-02T00:01:00Z', '2026-12-02T00:01:00Z', null),
       ($2, $6, $7, $9, 0, 'pen', $13::jsonb, $11, 2, '2026-12-02T00:02:00Z', '2026-12-02T00:02:00Z', null),
       ($3, $6, $7, $9, 0, 'pen', $14::jsonb, $11, 1, '2026-12-02T00:03:00Z', '2026-12-02T00:03:00Z', now()),
       ($4, $6, $7, $10, 0, 'pen', $15::jsonb, $11, 1, '2026-12-02T00:04:00Z', '2026-12-02T00:04:00Z', null),
       ($5, $6, $8, $16, 0, 'pen', $16_stroke::jsonb, $11, 1, '2026-12-02T00:05:00Z', '2026-12-02T00:05:00Z', null)`
      .replace("$16_stroke", "$17"),
    [
      ANN_LIVE,
      ANN_SECOND,
      ANN_DELETED,
      ANN_DELETED_FLOOR,
      ANN_OTHER_WALK,
      OWNER,
      WALK,
      OTHER_WALK,
      FLOOR,
      DELETED_FLOOR,
      CLIENT_ID,
      stroke("Install camera above Door 4.2"),
      stroke("Second mark"),
      stroke("Soft deleted mark"),
      stroke("Deleted floor mark"),
      OTHER_FLOOR,
      stroke("Other walkthrough mark"),
    ],
  );
  return db;
}

describe("public share annotations migration (#574)", () => {
  it("returns only live walkthrough annotations on live floors without owner-only fields, and preserves service_role-only access", async () => {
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
      walkthrough: { annotation_layers?: unknown };
      annotations: Array<Record<string, unknown>>;
    }>("select walkthrough, annotations from public.get_public_share_walkthrough('live-token')");

    expect(rows).toHaveLength(1);
    expect(rows[0]!.walkthrough.annotation_layers).toEqual({
      layers: [
        { id: "default", name: "Default layer", visible: true },
        { id: "internal", name: "Internal", visible: false },
      ],
      pdfOpacity: 1,
    });
    expect(rows[0]!.annotations.map((a) => a.id)).toEqual([ANN_LIVE, ANN_SECOND]);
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

  it("is idempotent when applied twice and matches imported-edit contract migration shape", async () => {
    const db = await createDatabase();
    await expect(db.exec(publicShareAnnotationsSql)).resolves.toBeDefined();
    expect(importedEditSql).toContain("get_public_share_walkthrough");
    await db.exec("set role service_role;");
    const { rows } = await db.query<{ annotations: Array<{ id: string }> }>(
      "select annotations from public.get_public_share_walkthrough('live-token')",
    );
    expect(rows[0]!.annotations.map((a) => a.id)).toEqual([ANN_LIVE, ANN_SECOND]);
  });
});

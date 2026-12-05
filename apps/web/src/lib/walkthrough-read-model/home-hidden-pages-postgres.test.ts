import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

const baseline = readFileSync(
  new URL("../../test/imported-pdf-annotation-edit-postgres-baseline.sql", import.meta.url),
  "utf8",
);
const previousMigration = readFileSync(
  new URL("../../../../../supabase/migrations/20260530113000_walkthrough_home_summary_pagination.sql", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../../../../../supabase/migrations/20261205170000_home_summary_visible_nodes.sql", import.meta.url),
  "utf8",
);

it("counts visible nodes on Home again after Undo and ignores a replaced source", async () => {
  const db = new PGlite();
  try {
    await db.exec(baseline);
    await db.exec(`
      alter table public.walkthroughs add page_order jsonb default '[]';
      alter table public.floors add created_at timestamptz default now();
      alter table public.floor_assets add created_at timestamptz default now();
      insert into public.walkthroughs (id, owner_id) values
        ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000100');
      insert into public.floors (id, owner_id, walkthrough_id, active_asset_id) values
        ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000100',
         '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003');
      insert into public.nodes (id, walkthrough_id, floor_id, title, page_index) values
        ('10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001',
         '10000000-0000-0000-0000-000000000002', 'Original', 0),
        ('10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001',
         '10000000-0000-0000-0000-000000000002', 'Blank sheet', 1000001);
    `);
    await db.exec(previousMigration);
    await db.exec(migration);

    const count = async () => {
      const result = await db.query<{ nodes_count: number }>(
        "select nodes_count from public.get_walkthrough_home_summary()",
      );
      return result.rows[0].nodes_count;
    };
    const floorId = "10000000-0000-0000-0000-000000000002";
    const assetId = "10000000-0000-0000-0000-000000000003";
    const added = { floorId, assetId, pageIndex: 1_000_001, sourcePageIndex: 0, blank: true };
    const setOrder = async (page: typeof added & { hidden?: true }) => {
      await db.query("update public.walkthroughs set page_order = $1::jsonb", [
        JSON.stringify([{ floorId, assetId, pageIndex: 0 }, page]),
      ]);
    };

    expect(await count()).toBe(2);
    await setOrder({ ...added, hidden: true });
    expect(await count()).toBe(1);
    await setOrder(added);
    expect(await count()).toBe(2);
    await setOrder({ ...added, assetId: "10000000-0000-0000-0000-000000000099", hidden: true });
    expect(await count()).toBe(2);
  } finally {
    await db.close();
  }
});

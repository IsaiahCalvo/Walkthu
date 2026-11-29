import { afterEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationSql = readFileSync(
  join(repoRoot, "supabase/migrations/20261129000000_allow_blank_page_locations.sql"),
  "utf8",
);

const databases: PGlite[] = [];

vi.setConfig({ testTimeout: 15_000 });

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

describe("20261129000000_allow_blank_page_locations.sql (#391)", () => {
  it("relaxes the 1,000,000 cap on page_locations.page_index in both public and walkthru schemas while keeping >= 0", async () => {
    const db = new PGlite();
    databases.push(db);

    await db.exec(`
      create schema if not exists walkthru;

      create table public.page_locations (
        id uuid primary key default gen_random_uuid(),
        floor_id uuid not null,
        page_index integer not null check (page_index >= 0 and page_index <= 1000000),
        building text,
        wing text,
        floor_label text,
        unique (floor_id, page_index)
      );

      create table walkthru.page_locations (
        id uuid primary key default gen_random_uuid(),
        floor_id uuid not null,
        page_index integer not null check (page_index >= 0 and page_index <= 1000000),
        building text,
        wing text,
        floor_label text,
        unique (floor_id, page_index)
      );
    `);

    const floorId = "00000000-0000-4000-8000-000000000002";

    // Before migration: blank-page index 1,000,001 violates the old <= 1,000,000 check.
    await expect(
      db.query(
        `insert into public.page_locations (floor_id, page_index, building, floor_label)
         values ($1, $2, 'Numbat Hall', 'Level 2')`,
        [floorId, 1_000_001],
      ),
    ).rejects.toThrow(/page_locations_page_index_check/i);

    await expect(
      db.query(
        `insert into walkthru.page_locations (floor_id, page_index, building, floor_label)
         values ($1, $2, 'Numbat Hall', 'Level 2')`,
        [floorId, 1_000_001],
      ),
    ).rejects.toThrow(/page_locations_page_index_check/i);

    // Apply migration (and run a second time to prove idempotency).
    await db.exec(migrationSql);
    await db.exec(migrationSql);

    // After migration: blank/copied page indices > 1,000,000 succeed in both schemas.
    await db.query(
      `insert into public.page_locations (floor_id, page_index, building, wing, floor_label)
       values ($1, $2, 'Numbat Hall', 'West', 'Level 2')`,
      [floorId, 1_000_001],
    );
    await db.query(
      `insert into walkthru.page_locations (floor_id, page_index, building, wing, floor_label)
       values ($1, $2, 'Numbat Hall', 'West', 'Level 2')`,
      [floorId, 2_147_483_647],
    );

    const publicRows = await db.query<{ page_index: number; building: string }>(
      `select page_index, building from public.page_locations where floor_id = $1`,
      [floorId],
    );
    expect(publicRows.rows).toEqual([{ page_index: 1_000_001, building: "Numbat Hall" }]);

    const walkthruRows = await db.query<{ page_index: number; building: string }>(
      `select page_index, building from walkthru.page_locations where floor_id = $1`,
      [floorId],
    );
    expect(walkthruRows.rows).toEqual([{ page_index: 2_147_483_647, building: "Numbat Hall" }]);

    // Negative page_index is still rejected.
    await expect(
      db.query(
        `insert into public.page_locations (floor_id, page_index, building)
         values ($1, -1, 'Bad')`,
        [floorId],
      ),
    ).rejects.toThrow(/page_locations_page_index_check/i);
  });
});

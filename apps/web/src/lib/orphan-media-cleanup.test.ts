import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { softDeleteOrphanMediaRows } from "./orphan-media-cleanup";

const NOW = Date.parse("2026-11-17T12:00:00Z");

type Row = { id: string; storage_path: string; created_at: string; updated_at: string };

function fakeAdmin(rows: Row[], files: string[], { listError = false } = {}) {
  const updates: Array<{ id: string; updatedAt: string }> = [];
  const select = {
    is: () => select,
    lt: () => select,
    gt: () => select,
    order: () => select,
    limit: async () => ({ data: rows, error: null }),
  };
  const admin = {
    from: () => ({
      select: () => select,
      update: () => {
        const filters: Record<string, string> = {};
        const chain = {
          eq: (column: string, value: string) => {
            filters[column] = value;
            return chain;
          },
          is: async () => {
            updates.push({ id: filters.id!, updatedAt: filters.updated_at! });
            return { error: null };
          },
        };
        return chain;
      },
    }),
    storage: {
      from: () => ({
        list: async (folder: string, { search }: { search: string }) =>
          listError
            ? { data: null, error: new Error("down") }
            : {
                data: files
                  .filter((path) => path === `${folder}/${search}`)
                  .map((path) => ({ name: path.split("/").pop() })),
                error: null,
              },
      }),
    },
  };
  return { admin: admin as never, updates };
}

const old = "2026-11-17T09:00:00.000Z";

describe("photo rows whose file never arrived (KAL-697)", () => {
  it("hides an untouched row with no file, and keeps one whose file is there", async () => {
    const { admin, updates } = fakeAdmin(
      [
        { id: "ghost", storage_path: "u/w/nodes/n/media/ghost.png", created_at: old, updated_at: old },
        { id: "real", storage_path: "u/w/nodes/n/media/real.png", created_at: old, updated_at: old },
      ],
      ["u/w/nodes/n/media/real.png"],
    );
    const result = await softDeleteOrphanMediaRows(admin, { now: NOW });
    expect(result).toEqual({ checked: 2, hidden: 1, failed: 0 });
    expect(updates).toEqual([{ id: "ghost", updatedAt: old }]);
  });

  it("leaves rows that were attached after they were made", async () => {
    const { admin, updates } = fakeAdmin(
      [{ id: "attached", storage_path: "u/w/m/a.png", created_at: old, updated_at: "2026-11-17T09:00:01.000Z" }],
      [],
    );
    expect(await softDeleteOrphanMediaRows(admin, { now: NOW })).toEqual({ checked: 0, hidden: 0, failed: 0 });
    expect(updates).toEqual([]);
  });

  it("hides nothing when Storage can't be asked", async () => {
    const { admin, updates } = fakeAdmin(
      [{ id: "ghost", storage_path: "u/w/m/g.png", created_at: old, updated_at: old }],
      [],
      { listError: true },
    );
    expect(await softDeleteOrphanMediaRows(admin, { now: NOW })).toEqual({ checked: 1, hidden: 0, failed: 1 });
    expect(updates).toEqual([]);
  });
});

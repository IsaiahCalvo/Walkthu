import { beforeEach, expect, it, vi } from "vitest";
import { getArchivedWalkthroughs } from "./archived";
import { createStorageUrlSigner } from "./storage-urls";

const db = vi.hoisted(() => ({ tables: {} as Record<string, { data: unknown; error: unknown }>, asked: [] as unknown[][] }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => unknown) => Promise.resolve(db.tables[table] ?? { data: [], error: null }).then(done),
      };
      for (const step of ["select", "eq", "is", "not", "in", "like", "order", "limit", "range"]) {
        query[step] = (...args: unknown[]) => { db.asked.push([table, step, ...args]); return query; };
      }
      return query;
    },
  }),
}));
vi.mock("./storage-urls", () => ({ createStorageUrlSigner: vi.fn() }));

const walks = { data: [
  { id: "w1", name: "School", archived_at: "2026-12-02", updated_at: "2026-12-01" },
  { id: "w2", name: "Office", archived_at: "2026-12-01", updated_at: "2026-11-01" },
], error: null };

beforeEach(() => {
  db.tables = { walkthroughs: walks };
  db.asked.length = 0;
  vi.mocked(createStorageUrlSigner).mockReturnValue({ signedAssetUrl: async (asset: { id: string }) => `signed:${asset.id}` } as never);
});

it("gives each of the person's own archived walks its page count and its first page's picture", async () => {
  db.tables.floors = { data: [
    { id: "f1", walkthrough_id: "w1", active_asset_id: "a1" },
    { id: "f2", walkthrough_id: "w1", active_asset_id: "a2" },
  ], error: null };
  db.tables.floor_assets = { data: [
    { id: "a1", kind: "source", format: "png", storage_path: "x/a1.png", original_filename: "a1.png", width: 10, height: 20 },
  ], error: null };
  const rows = await getArchivedWalkthroughs("me");
  expect(db.asked).toContainEqual(["walkthroughs", "eq", "owner_id", "me"]);
  expect(rows[0]).toMatchObject({ id: "w1", pages: 2, thumbnail: { format: "png", signedUrl: "signed:a1" } });
  expect(rows[1]).toEqual(walks.data[1]);
});

it("still lists them when the pages can't be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.tables.floors = { data: null, error: { message: "no" } };
  expect(await getArchivedWalkthroughs("me")).toEqual(walks.data);
});

it("fails when the list itself can't be read", async () => {
  db.tables.walkthroughs = { data: null as never, error: { message: "no" } as never };
  await expect(getArchivedWalkthroughs("me")).rejects.toThrow("Could not load Archive.");
});

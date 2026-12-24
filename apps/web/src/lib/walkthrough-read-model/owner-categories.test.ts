import { beforeEach, expect, it, vi } from "vitest";
import { isWalkOwnersCategory, loadOwnerCategoriesInUse } from "./owner-categories";

const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      let rows = db.tables[table] ?? [];
      let columns: string[] = [];
      const pick = () => rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null])));
      const query = {
        select: (list: string) => ((columns = list.split(",")), query),
        eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), query),
        is: () => query,
        in: (column: string, ids: string[]) => ((rows = rows.filter((row) => ids.includes(row[column] as string))), query),
        order: () => query,
        maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
        then: (...args: Parameters<Promise<unknown>["then"]>) =>
          Promise.resolve({ data: pick(), error: null }).then(...args),
      };
      return query;
    },
  }),
}));
vi.mock("./storage-urls", () => ({
  createStorageUrlSigner: () => ({ attachNodeTypeIconUrls: async () => undefined }),
}));

const camera = { id: "camera", owner_id: "owner", organization_id: null, walkthrough_id: null, library_entry_id: "lib", template_id: "tpl", name: "Camera", color: "#111111" };
beforeEach(() => {
  db.tables = {
    walkthroughs: [{ id: "walk", owner_id: "owner", organization_id: "org" }],
    node_types: [
      camera,
      { ...camera, id: "door", name: "Door" },
      { ...camera, id: "company", owner_id: "colleague", organization_id: "org" },
      { ...camera, id: "stranger", owner_id: "someone" },
    ],
  };
});

it("gives a guest the owner's Categories the walk's Nodes use, and no other (KAL-1005)", async () => {
  const types = await loadOwnerCategoriesInUse({
    walkthroughId: "walk",
    nodes: [{ node_type_id: "camera" }, { node_type_id: "camera" }, { node_type_id: "own" }, { node_type_id: null }],
    nodeTypes: [{ id: "own" }],
  });
  expect(types).toEqual([expect.objectContaining({ id: "camera", name: "Camera", walkthrough_id: "walk", template_id: null })]);
  expect(types[0]).not.toHaveProperty("owner_id");
  expect(types[0]).not.toHaveProperty("library_entry_id");
});

it("accepts a Category from the library of the walk's owner or Company only", async () => {
  expect(await isWalkOwnersCategory("walk", "camera")).toBe(true);
  expect(await isWalkOwnersCategory("walk", "company")).toBe(true);
  expect(await isWalkOwnersCategory("walk", "stranger")).toBe(false);
  expect(await isWalkOwnersCategory("walk", "missing")).toBe(false);
});

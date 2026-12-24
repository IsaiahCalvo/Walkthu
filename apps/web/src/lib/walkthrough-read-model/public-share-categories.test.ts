import { expect, it, vi } from "vitest";
import { assemblePublicShareDetails, type PublicShareRows } from "./public-share-assembler";
import { publicShareCategoryIcon, withCategoriesAndPlaces } from "./public-share-categories";

const CAMERA = {
  id: "type-camera",
  owner_id: "owner-1",
  library_entry_id: "library-1",
  template_id: "template-1",
  name: "Camera",
  color: "#111111",
  fill_color: "#22aa22",
  text_color: null,
  glyph: "C",
  icon_storage_path: "owner-1/node-types/camera.png",
  icon_mode: "inset",
  icon_offset_x: 0,
  icon_offset_y: 0,
  icon_scale: 1,
  sort_order: 0,
};
const UNUSED = { ...CAMERA, id: "type-door", name: "Door", icon_storage_path: "owner-1/node-types/door.png" };

/** A database that hands back only the columns asked for. */
function admin(tables: Record<string, Record<string, unknown>[]>, error: unknown = null) {
  return {
    from: (table: string) => {
      let rows = tables[table] ?? [];
      let columns: string[] = [];
      const answer = async () => ({
        data: error ? null : rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? null]))),
        error,
      });
      const query = {
        select: (list: string) => ((columns = list.split(",")), query),
        eq: () => query,
        is: () => query,
        in: (column: string, ids: string[]) => ((rows = rows.filter((row) => ids.includes(row[column] as string))), query),
        order: () => query,
        range: answer,
        then: (...args: Parameters<Promise<unknown>["then"]>) => answer().then(...args),
      };
      return query;
    },
  } as never;
}

const rows = {
  walkthrough: { id: "walk-1", name: "Walk", address: null, status: "review", updated_at: "now", owner_id: "owner-1" },
  floors: [],
  nodes: [
    {
      id: "node-1",
      floor_id: "floor-1",
      title: "CAM-1",
      page_index: 0,
      x_pct: 0.5,
      y_pct: 0.5,
      updated_at: "2026-12-24T10:00:00Z",
      node_type_id: "type-camera",
    },
  ],
  mediaAssets: [],
  notes: [],
  audioRecordings: [],
  transcripts: [],
  actionItems: [],
} satisfies PublicShareRows;

const tables = {
  nodes: [
    { id: "node-1", building: "Main", wing: "East", floor_label: "2", location: "Room 12", owner_id: "owner-1" },
  ],
  node_types: [CAMERA, UNUSED],
};

// KAL-1005: a view link and a Project walk showed every Node in one colour as
// "Unknown category", with no Location.
it("gives a view-only walk its Nodes' places and the Categories they use", async () => {
  const signedMediaUrl = vi.fn(async (path: string) => `https://signed.test/${path.split("/").at(-1)}`);
  const details = await assemblePublicShareDetails({
    rows: await withCategoriesAndPlaces(admin(tables), rows),
    signer: { signedMediaUrl },
  });

  expect(details.nodes[0]).toMatchObject({
    nodeTypeId: "type-camera",
    building: "Main",
    wing: "East",
    floorLabel: "2",
    location: "Room 12",
  });
  expect(details.nodeTypes).toHaveLength(1);
  expect(details.nodeTypes[0]).toMatchObject({
    id: "type-camera",
    name: "Camera",
    fill_color: "#22aa22",
    iconSignedUrl: "https://signed.test/camera.png",
  });
  const sent = JSON.stringify(details.nodeTypes);
  expect(sent).not.toContain("owner-1");
  expect(sent).not.toContain("library-1");
  expect(sent).not.toContain("template-1");
});

it("still opens the walk when the extra reads fail", async () => {
  const added = await withCategoriesAndPlaces(admin(tables, { message: "down" }), rows);
  expect(added.nodes).toEqual(rows.nodes);
  expect(added.categories).toEqual([]);
});

it("serves the icon of a Category in the walk, and of no other", async () => {
  expect(await publicShareCategoryIcon(admin(tables), rows, "owner-1/node-types/camera.png")).toBe(true);
  expect(await publicShareCategoryIcon(admin(tables), rows, "owner-1/node-types/door.png")).toBe(false);
});

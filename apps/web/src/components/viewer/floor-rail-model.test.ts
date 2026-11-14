import { describe, expect, it } from "vitest";
import {
  buildBookmarkTree,
  collectDescendantBookmarkIds,
  deriveSheetEntries,
  getBookmarkDropPositionFromRect,
  moveBookmarkInTree,
  normalizeBookmarkSheetInput,
  parseStoredBookmarks,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type RailBookmark,
} from "./floor-rail-model";

describe("floor rail model", () => {
  function bookmark(overrides: Partial<RailBookmark>): RailBookmark {
    return {
      id: "bookmark",
      name: "Bookmark",
      type: "bookmark",
      parentId: null,
      order: 0,
      ...overrides,
    };
  }

  it("lists blank pages with their floor and numbers them in display order", () => {
    const floorId = "0000000a-0000-4000-8000-00000000000a";
    const assetId = "000000a1-0000-4000-8000-0000000000a1";
    const floors = [
      {
        id: floorId,
        name: "Level 1",
        level_index: 0,
        active_asset_id: assetId,
        floor_assets: [
          {
            id: assetId,
            kind: "source",
            format: "pdf",
            storage_path: "level-1.pdf",
            original_filename: "Level 1.pdf",
            width: null,
            height: null,
            signedUrl: "https://example.test/level-1.pdf",
          },
        ],
      },
    ] as never;
    const blank = { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 1, blank: true as const };
    const order = [
      { floorId, assetId, pageIndex: 0 },
      blank,
      { floorId, assetId, pageIndex: 1 },
    ];
    const nodes = [{ floor_id: floorId, pageIndex: 1000001 }] as never;
    const entries = deriveSheetEntries(floors, nodes, { [floorId]: 2 }, order);
    expect(entries.map((entry) => [entry.key, entry.sheetNumber, entry.blank ?? false])).toEqual([
      [`${floorId}:0`, 1, false],
      [`${floorId}:1000001`, 2, true],
      [`${floorId}:1`, 3, false],
    ]);
    expect(entries[1]).toMatchObject({ sourcePageIndex: 1, nodeCount: 1 });
    // A blank page sized from a page the file no longer has is left out.
    expect(deriveSheetEntries(floors, [], { [floorId]: 1 }, order).map((entry) => entry.key)).toEqual([
      `${floorId}:0`,
    ]);
  });

  it("labels PDF pages and image floors as Sheets with per-sheet node counts", () => {
    const entries = deriveSheetEntries(
      [
        {
          id: "floor-1",
          name: "Level 1",
          level_index: 0,
          active_asset_id: "asset-pdf",
          floor_assets: [
            {
              id: "asset-pdf",
              kind: "source",
              format: "pdf",
              storage_path: "level-1.pdf",
              original_filename: "Level 1.pdf",
              width: null,
              height: null,
              signedUrl: "https://example.test/level-1.pdf",
            },
          ],
        },
        {
          id: "floor-2",
          name: "Roof",
          level_index: 1,
          active_asset_id: "asset-img",
          floor_assets: [
            {
              id: "asset-img",
              kind: "source",
              format: "png",
              storage_path: "roof.png",
              original_filename: "Roof.png",
              width: 1200,
              height: 900,
              signedUrl: "https://example.test/roof.png",
            },
          ],
        },
      ],
      [
        {
          id: "node-1",
          floor_id: "floor-1",
          title: "Panel",
          pageIndex: 0,
          xPct: 0.2,
          yPct: 0.3,
          updated_at: "2026-04-28T00:00:00.000Z",
        },
        {
          id: "node-2",
          floor_id: "floor-1",
          title: "Meter",
          pageIndex: 1,
          xPct: 0.4,
          yPct: 0.5,
          updated_at: "2026-04-28T00:00:00.000Z",
        },
        {
          id: "node-3",
          floor_id: "floor-2",
          title: "Roof hatch",
          pageIndex: 0,
          xPct: 0.6,
          yPct: 0.7,
          updated_at: "2026-04-28T00:00:00.000Z",
        },
      ],
      { "floor-1": 2 },
    );

    expect(entries.map((entry) => [entry.key, entry.title, entry.nodeCount])).toEqual([
      ["floor-1:0", "Sheet 1", 1],
      ["floor-1:1", "Sheet 2", 1],
      ["floor-2:0", "Sheet 3", 1],
    ]);
  });

  it("keeps bookmark sheet inputs numeric and inside the sheet range", () => {
    expect(normalizeBookmarkSheetInput("A12B", 20)).toBe("12");
    expect(normalizeBookmarkSheetInput("999", 20)).toBe("20");
    expect(normalizeBookmarkSheetInput("0", 20)).toBe("");
  });

  it("keys bookmark storage per walkthrough", () => {
    expect(storageKeyForWalkthrough("walkthrough-1")).toBe(
      "walkthrough:leftRail:bookmarks:walkthrough-1",
    );
  });

  it("builds bookmark children sorted by order", () => {
    const tree = buildBookmarkTree([
      bookmark({ id: "root-b", name: "B", order: 2 }),
      bookmark({ id: "child-b", name: "Child B", parentId: "root-a", order: 2 }),
      bookmark({ id: "root-a", name: "A", type: "folder", order: 1 }),
      bookmark({ id: "child-a", name: "Child A", parentId: "root-a", order: 1 }),
    ]);

    expect(tree.get(null)?.map((item) => item.id)).toEqual(["root-a", "root-b"]);
    expect(tree.get("root-a")?.map((item) => item.id)).toEqual([
      "child-a",
      "child-b",
    ]);
  });

  it("parses stored bookmarks defensively", () => {
    expect(parseStoredBookmarks("{not json")).toEqual([]);
    expect(parseStoredBookmarks(JSON.stringify({ id: "not-an-array" }))).toEqual([]);
    expect(safeReadBookmarks("walkthrough-without-window")).toEqual([]);

    const parsed = parseStoredBookmarks(
      JSON.stringify([
        {
          name: "  Group  ",
          type: "folder",
          parentId: 5,
          order: "bad",
        },
        { id: "empty", name: "   " },
        null,
        {
          id: "mark-1",
          name: "Sheet 2",
          type: "other",
          sheetNumber: 2,
          sheetKey: "floor-1:1",
          floorId: "floor-1",
          pageIndex: 1,
          parentId: "group-1",
          order: 8,
        },
      ]),
      () => "generated-id",
    );

    expect(parsed).toEqual([
      {
        id: "generated-id",
        name: "Group",
        type: "folder",
        sheetNumber: undefined,
        sheetKey: undefined,
        floorId: undefined,
        pageIndex: undefined,
        parentId: null,
        order: 0,
      },
      {
        id: "mark-1",
        name: "Sheet 2",
        type: "bookmark",
        sheetNumber: 2,
        sheetKey: "floor-1:1",
        floorId: "floor-1",
        pageIndex: 1,
        parentId: "group-1",
        order: 8,
      },
    ]);
  });

  it("classifies bookmark drop positions from row geometry", () => {
    const rect = { top: 100, height: 100 };

    expect(getBookmarkDropPositionFromRect(rect, 120, true)).toBe("before");
    expect(getBookmarkDropPositionFromRect(rect, 180, true)).toBe("after");
    expect(getBookmarkDropPositionFromRect(rect, 150, true)).toBe("inside");
    expect(getBookmarkDropPositionFromRect(rect, 150, false)).toBe("after");
  });

  it("collects nested bookmark descendants", () => {
    const descendants = collectDescendantBookmarkIds(
      [
        bookmark({ id: "folder", type: "folder" }),
        bookmark({ id: "child", parentId: "folder" }),
        bookmark({ id: "nested", parentId: "child" }),
        bookmark({ id: "sibling" }),
      ],
      "folder",
    );

    expect([...descendants].sort()).toEqual(["child", "nested"]);
  });

  it("moves bookmarks before, after, and inside folders", () => {
    const bookmarks = [
      bookmark({ id: "a", name: "A", order: 0 }),
      bookmark({ id: "b", name: "B", order: 1 }),
      bookmark({ id: "folder", name: "Folder", type: "folder", order: 2 }),
    ];

    const after = moveBookmarkInTree(bookmarks, "a", "b", "after");
    expect(after.map((item) => [item.id, item.parentId, item.order])).toEqual([
      ["a", null, 1],
      ["b", null, 0],
      ["folder", null, 2],
    ]);

    const before = moveBookmarkInTree(bookmarks, "folder", "a", "before");
    expect(before.map((item) => [item.id, item.parentId, item.order])).toEqual([
      ["a", null, 1],
      ["b", null, 2],
      ["folder", null, 0],
    ]);

    const inside = moveBookmarkInTree(bookmarks, "b", "folder", "inside");
    expect(inside.map((item) => [item.id, item.parentId, item.order])).toEqual([
      ["a", null, 0],
      ["b", "folder", 0],
      ["folder", null, 2],
    ]);
  });

  it("rejects invalid bookmark moves", () => {
    const bookmarks = [
      bookmark({ id: "folder", type: "folder", order: 0 }),
      bookmark({ id: "child", parentId: "folder", order: 0 }),
      bookmark({ id: "leaf", order: 1 }),
    ];

    expect(moveBookmarkInTree(bookmarks, "folder", "child", "inside")).toBe(
      bookmarks,
    );
    expect(moveBookmarkInTree(bookmarks, "child", "leaf", "inside")).toBe(
      bookmarks,
    );
    expect(moveBookmarkInTree(bookmarks, "missing", "leaf", "after")).toBe(
      bookmarks,
    );
  });
});

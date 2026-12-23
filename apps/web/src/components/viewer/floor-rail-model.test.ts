import { describe, expect, it } from "vitest";
import {
  deriveSheetEntries,
  findBookmarkEntry,
  parseStoredBookmarks,
  safeReadBookmarks,
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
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

  it("labels PDF pages and image floors as Pages with per-page node counts", () => {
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
      ["floor-1:0", "Page 1", 1],
      ["floor-1:1", "Page 2", 1],
      ["floor-2:0", "Page 3", 1],
    ]);
  });

  it("keys bookmark storage per walkthrough", () => {
    expect(storageKeyForWalkthrough("walkthrough-1")).toBe(
      "walkthrough:leftRail:bookmarks:walkthrough-1",
    );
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

  it("finds a bookmark's page by its own key before its number", () => {
    const entry = (key: string, sheetNumber: number) => ({ key, sheetNumber }) as SheetEntry;
    const entries = [entry("floor-2:0", 1), entry("floor-1:0", 2)];
    const roof = bookmark({ id: "roof", sheetKey: "floor-1:0", sheetNumber: 1 });

    expect(findBookmarkEntry(roof, entries)?.sheetNumber).toBe(2);
    expect(findBookmarkEntry({ ...roof, sheetKey: "gone:0" }, entries)?.sheetNumber).toBe(1);
    expect(findBookmarkEntry({ ...roof, sheetKey: "gone:0", sheetNumber: 9 }, entries)).toBeNull();
  });
});

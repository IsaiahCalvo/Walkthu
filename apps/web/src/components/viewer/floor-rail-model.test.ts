import { describe, expect, it } from "vitest";
import {
  deriveSheetEntries,
  normalizeBookmarkSheetInput,
  parseStoredBookmarks,
  safeReadBookmarks,
  storageKeyForWalkthrough,
} from "./floor-rail-model";

describe("floor rail model", () => {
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

});

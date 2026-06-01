import { describe, expect, it } from "vitest";
import {
  createBookmarkRecord,
  createFolderRecord,
  findBookmarkEntry,
  removeBookmarkBranch,
  rootBookmarkOrder,
} from "./floor-rail-bookmarks-model";
import type { RailBookmark, SheetEntry } from "./floor-rail-model";

describe("floor rail bookmarks model", () => {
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

  function sheet(overrides: Partial<SheetEntry>): SheetEntry {
    return {
      key: "floor-1:0",
      floorId: "floor-1",
      pageIndex: 0,
      sheetNumber: 1,
      title: "Sheet 1",
      nodeCount: 0,
      thumbnailHint: "PDF",
      assetFormat: "pdf",
      signedUrl: null,
      ...overrides,
    };
  }

  it("counts new bookmark order from root-level records only", () => {
    expect(
      rootBookmarkOrder([
        bookmark({ id: "root-a", parentId: null }),
        bookmark({ id: "child", parentId: "folder" }),
        bookmark({ id: "root-b", parentId: null }),
      ]),
    ).toBe(2);
  });

  it("creates bookmark and folder records with stable root placement", () => {
    const entry = sheet({
      key: "floor-2:3",
      floorId: "floor-2",
      pageIndex: 3,
      sheetNumber: 8,
    });

    expect(
      createBookmarkRecord({
        name: "North lobby",
        entry,
        order: 4,
        createId: () => "mark-1",
      }),
    ).toEqual({
      id: "mark-1",
      name: "North lobby",
      type: "bookmark",
      sheetNumber: 8,
      sheetKey: "floor-2:3",
      floorId: "floor-2",
      pageIndex: 3,
      parentId: null,
      order: 4,
    });

    expect(
      createFolderRecord({
        name: "Level 2",
        order: 5,
        createId: () => "folder-1",
      }),
    ).toEqual({
      id: "folder-1",
      name: "Level 2",
      type: "folder",
      parentId: null,
      order: 5,
    });
  });

  it("removes a folder with all nested bookmarks", () => {
    const remaining = removeBookmarkBranch(
      [
        bookmark({ id: "folder", type: "folder" }),
        bookmark({ id: "child", parentId: "folder" }),
        bookmark({ id: "nested", parentId: "child" }),
        bookmark({ id: "sibling" }),
      ],
      "folder",
    );

    expect(remaining.map((item) => item.id)).toEqual(["sibling"]);
  });

  it("finds bookmark entries by sheet key before falling back to sheet number", () => {
    const entries = [
      sheet({ key: "old-key", floorId: "old-floor", pageIndex: 0, sheetNumber: 3 }),
      sheet({ key: "current-key", floorId: "current-floor", pageIndex: 1, sheetNumber: 3 }),
    ];

    expect(
      findBookmarkEntry(
        bookmark({ sheetKey: "current-key", sheetNumber: 3 }),
        entries,
      )?.floorId,
    ).toBe("current-floor");
    expect(findBookmarkEntry(bookmark({ sheetNumber: 3 }), entries)?.floorId).toBe(
      "old-floor",
    );
    expect(findBookmarkEntry(bookmark({ sheetKey: "missing", sheetNumber: 9 }), entries)).toBe(
      null,
    );
  });
});

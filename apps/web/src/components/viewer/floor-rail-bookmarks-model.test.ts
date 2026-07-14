import { describe, expect, it } from "vitest";
import {
  appendDraftsToFolder,
  createGroupWithDrafts,
  createBookmarkRecord,
  createFolderRecord,
  draftFromExistingBookmark,
  findBookmarkEntry,
  invalidGroupDraftCount,
  newGroupBookmarkDraft,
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

  it("validates new group drafts while accepting existing bookmarks", () => {
    expect(
      draftFromExistingBookmark(
        bookmark({ id: "existing", name: "Lobby", sheetNumber: 2 }),
      ),
    ).toEqual({
      id: "existing",
      name: "Lobby",
      sheetNumber: 2,
      isExisting: true,
    });
    expect(newGroupBookmarkDraft(2, () => "draft-id")).toEqual({
      id: "draft-draft-id",
      name: "",
      sheetNumber: 2,
      isExisting: false,
    });
    expect(
      invalidGroupDraftCount(
        [
          { id: "existing", name: "", sheetNumber: null, isExisting: true },
          { id: "valid", name: "AHU", sheetNumber: 2, isExisting: false },
          { id: "blank", name: "  ", sheetNumber: 2, isExisting: false },
          { id: "missing", name: "Missing", sheetNumber: null, isExisting: false },
          { id: "outside", name: "Outside", sheetNumber: 4, isExisting: false },
        ],
        3,
      ),
    ).toBe(3);
  });

  it("reparents existing bookmarks and appends valid new drafts without loss", () => {
    const next = appendDraftsToFolder({
      bookmarks: [
        bookmark({ id: "folder", type: "folder", order: 0 }),
        bookmark({ id: "loose-a", order: 1 }),
        bookmark({ id: "loose-b", order: 2 }),
      ],
      folderId: "folder",
      drafts: [
        { id: "loose-a", name: "Loose A", sheetNumber: 1, isExisting: true },
        { id: "draft", name: "Fresh", sheetNumber: 2, isExisting: false },
      ],
      entries: [sheet({ sheetNumber: 1 }), sheet({ key: "floor-1:1", pageIndex: 1, sheetNumber: 2 })],
      createId: () => "fresh-id",
    });

    expect(next).toHaveLength(4);
    expect(next.find((item) => item.id === "loose-a")).toMatchObject({
      parentId: "folder",
      order: 0,
    });
    expect(next.find((item) => item.id === "fresh-id")).toMatchObject({
      name: "Fresh",
      parentId: "folder",
      order: 1,
      sheetNumber: 2,
    });
    expect(next.find((item) => item.id === "loose-b")).toMatchObject({
      parentId: null,
      order: 1,
    });
  });

  it("creates a named group with mixed drafts and preserves every source record", () => {
    let nextId = 0;
    const next = createGroupWithDrafts({
      bookmarks: [
        bookmark({ id: "existing", name: "Existing", order: 0, sheetNumber: 1 }),
        bookmark({ id: "untouched", name: "Untouched", order: 1 }),
      ],
      name: "  Mechanical  ",
      drafts: [
        { id: "existing", name: "Existing", sheetNumber: 1, isExisting: true },
        { id: "draft", name: " AHU-1 ", sheetNumber: 2, isExisting: false },
      ],
      entries: [sheet({ sheetNumber: 1 }), sheet({ key: "floor-1:1", pageIndex: 1, sheetNumber: 2 })],
      createId: () => `generated-${(nextId += 1)}`,
    });

    const folder = next.find((item) => item.type === "folder");
    expect(next).toHaveLength(4);
    expect(folder).toMatchObject({ name: "Mechanical", parentId: null });
    expect(next.find((item) => item.id === "existing")?.parentId).toBe(folder?.id);
    expect(next).toContainEqual(
      expect.objectContaining({ name: "AHU-1", parentId: folder?.id }),
    );
    expect(next.find((item) => item.id === "untouched")).toBeTruthy();
  });
});

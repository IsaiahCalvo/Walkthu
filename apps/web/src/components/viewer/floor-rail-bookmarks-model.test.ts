import { describe, expect, it } from "vitest";
import {
  appendDraftsToFolder,
  childBookmarkOrder,
  createBookmarkRecord,
  createFolderRecord,
  createGroupWithDrafts,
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

  it("builds group drafts from existing bookmarks and new rows", () => {
    expect(
      draftFromExistingBookmark(bookmark({ id: "b", name: "Lobby", sheetNumber: 4 })),
    ).toEqual({ id: "b", name: "Lobby", sheetNumber: 4, isExisting: true });

    expect(newGroupBookmarkDraft(2, () => "draft-id")).toEqual({
      id: "draft-draft-id",
      name: "",
      sheetNumber: 2,
      isExisting: false,
    });
  });

  it("counts invalid new drafts only", () => {
    const drafts = [
      { id: "existing", name: "Kept", sheetNumber: null, isExisting: true },
      { id: "ok", name: "Valid", sheetNumber: 2, isExisting: false },
      { id: "no-name", name: "  ", sheetNumber: 2, isExisting: false },
      { id: "no-sheet", name: "Missing sheet", sheetNumber: null, isExisting: false },
      { id: "too-big", name: "Out of range", sheetNumber: 9, isExisting: false },
    ];
    expect(invalidGroupDraftCount(drafts, 3)).toBe(3);
  });

  it("counts child order per folder", () => {
    expect(
      childBookmarkOrder(
        [
          bookmark({ id: "a", parentId: "folder" }),
          bookmark({ id: "b", parentId: "folder" }),
          bookmark({ id: "c", parentId: null }),
        ],
        "folder",
      ),
    ).toBe(2);
  });

  it("appends new and existing drafts to a folder in one pass", () => {
    const entries = [sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })];
    const next = appendDraftsToFolder({
      bookmarks: [
        bookmark({ id: "folder", type: "folder" }),
        bookmark({ id: "loose", parentId: null, order: 1 }),
      ],
      folderId: "folder",
      drafts: [
        { id: "loose", name: "Loose", sheetNumber: 1, isExisting: true },
        { id: "draft-1", name: "Fresh", sheetNumber: 1, isExisting: false },
        { id: "draft-2", name: " ", sheetNumber: 1, isExisting: false },
      ],
      entries,
      createId: () => "new-id",
    });

    expect(next).toContainEqual(
      expect.objectContaining({ id: "loose", parentId: "folder", order: 0 }),
    );
    expect(next).toContainEqual(
      expect.objectContaining({
        id: "new-id",
        name: "Fresh",
        parentId: "folder",
        order: 1,
        sheetKey: "floor-1:0",
      }),
    );
    // Nameless draft is skipped.
    expect(next).toHaveLength(3);
  });

  it("creates a group folder at the root and nests its drafts", () => {
    const entries = [sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })];
    let idCounter = 0;
    const next = createGroupWithDrafts({
      bookmarks: [bookmark({ id: "existing-root", order: 0 })],
      name: "Mechanical",
      drafts: [{ id: "draft-1", name: "AHU-1", sheetNumber: 1, isExisting: false }],
      entries,
      createId: () => `id-${(idCounter += 1)}`,
    });

    const folder = next.find((item) => item.type === "folder");
    expect(folder).toEqual(
      expect.objectContaining({ name: "Mechanical", parentId: null, order: 1 }),
    );
    expect(next).toContainEqual(
      expect.objectContaining({ name: "AHU-1", parentId: folder?.id, order: 0 }),
    );
  });
});

import {
  generateBookmarkId,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";

export function rootBookmarkOrder(bookmarks: RailBookmark[]) {
  return bookmarks.filter((bookmark) => bookmark.parentId === null).length;
}

export function createBookmarkRecord({
  name,
  entry,
  order,
  createId = generateBookmarkId,
}: {
  name: string;
  entry: SheetEntry;
  order: number;
  createId?: () => string;
}): RailBookmark {
  return {
    id: createId(),
    name,
    type: "bookmark",
    sheetNumber: entry.sheetNumber,
    sheetKey: entry.key,
    floorId: entry.floorId,
    pageIndex: entry.pageIndex,
    parentId: null,
    order,
  };
}

export function createFolderRecord({
  name,
  order,
  createId = generateBookmarkId,
}: {
  name: string;
  order: number;
  createId?: () => string;
}): RailBookmark {
  return {
    id: createId(),
    name,
    type: "folder",
    parentId: null,
    order,
  };
}

export function removeBookmarkBranch(bookmarks: RailBookmark[], id: string) {
  const idsToDelete = new Set([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const bookmark of bookmarks) {
      if (
        bookmark.parentId &&
        idsToDelete.has(bookmark.parentId) &&
        !idsToDelete.has(bookmark.id)
      ) {
        idsToDelete.add(bookmark.id);
        changed = true;
      }
    }
  }
  return bookmarks.filter((bookmark) => !idsToDelete.has(bookmark.id));
}

export function findBookmarkEntry(bookmark: RailBookmark, entries: SheetEntry[]) {
  return (
    (bookmark.sheetKey
      ? entries.find((entry) => entry.key === bookmark.sheetKey)
      : null) ??
    (bookmark.sheetNumber
      ? entries.find((entry) => entry.sheetNumber === bookmark.sheetNumber)
      : null) ??
    null
  );
}

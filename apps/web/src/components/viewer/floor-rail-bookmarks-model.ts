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

// Draft rows for the group-creation and add-to-group modals: either a
// reference to an existing root bookmark or a new name+sheet pair.
export type GroupBookmarkDraft = {
  id: string;
  name: string;
  sheetNumber: number | null;
  isExisting: boolean;
};

export function draftFromExistingBookmark(bookmark: RailBookmark): GroupBookmarkDraft {
  return {
    id: bookmark.id,
    name: bookmark.name,
    sheetNumber: bookmark.sheetNumber ?? null,
    isExisting: true,
  };
}

export function newGroupBookmarkDraft(
  activeSheetNumber: number | null,
  createId = generateBookmarkId,
): GroupBookmarkDraft {
  return {
    id: `draft-${createId()}`,
    name: "",
    sheetNumber: activeSheetNumber,
    isExisting: false,
  };
}

export function invalidGroupDraftCount(
  drafts: GroupBookmarkDraft[],
  maxSheetNumber: number,
) {
  return drafts.filter(
    (draft) =>
      !draft.isExisting &&
      (!draft.name.trim() ||
        !draft.sheetNumber ||
        draft.sheetNumber < 1 ||
        (maxSheetNumber > 0 && draft.sheetNumber > maxSheetNumber)),
  ).length;
}

export function childBookmarkOrder(bookmarks: RailBookmark[], parentId: string) {
  return bookmarks.filter((bookmark) => bookmark.parentId === parentId).length;
}

// Appends drafts to a folder in one pass so the caller can persist with a
// single bookmarks write: existing drafts are reparented, new drafts become
// bookmark records resolved against the sheet entries.
export function appendDraftsToFolder({
  bookmarks,
  folderId,
  drafts,
  entries,
  createId = generateBookmarkId,
}: {
  bookmarks: RailBookmark[];
  folderId: string;
  drafts: GroupBookmarkDraft[];
  entries: SheetEntry[];
  createId?: () => string;
}): RailBookmark[] {
  let order = childBookmarkOrder(bookmarks, folderId);
  let next = [...bookmarks];
  for (const draft of drafts) {
    if (draft.isExisting) {
      const nextOrder = order;
      next = next.map((bookmark) =>
        bookmark.id === draft.id
          ? { ...bookmark, parentId: folderId, order: nextOrder }
          : bookmark,
      );
      order += 1;
      continue;
    }
    const name = draft.name.trim();
    const entry = draft.sheetNumber
      ? entries.find((item) => item.sheetNumber === draft.sheetNumber)
      : null;
    if (!name || !entry) continue;
    next.push({
      ...createBookmarkRecord({ name, entry, order, createId }),
      parentId: folderId,
    });
    order += 1;
  }
  return next;
}

export function createGroupWithDrafts({
  bookmarks,
  name,
  drafts,
  entries,
  createId = generateBookmarkId,
}: {
  bookmarks: RailBookmark[];
  name: string;
  drafts: GroupBookmarkDraft[];
  entries: SheetEntry[];
  createId?: () => string;
}): RailBookmark[] {
  const folder = createFolderRecord({
    name,
    order: rootBookmarkOrder(bookmarks),
    createId,
  });
  return appendDraftsToFolder({
    bookmarks: [...bookmarks, folder],
    folderId: folder.id,
    drafts,
    entries,
    createId,
  });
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

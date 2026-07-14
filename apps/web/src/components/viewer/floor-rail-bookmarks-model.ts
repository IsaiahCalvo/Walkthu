import {
  generateBookmarkId,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";
import { normalizeBookmarkRecords } from "./floor-rail-bookmark-reorder";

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

export type GroupBookmarkDraft = {
  id: string;
  name: string;
  sheetNumber: number | null;
  isExisting: boolean;
};

export function draftFromExistingBookmark(
  bookmark: RailBookmark,
): GroupBookmarkDraft {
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

function nextUniqueId(createId: () => string, usedIds: Set<string>) {
  const requestedId = createId();
  if (!usedIds.has(requestedId)) {
    usedIds.add(requestedId);
    return requestedId;
  }
  let suffix = 2;
  let candidate = `${requestedId}-duplicate-${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${requestedId}-duplicate-${suffix}`;
  }
  usedIds.add(candidate);
  return candidate;
}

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
}) {
  const normalized = normalizeBookmarkRecords(bookmarks);
  const folder = normalized.find(
    (bookmark) => bookmark.id === folderId && bookmark.type === "folder",
  );
  if (!folder) return normalized;

  const usedIds = new Set(normalized.map((bookmark) => bookmark.id));
  const selectedExistingIds = new Set<string>();
  const appendedIds: string[] = [];
  let next = [...normalized];

  for (const draft of drafts) {
    if (draft.isExisting) {
      if (selectedExistingIds.has(draft.id)) continue;
      const existing = next.find(
        (bookmark) => bookmark.id === draft.id && bookmark.type === "bookmark",
      );
      if (!existing || existing.parentId === folderId) continue;
      selectedExistingIds.add(draft.id);
      appendedIds.push(draft.id);
      next = next.map((bookmark) =>
        bookmark.id === draft.id
          ? { ...bookmark, parentId: folderId }
          : bookmark,
      );
      continue;
    }

    const name = draft.name.trim();
    const entry = draft.sheetNumber
      ? entries.find((item) => item.sheetNumber === draft.sheetNumber)
      : null;
    if (!name || !entry) continue;
    const id = nextUniqueId(createId, usedIds);
    appendedIds.push(id);
    next.push({
      ...createBookmarkRecord({ name, entry, order: 0, createId: () => id }),
      parentId: folderId,
    });
  }

  const existingChildren = normalized
    .filter(
      (bookmark) =>
        bookmark.parentId === folderId && !appendedIds.includes(bookmark.id),
    )
    .sort((a, b) => a.order - b.order)
    .map((bookmark) => bookmark.id);
  const targetOrder = new Map(
    [...existingChildren, ...appendedIds].map((id, order) => [id, order]),
  );
  next = next.map((bookmark) =>
    bookmark.parentId === folderId && targetOrder.has(bookmark.id)
      ? { ...bookmark, order: targetOrder.get(bookmark.id)! }
      : bookmark,
  );
  return normalizeBookmarkRecords(next);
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
}) {
  const normalized = normalizeBookmarkRecords(bookmarks);
  const trimmedName = name.trim();
  if (!trimmedName) return normalized;
  const usedIds = new Set(normalized.map((bookmark) => bookmark.id));
  const folderId = nextUniqueId(createId, usedIds);
  const folder = createFolderRecord({
    name: trimmedName,
    order: rootBookmarkOrder(normalized),
    createId: () => folderId,
  });
  return appendDraftsToFolder({
    bookmarks: [...normalized, folder],
    folderId,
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

import type {
  BookmarkDropPosition,
  RailBookmark,
} from "./floor-rail-model";

export type BookmarkKeyboardMove = "up" | "down" | "in" | "out";

export const BOOKMARK_INDENTATION_WIDTH = 24;

export type BookmarkTreeItem = RailBookmark & {
  children: BookmarkTreeItem[];
  collapsed?: boolean;
};

export type FlattenedBookmark = BookmarkTreeItem & {
  depth: number;
  index: number;
};

export type BookmarkProjection = {
  depth: number;
  maxDepth: number;
  minDepth: number;
  parentId: string | null;
};

export function arrayMoveBookmarkItems<T>(
  items: T[],
  fromIndex: number,
  toIndex: number,
) {
  const next = items.slice();
  if (fromIndex < 0 || fromIndex >= next.length) return next;
  const [item] = next.splice(fromIndex, 1);
  const safeIndex = Math.max(0, Math.min(toIndex, next.length));
  next.splice(safeIndex, 0, item);
  return next;
}

export function buildBookmarkTreeItems(
  bookmarks: RailBookmark[],
  expandedFolders: Set<string>,
): BookmarkTreeItem[] {
  const normalized = normalizeBookmarkRecords(bookmarks);
  const nodes = new Map<string, BookmarkTreeItem>();
  const roots: BookmarkTreeItem[] = [];

  for (const bookmark of normalized) {
    nodes.set(bookmark.id, { ...bookmark, children: [] });
  }
  for (const bookmark of normalized) {
    const node = nodes.get(bookmark.id)!;
    const parent = bookmark.parentId ? nodes.get(bookmark.parentId) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const sortAndMark = (items: BookmarkTreeItem[]) => {
    items.sort((a, b) => a.order - b.order);
    for (const item of items) {
      sortAndMark(item.children);
      item.collapsed =
        item.type === "folder" && item.children.length > 0
          ? !expandedFolders.has(item.id)
          : undefined;
    }
  };
  sortAndMark(roots);
  return roots;
}

export function flattenBookmarkTreeForSort(
  items: BookmarkTreeItem[],
  parentId: string | null = null,
  depth = 0,
): FlattenedBookmark[] {
  return items.flatMap((item, index) => [
    { ...item, parentId, depth, index },
    ...flattenBookmarkTreeForSort(item.children, item.id, depth + 1),
  ]);
}

export function removeChildrenOf(
  items: FlattenedBookmark[],
  ids: string[],
) {
  const excludedParents = [...ids];
  return items.filter((item) => {
    if (item.parentId && excludedParents.includes(item.parentId)) {
      if (item.children.length) excludedParents.push(item.id);
      return false;
    }
    return true;
  });
}

export function getBookmarkProjection(
  items: FlattenedBookmark[],
  activeId: string,
  overId: string,
  dragOffset: number,
  indentationWidth = BOOKMARK_INDENTATION_WIDTH,
): BookmarkProjection | null {
  const overIndex = items.findIndex((item) => item.id === overId);
  const activeIndex = items.findIndex((item) => item.id === activeId);
  if (overIndex < 0 || activeIndex < 0) return null;

  const active = items[activeIndex];
  const moved = arrayMoveBookmarkItems(items, activeIndex, overIndex);
  const previous = moved[overIndex - 1];
  const next = moved[overIndex + 1];
  const maxDepth = previous
    ? previous.depth + (previous.type === "folder" ? 1 : 0)
    : 0;
  const minDepth = next?.depth ?? 0;
  const requestedDepth =
    active.depth + Math.round(dragOffset / indentationWidth);
  const depth = Math.max(minDepth, Math.min(requestedDepth, maxDepth));

  let parentId: string | null = null;
  if (depth > 0 && previous) {
    if (depth === previous.depth) parentId = previous.parentId;
    else if (depth > previous.depth) parentId = previous.id;
    else {
      parentId =
        moved
          .slice(0, overIndex)
          .reverse()
          .find((item) => item.depth === depth)?.parentId ?? null;
    }
  }
  return { depth, maxDepth, minDepth, parentId };
}

export function applyBookmarkTreeProjection(
  bookmarks: RailBookmark[],
  activeId: string,
  overId: string,
  projection: BookmarkProjection,
) {
  const tree = buildBookmarkTreeItems(bookmarks, new Set<string>());
  const flat = flattenBookmarkTreeForSort(tree).map((item) => ({ ...item }));
  const activeIndex = flat.findIndex((item) => item.id === activeId);
  const overIndex = flat.findIndex((item) => item.id === overId);
  if (activeIndex < 0 || overIndex < 0) return normalizeBookmarkRecords(bookmarks);

  flat[activeIndex] = {
    ...flat[activeIndex],
    depth: projection.depth,
    parentId: projection.parentId,
  };
  const moved = arrayMoveBookmarkItems(flat, activeIndex, overIndex);
  const orderByParent = new Map<string | null, number>();
  return normalizeBookmarkRecords(
    moved.map((item) => {
      const order = orderByParent.get(item.parentId) ?? 0;
      orderByParent.set(item.parentId, order + 1);
      return {
        id: item.id,
        name: item.name,
        type: item.type,
        sheetNumber: item.sheetNumber,
        sheetKey: item.sheetKey,
        floorId: item.floorId,
        pageIndex: item.pageIndex,
        parentId: item.parentId,
        order,
      };
    }),
  );
}

function orderedSiblings(bookmarks: RailBookmark[], parentId: string | null) {
  return bookmarks
    .filter((bookmark) => bookmark.parentId === parentId)
    .sort((a, b) => a.order - b.order);
}

function uniqueBookmarkId(
  requestedId: string,
  usedIds: Set<string>,
  duplicateNumber: number,
) {
  const baseId = requestedId.trim() || "bookmark";
  let candidate =
    duplicateNumber > 1 ? `${baseId}-duplicate-${duplicateNumber}` : baseId;
  let suffix = duplicateNumber;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}-duplicate-${suffix}`;
  }
  return candidate;
}

export function normalizeBookmarkRecords(bookmarks: RailBookmark[]) {
  const usedIds = new Set<string>();
  const occurrenceById = new Map<string, number>();
  const primaryId = new Map<string, string>();
  const indexed = bookmarks.map((bookmark, index) => {
    const requestedId = bookmark.id.trim() || "bookmark";
    const occurrence = (occurrenceById.get(requestedId) ?? 0) + 1;
    occurrenceById.set(requestedId, occurrence);
    const id = uniqueBookmarkId(requestedId, usedIds, occurrence);
    usedIds.add(id);
    if (!primaryId.has(requestedId)) primaryId.set(requestedId, id);
    return {
      index,
      bookmark: {
        ...bookmark,
        id,
        parentId: bookmark.parentId
          ? primaryId.get(bookmark.parentId) ?? bookmark.parentId
          : null,
      },
    };
  });

  const byId = new Map(indexed.map(({ bookmark }) => [bookmark.id, bookmark]));
  for (const { bookmark } of indexed) {
    if (!bookmark.parentId) continue;
    const parent = byId.get(bookmark.parentId);
    if (!parent || parent.type !== "folder" || parent.id === bookmark.id) {
      bookmark.parentId = null;
    }
  }

  for (const { bookmark } of indexed) {
    const visited = new Set([bookmark.id]);
    let parentId = bookmark.parentId;
    while (parentId) {
      if (visited.has(parentId)) {
        bookmark.parentId = null;
        break;
      }
      visited.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }

  const byParent = new Map<string | null, typeof indexed>();
  for (const item of indexed) {
    const siblings = byParent.get(item.bookmark.parentId) ?? [];
    siblings.push(item);
    byParent.set(item.bookmark.parentId, siblings);
  }
  for (const siblings of byParent.values()) {
    siblings
      .sort(
        (a, b) =>
          a.bookmark.order - b.bookmark.order || a.index - b.index,
      )
      .forEach((item, order) => {
        item.bookmark.order = order;
      });
  }

  return indexed
    .sort((a, b) => a.index - b.index)
    .map(({ bookmark }) => bookmark);
}

export function buildSafeBookmarkTree(bookmarks: RailBookmark[]) {
  const normalized = normalizeBookmarkRecords(bookmarks);
  const childrenByParent = new Map<string | null, RailBookmark[]>();
  for (const bookmark of normalized) {
    const siblings = childrenByParent.get(bookmark.parentId) ?? [];
    siblings.push(bookmark);
    childrenByParent.set(bookmark.parentId, siblings);
  }
  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.order - b.order);
  }
  return childrenByParent;
}

function isDescendantOf(
  bookmarks: RailBookmark[],
  candidateId: string | null,
  ancestorId: string,
) {
  const byId = new Map(bookmarks.map((bookmark) => [bookmark.id, bookmark]));
  const visited = new Set<string>();
  let currentId = candidateId;
  while (currentId && !visited.has(currentId)) {
    if (currentId === ancestorId) return true;
    visited.add(currentId);
    currentId = byId.get(currentId)?.parentId ?? null;
  }
  return false;
}

export function moveBookmarkRecord(
  bookmarks: RailBookmark[],
  draggedId: string,
  targetId: string,
  position: BookmarkDropPosition,
) {
  const normalized = normalizeBookmarkRecords(bookmarks);
  if (!draggedId || draggedId === targetId) return normalized;
  const dragged = normalized.find((bookmark) => bookmark.id === draggedId);
  const target = normalized.find((bookmark) => bookmark.id === targetId);
  if (!dragged || !target) return normalized;
  if (position === "inside" && target.type !== "folder") return normalized;

  const nextParentId = position === "inside" ? target.id : target.parentId;
  if (
    dragged.type === "folder" &&
    isDescendantOf(normalized, nextParentId, dragged.id)
  ) {
    return normalized;
  }

  const sourceParentId = dragged.parentId;
  const targetSiblings = orderedSiblings(normalized, nextParentId).filter(
    (bookmark) => bookmark.id !== dragged.id,
  );
  const targetIndex =
    position === "inside"
      ? targetSiblings.length
      : targetSiblings.findIndex((bookmark) => bookmark.id === target.id);
  if (targetIndex < 0) return normalized;

  const insertionIndex = position === "after" ? targetIndex + 1 : targetIndex;
  targetSiblings.splice(insertionIndex, 0, {
    ...dragged,
    parentId: nextParentId,
  });
  const targetOrder = new Map(
    targetSiblings.map((bookmark, order) => [bookmark.id, order]),
  );
  const sourceOrder = new Map(
    orderedSiblings(normalized, sourceParentId)
      .filter((bookmark) => bookmark.id !== dragged.id)
      .map((bookmark, order) => [bookmark.id, order]),
  );

  return normalizeBookmarkRecords(
    normalized.map((bookmark) => {
      if (bookmark.id === dragged.id) {
        return {
          ...bookmark,
          parentId: nextParentId,
          order: targetOrder.get(bookmark.id) ?? bookmark.order,
        };
      }
      if (bookmark.parentId === nextParentId && targetOrder.has(bookmark.id)) {
        return { ...bookmark, order: targetOrder.get(bookmark.id)! };
      }
      if (
        sourceParentId !== nextParentId &&
        bookmark.parentId === sourceParentId &&
        sourceOrder.has(bookmark.id)
      ) {
        return { ...bookmark, order: sourceOrder.get(bookmark.id)! };
      }
      return bookmark;
    }),
  );
}

export function moveBookmarkByKeyboard(
  bookmarks: RailBookmark[],
  bookmarkId: string,
  direction: BookmarkKeyboardMove,
) {
  const normalized = normalizeBookmarkRecords(bookmarks);
  const bookmark = normalized.find((item) => item.id === bookmarkId);
  if (!bookmark) return normalized;
  const siblings = orderedSiblings(normalized, bookmark.parentId);
  const index = siblings.findIndex((item) => item.id === bookmark.id);

  if (direction === "up" && index > 0) {
    return moveBookmarkRecord(
      normalized,
      bookmark.id,
      siblings[index - 1].id,
      "before",
    );
  }
  if (direction === "down" && index < siblings.length - 1) {
    return moveBookmarkRecord(
      normalized,
      bookmark.id,
      siblings[index + 1].id,
      "after",
    );
  }
  if (direction === "in" && index > 0 && siblings[index - 1].type === "folder") {
    return moveBookmarkRecord(
      normalized,
      bookmark.id,
      siblings[index - 1].id,
      "inside",
    );
  }
  if (direction === "out" && bookmark.parentId) {
    return moveBookmarkRecord(
      normalized,
      bookmark.id,
      bookmark.parentId,
      "after",
    );
  }
  return normalized;
}

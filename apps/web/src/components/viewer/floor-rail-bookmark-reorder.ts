// Typed port of Survey's bookmarkReorderUtils.js — pure helpers for the
// @dnd-kit sortable bookmark tree (array move, pointer-X → depth projection,
// flatten/rebuild, auto-expand targeting, projection apply).
import type { RailBookmark } from "./floor-rail-model";

export const BOOKMARK_INDENTATION_WIDTH = 24;
export const GROUP_AUTO_EXPAND_OFFSET_PX = 18;

export type BookmarkTreeNode = RailBookmark & {
  children: BookmarkTreeNode[];
  collapsed?: boolean;
};

export type FlattenedBookmarkItem = BookmarkTreeNode & {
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
): T[] {
  const nextItems = items.slice();
  const startIndex = fromIndex < 0 ? nextItems.length + fromIndex : fromIndex;

  if (startIndex < 0 || startIndex >= nextItems.length) {
    return nextItems;
  }

  const [item] = nextItems.splice(startIndex, 1);
  const endIndex = toIndex < 0 ? nextItems.length + toIndex : toIndex;
  nextItems.splice(endIndex, 0, item);
  return nextItems;
}

export function getDragDepth(
  offset: number,
  indentationWidth: number = BOOKMARK_INDENTATION_WIDTH,
) {
  return Math.round(offset / indentationWidth);
}

// Flat parentId/order records → sorted tree. Orphaned parent references fall
// back to root so a bad stored record can never hide a whole branch.
export function buildBookmarkNodeTree(bookmarks: RailBookmark[]): BookmarkTreeNode[] {
  const nodesById = new Map<string, BookmarkTreeNode>();
  const rootItems: BookmarkTreeNode[] = [];

  for (const bookmark of bookmarks) {
    if (!bookmark.name.trim()) continue;
    nodesById.set(bookmark.id, { ...bookmark, children: [] });
  }

  for (const bookmark of bookmarks) {
    const node = nodesById.get(bookmark.id);
    if (!node) continue;
    const parent = bookmark.parentId ? nodesById.get(bookmark.parentId) : null;
    if (parent && parent !== node) {
      parent.children.push(node);
    } else {
      rootItems.push(node);
    }
  }

  const sortByOrder = (items: BookmarkTreeNode[]) => {
    items.sort((a, b) => a.order - b.order);
    items.forEach((item) => sortByOrder(item.children));
  };
  sortByOrder(rootItems);

  return rootItems;
}

export function flattenBookmarkTreeForSort(
  items: BookmarkTreeNode[],
  parentId: string | null = null,
  depth = 0,
): FlattenedBookmarkItem[] {
  return items.reduce<FlattenedBookmarkItem[]>(
    (acc, item, index) => [
      ...acc,
      { ...item, parentId, depth, index },
      ...flattenBookmarkTreeForSort(item.children ?? [], item.id, depth + 1),
    ],
    [],
  );
}

export function removeChildrenOf(
  items: FlattenedBookmarkItem[],
  ids: string[],
): FlattenedBookmarkItem[] {
  const excludedParentIds = [...ids];
  return items.filter((item) => {
    if (item.parentId && excludedParentIds.includes(item.parentId)) {
      if (item.children?.length) {
        excludedParentIds.push(item.id);
      }
      return false;
    }
    return true;
  });
}

export function buildSortableBookmarkTree(
  flattenedItems: FlattenedBookmarkItem[],
): BookmarkTreeNode[] {
  const rootChildren: BookmarkTreeNode[] = [];
  const nodesById = new Map<string, BookmarkTreeNode>();

  const items = flattenedItems.map(
    ({ depth: _depth, index: _index, ...item }): BookmarkTreeNode => ({
      ...item,
      children: [],
    }),
  );

  items.forEach((item) => {
    nodesById.set(item.id, item);
  });

  items.forEach((item) => {
    const parent = item.parentId ? nodesById.get(item.parentId) : null;
    if (parent && parent !== item) {
      item.parentId = parent.id;
      parent.children.push(item);
    } else {
      item.parentId = null;
      rootChildren.push(item);
    }
  });

  return rootChildren;
}

export function getBookmarkProjection(
  items: FlattenedBookmarkItem[],
  activeId: string,
  overId: string,
  dragOffset: number,
  indentationWidth: number = BOOKMARK_INDENTATION_WIDTH,
): BookmarkProjection | null {
  const overItemIndex = items.findIndex(({ id }) => id === overId);
  const activeItemIndex = items.findIndex(({ id }) => id === activeId);
  if (overItemIndex === -1 || activeItemIndex === -1) return null;

  const activeItem = items[activeItemIndex];
  const newItems = arrayMoveBookmarkItems(items, activeItemIndex, overItemIndex);
  const previousItem = newItems[overItemIndex - 1];
  const nextItem = newItems[overItemIndex + 1];
  const canNestUnderPrevious = previousItem?.type === "folder";
  const maxDepth = previousItem
    ? previousItem.depth + (canNestUnderPrevious ? 1 : 0)
    : 0;
  const minDepth = nextItem ? nextItem.depth : 0;
  const dragDepth = getDragDepth(dragOffset, indentationWidth);
  const projectedDepth = activeItem.depth + dragDepth;
  const depth = Math.max(minDepth, Math.min(projectedDepth, maxDepth));

  const getParentId = (): string | null => {
    if (depth === 0 || !previousItem) return null;
    if (depth === previousItem.depth) return previousItem.parentId;
    if (depth > previousItem.depth) {
      return previousItem.type === "folder" ? previousItem.id : previousItem.parentId;
    }

    return (
      newItems
        .slice(0, overItemIndex)
        .reverse()
        .find((item) => item.depth === depth)?.parentId ?? null
    );
  };

  return { depth, maxDepth, minDepth, parentId: getParentId() };
}

export function getAutoExpandTargetFolder(
  items: FlattenedBookmarkItem[],
  activeId: string,
  overId: string,
  dragOffset: number,
): FlattenedBookmarkItem | null {
  if (dragOffset < GROUP_AUTO_EXPAND_OFFSET_PX) return null;

  const overItemIndex = items.findIndex(({ id }) => id === overId);
  const activeItemIndex = items.findIndex(({ id }) => id === activeId);
  if (overItemIndex === -1 || activeItemIndex === -1) return null;

  const reorderedItems = arrayMoveBookmarkItems(items, activeItemIndex, overItemIndex);
  const reorderedOverIndex = reorderedItems.findIndex(({ id }) => id === overId);
  const candidates = [
    items[overItemIndex],
    items[overItemIndex - 1],
    items[overItemIndex + 1],
    reorderedItems[reorderedOverIndex],
    reorderedItems[reorderedOverIndex - 1],
    reorderedItems[reorderedOverIndex + 1],
  ].filter(
    (item, index, list): item is FlattenedBookmarkItem =>
      Boolean(item) &&
      list.findIndex((candidate) => candidate?.id === item?.id) === index,
  );

  return (
    candidates.find(
      (item) =>
        item.type === "folder" &&
        item.id !== activeId &&
        item.collapsed === true &&
        (item.children?.length ?? 0) > 0,
    ) ?? null
  );
}

export function applyBookmarkTreeProjection(
  tree: BookmarkTreeNode[],
  activeId: string | null,
  overId: string | null,
  projection: BookmarkProjection | null,
): BookmarkTreeNode[] {
  if (!projection || !activeId || !overId) return tree;

  const clonedItems = JSON.parse(
    JSON.stringify(flattenBookmarkTreeForSort(tree)),
  ) as FlattenedBookmarkItem[];
  const overIndex = clonedItems.findIndex(({ id }) => id === overId);
  const activeIndex = clonedItems.findIndex(({ id }) => id === activeId);
  if (overIndex === -1 || activeIndex === -1) return tree;

  clonedItems[activeIndex] = {
    ...clonedItems[activeIndex],
    depth: projection.depth,
    parentId: projection.parentId,
  };

  return buildSortableBookmarkTree(
    arrayMoveBookmarkItems(clonedItems, activeIndex, overIndex),
  );
}

// Projected tree → flat parentId/order records for the data layer's single
// setBookmarks write (replaces Survey's per-item O(n) persistence).
export function flattenTreeToBookmarks(tree: BookmarkTreeNode[]): RailBookmark[] {
  const result: RailBookmark[] = [];
  const visit = (items: BookmarkTreeNode[], parentId: string | null) => {
    items.forEach((item, index) => {
      result.push({
        id: item.id,
        name: item.name,
        type: item.type,
        sheetNumber: item.sheetNumber,
        sheetKey: item.sheetKey,
        floorId: item.floorId,
        pageIndex: item.pageIndex,
        parentId,
        order: index,
      });
      visit(item.children ?? [], item.id);
    });
  };
  visit(tree, null);
  return result;
}

export function collectDescendantFolderIds(
  tree: BookmarkTreeNode[],
  folderId: string,
): string[] {
  const findNode = (items: BookmarkTreeNode[]): BookmarkTreeNode | null => {
    for (const item of items) {
      if (item.id === folderId) return item;
      const found = findNode(item.children ?? []);
      if (found) return found;
    }
    return null;
  };

  const descendantIds: string[] = [];
  const collect = (items: BookmarkTreeNode[]) => {
    for (const item of items) {
      if (item.type === "folder") descendantIds.push(item.id);
      collect(item.children ?? []);
    }
  };
  collect(findNode(tree)?.children ?? []);
  return descendantIds;
}

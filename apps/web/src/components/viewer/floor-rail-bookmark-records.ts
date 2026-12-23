import type { RailBookmark } from "./floor-rail-model";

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

/** Stored bookmarks made safe to draw: one id each, no lost or looped parents, and an order with no gaps. */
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

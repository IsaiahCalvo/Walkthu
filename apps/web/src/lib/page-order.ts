import type { PageViewTransform } from "./page-view-transform";
export type PageOrderReference = PageViewTransform & {
  floorId: string;
  assetId: string;
  pageIndex: number;
  hidden?: true;
  sourcePageIndex?: number;
  blank?: true;
};

export const MAX_ORDERED_PAGES = 2_000;
export type PageCopyReference = {
  floorId: string;
  sourcePageIndex: number;
  pageIndex: number;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePageOrder(value: unknown): PageOrderReference[] | null {
  if (!Array.isArray(value) || value.length > MAX_ORDERED_PAGES) return null;
  const seen = new Set<string>();
  const result: PageOrderReference[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const keys = Object.keys(item);
    if (
      keys.length < 3 ||
      keys.length > 9 ||
      !keys.every((key) =>
        [
          "floorId",
          "assetId",
          "pageIndex",
          "hidden",
          "sourcePageIndex",
          "blank",
          "rotation",
          "mirrorH",
          "mirrorV",
        ].includes(key),
      ) ||
      ["hidden", "blank", "mirrorH", "mirrorV"].some(
        (key) => keys.includes(key) && item[key] !== true,
      ) ||
      (keys.includes("rotation") && ![90, 180, 270].includes(item.rotation)) ||
      (keys.includes("sourcePageIndex") &&
        (!Number.isInteger(item.sourcePageIndex) ||
          item.sourcePageIndex < 0 ||
          item.sourcePageIndex > 1_000_000))
    )
      return null;
    if (
      typeof item.floorId !== "string" ||
      !UUID.test(item.floorId) ||
      typeof item.assetId !== "string" ||
      !UUID.test(item.assetId) ||
      !Number.isSafeInteger(item.pageIndex) ||
      item.pageIndex < 0 ||
      item.pageIndex > 2_147_483_647 ||
      item.pageIndex > 1_000_000 !== keys.includes("sourcePageIndex") ||
      (item.blank && !keys.includes("sourcePageIndex"))
    )
      return null;
    const key = `${item.floorId.toLowerCase()}:${item.pageIndex}`;
    if (seen.has(key)) return null;
    seen.add(key);
    result.push({
      floorId: item.floorId.toLowerCase(),
      assetId: item.assetId.toLowerCase(),
      pageIndex: item.pageIndex,
      ...(item.hidden ? { hidden: true as const } : {}),
      ...(item.sourcePageIndex !== undefined
        ? { sourcePageIndex: item.sourcePageIndex }
        : {}),
      ...(item.blank ? { blank: true as const } : {}),
      ...(item.rotation ? { rotation: item.rotation as 90 | 180 | 270 } : {}),
      ...(item.mirrorH ? { mirrorH: true as const } : {}),
      ...(item.mirrorV ? { mirrorV: true as const } : {}),
    });
  }
  return result.length && result.every((page) => page.hidden) ? null : result;
}

export function orderPages<
  T extends { floorId: string; assetId?: string; pageIndex: number },
>(pages: readonly T[], order: readonly PageOrderReference[]): T[] {
  const ranks = new Map(
    order.map((page, index) => [
      `${page.floorId}:${page.assetId}:${page.pageIndex}`,
      index,
    ]),
  );
  const hidden = new Set(
    order
      .filter((page) => page.hidden)
      .map((page) => `${page.floorId}:${page.assetId}:${page.pageIndex}`),
  );
  return pages
    .map((page, index) => ({
      page,
      index,
      rank:
        ranks.get(`${page.floorId}:${page.assetId}:${page.pageIndex}`) ??
        Infinity,
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .filter(
      ({ page }) =>
        !hidden.has(`${page.floorId}:${page.assetId}:${page.pageIndex}`),
    )
    .map(({ page }) => page);
}

// Moving a display position never renumbers the source page or its annotations.
export function movePageKeys(
  keys: readonly string[],
  selected: readonly string[],
  target: string,
  position: "before" | "after",
): string[] {
  const selection = new Set(selected);
  if (selection.has(target) || !keys.includes(target)) return [...keys];
  const moved = keys.filter((key) => selection.has(key));
  if (!moved.length) return [...keys];
  const remaining = keys.filter((key) => !selection.has(key));
  const index = remaining.indexOf(target) + (position === "after" ? 1 : 0);
  return [...remaining.slice(0, index), ...moved, ...remaining.slice(index)];
}

export function floorPageOrder(
  order: readonly PageOrderReference[],
  floorId: string,
  assetId: string,
): number[] {
  return order
    .filter((page) => page.floorId === floorId && page.assetId === assetId)
    .map((page) => page.pageIndex);
}

export function completePageIndices(
  pageCount: number,
  requested: readonly number[],
): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const index of requested) {
    if (
      Number.isInteger(index) &&
      index >= 0 &&
      index < pageCount &&
      !seen.has(index)
    ) {
      seen.add(index);
      result.push(index);
    }
  }
  for (let index = 0; index < pageCount; index += 1)
    if (!seen.has(index)) result.push(index);
  return result;
}

export function floorPageLayout(
  order: readonly PageOrderReference[],
  floorId: string,
  assetId: string,
): Array<Omit<PageOrderReference, "floorId" | "assetId">> {
  return order
    .filter((page) => page.floorId === floorId && page.assetId === assetId)
    .map(page=>{const layout={...page};Reflect.deleteProperty(layout,"floorId");Reflect.deleteProperty(layout,"assetId");return layout;});
}

export function materializePageReferences<
  T extends {
    floorId: string;
    assetId?: string;
    pageIndex: number;
    pageKey?: string;
    key?: string;
  },
>(pages: readonly T[], order: readonly PageOrderReference[]): T[] {
  const result = pages.map((page) => {
    const ref = order.find(
      (ref) =>
        ref.floorId === page.floorId &&
        ref.pageIndex === page.pageIndex &&
        (page.assetId === undefined || page.assetId === ref.assetId),
    );
    return ref ? { ...page, ...ref } : page;
  });
  for (const ref of order) {
    if (
      ref.sourcePageIndex === undefined ||
      pages.some(
        (page) =>
          page.floorId === ref.floorId && page.pageIndex === ref.pageIndex,
      )
    )
      continue;
    const source = pages.find(
      (page) =>
        page.floorId === ref.floorId &&
        page.pageIndex === ref.sourcePageIndex &&
        (page.assetId === undefined || page.assetId === ref.assetId),
    );
    if (!source) continue;
    result.push({
      ...source,
      ...ref,
      ...("key" in source ? { key: `${ref.floorId}:${ref.pageIndex}` } : {}),
      ...("pageKey" in source
        ? { pageKey: `${ref.floorId}:${ref.pageIndex}` }
        : {}),
    });
  }
  return result;
}

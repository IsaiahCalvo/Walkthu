/**
 * Page display order, after Survey's Pages tab: the salesperson can drag a
 * page to a new spot or delete it. Neither touches the uploaded file or the
 * marks on a page. The walkthrough keeps one list of page identities
 * (`walkthroughs.page_order`); a page missing from it keeps its natural spot
 * after the listed ones, and a `hidden` page is deleted from view (undo puts
 * it back).
 */
export type PageRotationDegrees = 90 | 180 | 270;
export type PageOrderReference = {
  floorId: string;
  assetId: string;
  pageIndex: number;
  hidden?: true;
  /** Clockwise view turn, after Survey's Rotate page. Marks stay in page coordinates. */
  rotation?: PageRotationDegrees;
  /**
   * Added pages (index above the file's) name the file page they show: a copy
   * shows that page's drawing, a blank page only takes its size.
   */
  sourcePageIndex?: number;
  /** An added empty page, after Survey's Insert blank page. */
  blank?: true;
  /**
   * A blank page's own size in PDF points, from the size picker (Survey's
   * Letter, Tabloid, ARCH D...). Without it the page takes its source's size.
   */
  widthPt?: number;
  heightPt?: number;
  /** A blank page's printed lines (Survey's Template page below): a paper id. */
  paper?: string;
};

const PAPER_ID = /^[a-z0-9-]{1,40}$/;

/** A blank page's paper id, or nothing: only added blank pages have one. */
export function blankPagePaper(page: { blank?: boolean; paper?: unknown }): { paper: string } | undefined {
  return page.blank && typeof page.paper === "string" && PAPER_ID.test(page.paper) ? { paper: page.paper } : undefined;
}

/** Smallest and largest blank page side, in PDF points (1 in to 200 in). */
export const MIN_PAGE_SIDE_PT = 72;
export const MAX_PAGE_SIDE_PT = 14_400;

function isPageSidePt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_PAGE_SIDE_PT &&
    value <= MAX_PAGE_SIDE_PT
  );
}

/** A blank page's picked size, or undefined when it takes its source's. */
export function blankPageSizePt(
  page: { blank?: boolean; widthPt?: number; heightPt?: number },
): { widthPt: number; heightPt: number } | undefined {
  return page.blank && isPageSidePt(page.widthPt) && isPageSidePt(page.heightPt)
    ? { widthPt: page.widthPt, heightPt: page.heightPt }
    : undefined;
}

const ROTATIONS: readonly unknown[] = [90, 180, 270];

/** Turns a page a quarter clockwise (1) or anticlockwise (-1); 0 means upright. */
export function turnPageRotation(current: number | undefined, direction: 1 | -1): 0 | PageRotationDegrees {
  const next = ((((current ?? 0) + direction * 90) % 360) + 360) % 360;
  return next as 0 | PageRotationDegrees;
}

export const MAX_ORDERED_PAGES = 2_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Pages added in Walkthru (blank pages and copies) take an index above this
// one, so they never clash with a page of the file.
export const MAX_SOURCE_PAGE_INDEX = 1_000_000;

export function isAddedPageIndex(pageIndex: number) {
  return pageIndex > MAX_SOURCE_PAGE_INDEX;
}

export function pageOrderKey(page: { floorId: string; pageIndex: number }) {
  return `${page.floorId}:${page.pageIndex}`;
}

/** Reads a stored order. Returns null when it is not a list we can trust. */
export function parsePageOrder(value: unknown): PageOrderReference[] | null {
  if (!Array.isArray(value) || value.length > MAX_ORDERED_PAGES) return null;
  const seen = new Set<string>();
  const result: PageOrderReference[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const record = item as Record<string, unknown>;
    if (
      typeof record.floorId !== "string" ||
      !UUID.test(record.floorId) ||
      typeof record.assetId !== "string" ||
      !UUID.test(record.assetId) ||
      typeof record.pageIndex !== "number" ||
      !Number.isSafeInteger(record.pageIndex) ||
      record.pageIndex < 0 ||
      ("hidden" in record && record.hidden !== true) ||
      ("rotation" in record && !ROTATIONS.includes(record.rotation)) ||
      ("blank" in record && record.blank !== true) ||
      ("widthPt" in record) !== ("heightPt" in record) ||
      ("widthPt" in record &&
        (record.blank !== true || !isPageSidePt(record.widthPt) || !isPageSidePt(record.heightPt))) ||
      ("paper" in record && !blankPagePaper(record as { blank?: boolean; paper?: unknown })) ||
      (record.pageIndex > MAX_SOURCE_PAGE_INDEX) !== ("sourcePageIndex" in record) ||
      ("sourcePageIndex" in record &&
        (typeof record.sourcePageIndex !== "number" ||
          !Number.isSafeInteger(record.sourcePageIndex) ||
          record.sourcePageIndex < 0 ||
          record.sourcePageIndex > MAX_SOURCE_PAGE_INDEX))
    ) {
      return null;
    }
    const page: PageOrderReference = {
      floorId: record.floorId.toLowerCase(),
      assetId: record.assetId.toLowerCase(),
      pageIndex: record.pageIndex,
      ...(record.hidden === true ? { hidden: true as const } : {}),
      ...(ROTATIONS.includes(record.rotation)
        ? { rotation: record.rotation as PageRotationDegrees }
        : {}),
      ...(typeof record.sourcePageIndex === "number"
        ? { sourcePageIndex: record.sourcePageIndex }
        : {}),
      ...(record.blank === true ? { blank: true as const } : {}),
      ...(blankPageSizePt(record as { blank?: boolean; widthPt?: number; heightPt?: number }) ?? {}),
      ...(blankPagePaper(record as { blank?: boolean; paper?: unknown }) ?? {}),
    };
    const key = pageOrderKey(page);
    if (seen.has(key)) return null;
    seen.add(key);
    result.push(page);
  }
  return result;
}

type OrderablePage = {
  floorId: string;
  assetId?: string;
  pageIndex: number;
  sourcePageIndex?: number;
  blank?: boolean;
  widthPt?: number;
  heightPt?: number;
  paper?: string;
};

function addedFields(page: OrderablePage) {
  if (!isAddedPageIndex(page.pageIndex) || page.sourcePageIndex === undefined) return {};
  return {
    sourcePageIndex: page.sourcePageIndex,
    ...(page.blank ? { blank: true as const } : {}),
    ...(blankPageSizePt(page) ?? {}),
    ...(blankPagePaper(page) ?? {}),
  };
}

function sameSource(page: OrderablePage, reference: PageOrderReference) {
  return !page.assetId || page.assetId.toLowerCase() === reference.assetId;
}

/**
 * Pages in display order. Listed pages come first in list order; pages the
 * list does not name (new uploads, a replaced file) follow in natural order.
 * A reference to an older file of a floor no longer applies.
 */
export function orderPages<T extends OrderablePage>(
  pages: readonly T[],
  order: readonly PageOrderReference[],
  { includeHidden = false }: { includeHidden?: boolean } = {},
): T[] {
  const byKey = new Map(order.map((page, index) => [pageOrderKey(page), { page, index }]));
  return pages
    .map((page, index) => {
      const listed = byKey.get(pageOrderKey(page));
      const applies = listed && sameSource(page, listed.page);
      return {
        page,
        index,
        rank: applies ? listed.index : Infinity,
        hidden: Boolean(applies && listed.page.hidden),
      };
    })
    .filter((entry) => includeHidden || !entry.hidden)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.page);
}

/** The keys of the pages the order deletes from view. */
export function hiddenPageKeys(
  pages: readonly OrderablePage[],
  order: readonly PageOrderReference[],
): Set<string> {
  const visible = new Set(orderPages(pages, order).map(pageOrderKey));
  return new Set(pages.map(pageOrderKey).filter((key) => !visible.has(key)));
}

/** Moves the selected keys before or after the target, keeping their order. */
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

/**
 * The full list to save: every page of every floor, visible pages in the
 * given order, then the deleted ones. Returns null if a key is unknown or
 * every page would be deleted.
 */
export function buildPageOrder(
  pages: readonly (OrderablePage & { assetId: string })[],
  visibleKeys: readonly string[],
  hiddenKeys: ReadonlySet<string>,
  rotations: ReadonlyMap<string, number> = new Map(),
): PageOrderReference[] | null {
  const turn = (key: string) => {
    const rotation = rotations.get(key);
    return ROTATIONS.includes(rotation) ? { rotation: rotation as PageRotationDegrees } : {};
  };
  const byKey = new Map(pages.map((page) => [pageOrderKey(page), page]));
  const seen = new Set<string>();
  const result: PageOrderReference[] = [];
  for (const key of visibleKeys) {
    const page = byKey.get(key);
    if (!page || seen.has(key) || hiddenKeys.has(key)) return null;
    seen.add(key);
    result.push({
      floorId: page.floorId,
      assetId: page.assetId,
      pageIndex: page.pageIndex,
      ...addedFields(page),
      ...turn(key),
    });
  }
  if (!result.length) return null;
  for (const page of pages) {
    const key = pageOrderKey(page);
    if (seen.has(key)) continue;
    if (!hiddenKeys.has(key)) return null;
    seen.add(key);
    result.push({
      floorId: page.floorId,
      assetId: page.assetId,
      pageIndex: page.pageIndex,
      hidden: true,
      ...addedFields(page),
      ...turn(key),
    });
  }
  return result;
}

/** Turned pages by key. A reference to an older file of a floor no longer applies. */
export function pageRotations(
  pages: readonly OrderablePage[],
  order: readonly PageOrderReference[],
): Record<string, PageRotationDegrees> {
  const byKey = new Map(order.map((page) => [pageOrderKey(page), page]));
  const result: Record<string, PageRotationDegrees> = {};
  for (const page of pages) {
    const key = pageOrderKey(page);
    const listed = byKey.get(key);
    if (listed?.rotation && sameSource(page, listed)) result[key] = listed.rotation;
  }
  return result;
}

/** True when the order changes nothing about what the viewer shows. */
export function isNaturalPageOrder(
  pages: readonly OrderablePage[],
  order: readonly PageOrderReference[],
) {
  const ordered = orderPages(pages, order, { includeHidden: true });
  if (ordered.length !== pages.length) return false;
  if (hiddenPageKeys(pages, order).size > 0) return false;
  if (Object.keys(pageRotations(pages, order)).length > 0) return false;
  if (pages.some((page) => isAddedPageIndex(page.pageIndex))) return false;
  return ordered.every((page, index) => page === pages[index]);
}

/**
 * A floor's pages (0-based) in export order: its visible pages in display
 * order, blank pages included by their added index. Deleted pages are left out.
 */
export function floorExportPageLayout(
  floorId: string,
  assetId: string,
  pageCount: number,
  order: readonly PageOrderReference[],
): number[] {
  const pages = [
    ...Array.from({ length: pageCount }, (_, pageIndex) => ({
      floorId,
      assetId,
      pageIndex,
    })),
    ...addedPages(floorId, assetId, order),
  ];
  return orderPages(pages, order).map((page) => page.pageIndex);
}

export type AddedPageReference = PageOrderReference & { sourcePageIndex: number };

/** The pages (blank pages and copies) the order adds to one floor's file, in index order. */
export function addedPages(
  floorId: string,
  assetId: string,
  order: readonly PageOrderReference[],
): AddedPageReference[] {
  return order
    .filter(
      (page): page is AddedPageReference =>
        page.floorId === floorId &&
        page.assetId === assetId.toLowerCase() &&
        isAddedPageIndex(page.pageIndex) &&
        page.sourcePageIndex !== undefined,
    )
    .sort((a, b) => a.pageIndex - b.pageIndex);
}

/** The blank pages the order adds to one floor's file, in index order. */
export function addedBlankPages(
  floorId: string,
  assetId: string,
  order: readonly PageOrderReference[],
): AddedPageReference[] {
  return addedPages(floorId, assetId, order).filter((page) => page.blank === true);
}

/**
 * The index for a new page on a floor: one past the highest added page. Pass
 * every index still holding nodes or marks (an undone copy keeps its rows),
 * so a new page never lands on old content.
 */
export function nextAddedPageIndex(
  pages: readonly { floorId: string; pageIndex: number }[],
  floorId: string,
  usedIndices: Iterable<number> = [],
) {
  let max = MAX_SOURCE_PAGE_INDEX;
  for (const page of pages) if (page.floorId === floorId) max = Math.max(max, page.pageIndex);
  for (const index of usedIndices) max = Math.max(max, index);
  return max + 1;
}

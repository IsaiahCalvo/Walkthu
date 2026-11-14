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
};

const ROTATIONS: readonly unknown[] = [90, 180, 270];

/** Turns a page a quarter clockwise (1) or anticlockwise (-1); 0 means upright. */
export function turnPageRotation(current: number | undefined, direction: 1 | -1): 0 | PageRotationDegrees {
  const next = ((((current ?? 0) + direction * 90) % 360) + 360) % 360;
  return next as 0 | PageRotationDegrees;
}

export const MAX_ORDERED_PAGES = 2_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The server also accepts copied ("virtual") pages above this index. Walkthru
// does not make them yet, so they are left out of what it shows.
const MAX_SOURCE_PAGE_INDEX = 1_000_000;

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
      ("rotation" in record && !ROTATIONS.includes(record.rotation))
    ) {
      return null;
    }
    if (record.pageIndex > MAX_SOURCE_PAGE_INDEX) continue;
    const page: PageOrderReference = {
      floorId: record.floorId.toLowerCase(),
      assetId: record.assetId.toLowerCase(),
      pageIndex: record.pageIndex,
      ...(record.hidden === true ? { hidden: true as const } : {}),
      ...(ROTATIONS.includes(record.rotation)
        ? { rotation: record.rotation as PageRotationDegrees }
        : {}),
    };
    const key = pageOrderKey(page);
    if (seen.has(key)) return null;
    seen.add(key);
    result.push(page);
  }
  return result;
}

type OrderablePage = { floorId: string; assetId?: string; pageIndex: number };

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
  return ordered.every((page, index) => page === pages[index]);
}

/**
 * A floor's source pages (0-based) in export order: its visible pages in
 * display order. Deleted pages are left out.
 */
export function floorExportPageLayout(
  floorId: string,
  assetId: string,
  pageCount: number,
  order: readonly PageOrderReference[],
): number[] {
  const pages = Array.from({ length: pageCount }, (_, pageIndex) => ({
    floorId,
    assetId,
    pageIndex,
  }));
  return orderPages(pages, order).map((page) => page.pageIndex);
}

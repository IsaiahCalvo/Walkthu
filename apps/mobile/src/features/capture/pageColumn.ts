import { turnPoint } from "@/lib/planLayout";

/**
 * Survey's phone pages (PdfjsViewerContainer.jsx, phoneLayout): every page of
 * the document stands in one column that scrolls Down without a break, 12px
 * between pages, 14px at each side, a page never wider than 390px. The whole
 * column zooms as one: a pinch, the zoom buttons and the Fit choices change the
 * column's scale, and every page moves with it.
 *
 * Here the column is laid out once at "fit width" (scale 1). A view
 * `{ scale, x, y }` draws the column's point p at x + scale * p on screen, the
 * same view the single page used (planGeometry, planPan), so the pan, pinch,
 * momentum and edge stretch of the plan move the column unchanged.
 *
 * Pure worklet math, tested in pageColumn.test.ts.
 */

/** Survey's MOBILE_GAP, MOBILE_PAD_X, MOBILE_PAGE_MAX_WIDTH. */
export const COLUMN_GAP = 12;
export const COLUMN_PAD_X = 14;
export const COLUMN_PAGE_MAX_WIDTH = 390;

export type ColumnMetrics = { gap: number; padX: number; maxPageWidth: number | null };
/** Survey's phone layout (the screen's short side under 600): narrow gaps and the 390px page cap. */
export const PHONE_COLUMN: ColumnMetrics = { gap: COLUMN_GAP, padX: COLUMN_PAD_X, maxPageWidth: COLUMN_PAGE_MAX_WIDTH };
/** Survey's desktop layout (a tablet): GAP 16, PAD 20, no cap. */
export const WIDE_COLUMN: ColumnMetrics = { gap: 16, padX: 20, maxPageWidth: null };
/** Survey's layoutMode.js: a screen whose short side is under 600 is a phone. */
export function columnMetrics(screen: { width: number; height: number }) {
  return Math.min(screen.width, screen.height) < 600 ? PHONE_COLUMN : WIDE_COLUMN;
}

export type ColumnView = { scale: number; x: number; y: number };
type Size = { width: number; height: number };

export type ColumnLayout = {
  /** The space between pages (and above the first, below the last) at scale 1. */
  gap: number;
  /** The column's own width at scale 1 (the view's width). */
  width: number;
  /** The column's height at scale 1: every page, a gap above each and one below the last. */
  height: number;
  /** Each page's left edge, width, top edge and height at scale 1. */
  left: number;
  pageWidth: number;
  tops: number[];
  heights: number[];
};

/**
 * The column for pages of these shapes (width / height, as shown, after any
 * turn). A page whose shape is not known yet takes `fallback`, so the column
 * has its full length from the start.
 */
export function columnLayout(boxWidth: number, aspects: readonly (number | null | undefined)[], fallback = 1.5,
  metrics: ColumnMetrics = PHONE_COLUMN): ColumnLayout {
  "worklet";
  const { gap, padX, maxPageWidth } = metrics;
  const width = boxWidth > 0 && Number.isFinite(boxWidth) ? boxWidth : 0;
  const pageWidth = Math.max(1, Math.min(maxPageWidth ?? Infinity, width - padX * 2));
  const left = Math.max(0, (width - pageWidth) / 2);
  const safe = fallback > 0 && Number.isFinite(fallback) ? fallback : 1.5;
  const tops: number[] = [];
  const heights: number[] = [];
  let y = gap;
  for (let index = 0; index < aspects.length; index++) {
    const aspect = aspects[index];
    const height = pageWidth / (aspect && aspect > 0 && Number.isFinite(aspect) ? aspect : safe);
    tops.push(y);
    heights.push(height);
    y += height + gap;
  }
  return { gap, width, height: aspects.length ? y : 0, left, pageWidth, tops, heights };
}

/**
 * Survey's pickCurrentPage (utils/pageNavigationMath.js): the page you are
 * looking at is the one with the largest share of its own height on screen.
 * A tie keeps the current page when it is one of the tied, else the upper one.
 * Nothing on screen (a view inside a gap): the last page whose top is above the
 * view's bottom. Indexes count from 0; -1 for an empty column.
 */
export function pickCurrentPage(layout: Pick<ColumnLayout, "tops" | "heights">, view: ColumnView, boxHeight: number, current = -1) {
  "worklet";
  const count = Math.min(layout.tops.length, layout.heights.length);
  if (!count || !(view.scale > 0)) return count ? 0 : -1;
  const viewTop = -view.y / view.scale;
  const viewBottom = viewTop + boxHeight / view.scale;
  let best = -1;
  let bestShare = -1;
  let currentShare = -1;
  for (let index = 0; index < count; index++) {
    const top = layout.tops[index]!;
    const height = layout.heights[index]!;
    if (!(height > 0)) continue;
    const visible = Math.min(top + height, viewBottom) - Math.max(top, viewTop);
    if (visible <= 0) continue;
    const share = visible / height;
    if (index === current) currentShare = share;
    if (share > bestShare + 0.001) { best = index; bestShare = share; }
  }
  if (best < 0) {
    let last = 0;
    for (let index = 0; index < count; index++) if (layout.heights[index]! > 0 && layout.tops[index]! <= viewBottom) last = index;
    return last;
  }
  if (currentShare >= 0 && currentShare >= bestShare - 0.001) return current;
  return best;
}

/**
 * The pages to draw: those on screen, and those within `overscan` screens of
 * it, so a page has its picture before it scrolls in. At most `max` pages,
 * kept round the current one, so a far zoom-out never mounts a whole set.
 * Returns the first and last index (inclusive), or null for none.
 */
export function mountedPages(layout: Pick<ColumnLayout, "tops" | "heights">, view: ColumnView, boxHeight: number,
  overscan = 0.75, max = 8): { first: number; last: number } | null {
  "worklet";
  const count = Math.min(layout.tops.length, layout.heights.length);
  if (!count || !(view.scale > 0) || !(boxHeight > 0)) return null;
  const screen = boxHeight / view.scale;
  const top = -view.y / view.scale - screen * overscan;
  const bottom = -view.y / view.scale + screen * (1 + overscan);
  let first = -1;
  let last = -1;
  for (let index = 0; index < count; index++) {
    const pageTop = layout.tops[index]!;
    if (pageTop + layout.heights[index]! < top || pageTop > bottom) continue;
    if (first < 0) first = index;
    last = index;
  }
  if (first < 0) {
    const current = pickCurrentPage(layout, view, boxHeight);
    return { first: current, last: current };
  }
  if (last - first + 1 > max) {
    const current = pickCurrentPage(layout, view, boxHeight);
    const half = Math.floor((max - 1) / 2);
    first = Math.max(first, Math.min(current - half, last - max + 1));
    last = first + max - 1;
  }
  return { first, last };
}

/** One page's own view: its point p (in its own points at scale 1) shows at x + scale * p. */
export function pageView(layout: Pick<ColumnLayout, "left" | "tops">, index: number, view: ColumnView): ColumnView {
  "worklet";
  const top = layout.tops[index] ?? 0;
  return { scale: view.scale, x: view.x + layout.left * view.scale, y: view.y + top * view.scale };
}

/**
 * Which page a point on screen is on, and where on it as a share of the page
 * as shown (0 to 1 across and down), or null in a gap or beside the column.
 * `slop` points (on screen) round each page still count as that page, so a
 * touch that starts just off an edge draws on the nearest page.
 */
export function pageAtPoint(layout: ColumnLayout, view: ColumnView, point: { x: number; y: number }, slop = 0) {
  "worklet";
  if (!(view.scale > 0) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const x = (point.x - view.x) / view.scale;
  const y = (point.y - view.y) / view.scale;
  const room = slop / view.scale;
  if (x < layout.left - room || x > layout.left + layout.pageWidth + room) return null;
  let best: { index: number; x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (let index = 0; index < layout.tops.length; index++) {
    const top = layout.tops[index]!;
    const height = layout.heights[index]!;
    const distance = y < top ? top - y : y > top + height ? y - top - height : 0;
    if (distance > room || distance >= bestDistance) continue;
    bestDistance = distance;
    best = { index, x: (x - layout.left) / layout.pageWidth, y: (y - top) / height };
    if (!distance) break;
  }
  return best;
}

/**
 * The same point as a share of the unturned source page (marks and Nodes are
 * stored on the page as it was drawn, before any turn).
 */
export function sourcePoint(shown: { x: number; y: number }, rotation = 0) {
  return turnPoint(shown.x, shown.y, (360 - rotation) % 360);
}

/**
 * Survey's zoom-out floor (utils/pdfZoomMath.js WIDTH_FIT_MINIMUM_FRACTION,
 * getWidthFitMinimumScale; docs/VIEWER-PAN-ZOOM-RULES.md rule 5): a quarter
 * of fit width, Drawboard's limit, whatever the page count or shapes.
 */
export const WIDTH_FIT_MINIMUM_FRACTION = 0.25;

/**
 * How far out the column may zoom. The column is laid out at Survey's fit
 * width (scale 1: each page min(view - 2 * 14, 390) wide, Survey's
 * getFitWidthForContainer), so Survey's floor of a quarter of fit width is
 * scale 0.25 here. The layout and box stay as arguments for the callers.
 */
export function columnMinScale(_layout: Pick<ColumnLayout, "heights" | "gap">, _box: Size) {
  "worklet";
  return WIDTH_FIT_MINIMUM_FRACTION;
}

/**
 * Where a page move lands (Survey's goToPage): the page's top, with its own
 * gap above it showing, at the top of the view, held inside the column's
 * scroll room. The view's scale and sideways place stay.
 */
export function pageLandingY(layout: ColumnLayout, index: number, view: ColumnView, boxHeight: number) {
  "worklet";
  const top = layout.tops[Math.max(0, Math.min(layout.tops.length - 1, index))] ?? 0;
  const y = -(top - layout.gap) * view.scale;
  const free = boxHeight - layout.height * view.scale;
  if (free >= 0) return free / 2;
  return Math.min(0, Math.max(free, y));
}

/**
 * Survey's planPageGlide (utils/pageScrollGlide.js): a move further than two
 * screens first jumps to one screen short of the target, then glides the last
 * screen; a nearer one glides all the way. Returns where the glide starts, or
 * null when there is nothing to move.
 */
export function planPageGlide(from: number, to: number, screen: number) {
  "worklet";
  if (!Number.isFinite(from) || !Number.isFinite(to) || Math.abs(to - from) < 0.5) return null;
  const height = screen > 0 ? screen : 800;
  if (Math.abs(to - from) > 2 * height) return { start: to - Math.sign(to - from) * height, to, jumped: true };
  return { start: from, to, jumped: false };
}

/** Survey's easeOutCubic, the page glide's curve over PAGE_GLIDE_MS. */
export function easeOutCubic(t: number) {
  "worklet";
  const u = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * A Fit choice for the column (the View card): `page` shows the whole page,
 * `width` the page across the view (Survey's fit width: the page's 390px cap
 * holds on a phone), `height` the page's full height. The page lands centred on screen
 * (top first when it is taller than the view).
 */
export function columnFit(target: "page" | "width" | "height", layout: ColumnLayout, index: number, box: Size,
  min = columnMinScale(layout, box), max = 20): ColumnView {
  "worklet";
  const height = layout.heights[index] ?? 0;
  const byHeight = height > 0 ? (box.height - layout.gap * 2) / height : 1;
  const byWidth = 1;
  const wanted = target === "width" ? byWidth : target === "height" ? byHeight : Math.min(byWidth, byHeight);
  const scale = Math.min(max, Math.max(min, wanted));
  const top = layout.tops[index] ?? 0;
  const shown = height * scale;
  const x = (box.width - layout.width * scale) / 2;
  const y = shown <= box.height ? (box.height - shown) / 2 - top * scale : -(top - layout.gap) * scale;
  const free = box.height - layout.height * scale;
  return { scale, x, y: free >= 0 ? free / 2 : Math.min(0, Math.max(free, y)) };
}

/**
 * Keep the page you were looking at in place when the column's layout
 * changes (a page's shape became known, the view got wider): the same share
 * of page `anchor` stays at the top of the view, at the same scale. When
 * pages were hidden or added, `afterAnchor` is the same page's new place.
 */
export function keepAnchor(before: Pick<ColumnLayout, "tops" | "heights" | "width">, after: ColumnLayout, view: ColumnView, anchor: number,
  box: Size, afterAnchor = anchor): ColumnView {
  "worklet";
  const oldTop = before.tops[anchor];
  const oldHeight = before.heights[anchor];
  const newTop = after.tops[afterAnchor];
  const newHeight = after.heights[afterAnchor];
  if (oldTop === undefined || !oldHeight || newTop === undefined || !newHeight || !(view.scale > 0)) return view;
  const viewTop = -view.y / view.scale;
  const share = (viewTop - oldTop) / oldHeight;
  const y = -(newTop + share * newHeight) * view.scale;
  const freeX = box.width - after.width * view.scale;
  const centreShare = before.width > 0 ? (box.width / 2 - view.x) / (before.width * view.scale) : 0.5;
  const x = freeX >= 0 ? freeX / 2 : Math.min(0, Math.max(freeX, box.width / 2 - centreShare * after.width * view.scale));
  const free = box.height - after.height * view.scale;
  return { scale: view.scale, x, y: free >= 0 ? free / 2 : Math.min(0, Math.max(free, y)) };
}

/**
 * Survey's revealUndoneHistoryPage: a page counts as on screen when any of it
 * shows between `margin` points below the view's top and above its bottom.
 */
export function pageInView(layout: Pick<ColumnLayout, "tops" | "heights">, index: number, view: ColumnView,
  boxHeight: number, margin = 40) {
  "worklet";
  const top = layout.tops[index], height = layout.heights[index];
  if (top === undefined || height === undefined || !(view.scale > 0)) return false;
  const shownTop = view.y + top * view.scale;
  const shownBottom = shownTop + height * view.scale;
  return shownBottom > margin && shownTop < boxHeight - margin;
}

/**
 * The pages to draw while a page move holds the count on `index`: the pages
 * near the view and the one it lands on, when they make one short run;
 * otherwise (a far jump) only the `max` pages round the landing page, so a
 * jump never mounts every page between.
 */
export function mountedWithHeld(range: { first: number; last: number } | null, index: number, count: number, max = 8) {
  "worklet";
  if (!(count > 0) || index < 0) return range;
  if (!range) return { first: index, last: index };
  const first = Math.min(range.first, index), last = Math.max(range.last, index);
  if (last - first + 1 <= max) return { first, last };
  const span = Math.min(max, count);
  const start = Math.max(0, Math.min(index - Math.floor((span - 1) / 2), count - span));
  return { first: start, last: start + span - 1 };
}

/**
 * Whether a touch on another page may make it the page in use: not while
 * work on this page would be lost (a mark's unsaved change, a polygon's or
 * measurement's corners, a callout's text).
 */
export function canLeaveForTouch(held: { dirty: boolean; corners: number; draft: boolean }) {
  return !held.dirty && held.corners === 0 && !held.draft;
}

/**
 * The page to hold in place when the column's pages change (a sync hides or
 * adds one): `page` itself when it stays, else the nearest page after it
 * that stays, else the nearest before. Its place in the old and new order
 * (indexes), or null when no page stays.
 */
export function anchorPage(before: readonly number[], after: readonly number[], page: number) {
  const at = new Map(after.map((entry, index) => [entry, index]));
  const own = before.indexOf(page);
  const order = own < 0 ? before.map((_, index) => index)
    : [...before.keys()].slice(own).concat([...before.keys()].slice(0, own).reverse());
  for (const index of order) {
    const next = at.get(before[index]!);
    if (next !== undefined) return { before: index, after: next, page: before[index]! };
  }
  return null;
}

/**
 * Keeps every floating menu inside the window (KAL-793, owner 2026-11-17:
 * "every pop-up and drop-down... fits within what can be seen"). The safety
 * net that slides and caps a menu once it is on screen is Survey's own
 * utils/keepOnScreen.js, mirrored (KAL-966). Below it: how Walkthru's own
 * popovers and menus place themselves in the first place.
 */
export { installKeepOnScreen, keepOnScreenFit } from "@/vendor/survey-viewer/src/utils/keepOnScreen.js";

import { standingParts } from "@/lib/standing-parts";

const EDGE = 8;

/**
 * How close to each side of the window a menu may stand: 8px, and on a phone
 * clear of the clock, the camera and the home bar too.
 */
export function screenEdges(): { left: number; top: number; right: number; bottom: number } {
  const css = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const edge = (side: string) => EDGE + (Number.parseFloat(css?.getPropertyValue(`--app-safe-${side}`) ?? "") || 0);
  return { left: edge("left"), top: edge("top"), right: edge("right"), bottom: edge("bottom") };
}

/**
 * Where a card that hangs off a bar fits: on the side it asks for when that
 * fits, else on the other side when that fits, else on the roomier side,
 * scrolling. It also slides sideways to stay inside `bounds`.
 */
export function placeHangingPopover({
  barRect,
  width,
  height,
  preferred,
  bounds,
  align = "centre",
  edge = EDGE,
  gap = 6,
}: {
  barRect: { left: number; top: number; bottom: number; width: number };
  width: number;
  height: number;
  preferred: "above" | "below";
  bounds: { left: number; top: number; right: number; bottom: number };
  align?: "centre" | "start" | "end";
  edge?: number;
  gap?: number;
}): { side: "above" | "below"; top: number; left: number; maxHeight: number | null } {
  const roomAbove = barRect.top - gap - (bounds.top + edge);
  const roomBelow = bounds.bottom - edge - (barRect.bottom + gap);
  const other = preferred === "above" ? "below" : "above";
  const roomOf = (side: "above" | "below") => (side === "above" ? roomAbove : roomBelow);
  let side: "above" | "below" = preferred;
  if (height > roomOf(preferred) && (height <= roomOf(other) || roomOf(other) > roomOf(preferred))) side = other;
  const room = Math.max(0, Math.floor(roomOf(side)));
  const maxHeight = height > room ? Math.max(Math.min(120, height), room) : null;
  const shown = maxHeight ?? height;
  const wanted =
    align === "start"
      ? barRect.left
      : align === "end"
        ? barRect.left + barRect.width - width
        : barRect.left + barRect.width / 2 - width / 2;
  const minLeft = bounds.left + edge;
  const maxLeft = Math.max(minLeft, bounds.right - edge - width);
  return {
    side,
    left: Math.round(Math.max(minLeft, Math.min(maxLeft, wanted))),
    top: Math.round(side === "below" ? barRect.bottom + gap : barRect.top - gap - shown),
    maxHeight,
  };
}

type Viewport = { width: number; height: number };

/**
 * A menu opened at a point (a right-click): down and right of it when there
 * is room, else flipped left or up, and never past an edge. Taller than the
 * window, it is capped and scrolls.
 */
export function placeMenuAtPoint({
  x,
  y,
  width,
  height,
  viewport,
  edge = EDGE,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  viewport: Viewport;
  edge?: number;
}): { left: number; top: number; maxHeight: number } {
  const maxHeight = Math.max(0, viewport.height - edge * 2);
  const h = Math.min(height, maxHeight);
  // It flips only to a side with room for all of it; else it slides the least
  // it must (Survey's placeAnchoredMenu).
  let left = x + width > viewport.width - edge && x - width >= edge ? x - width : x;
  left = Math.max(edge, Math.min(left, viewport.width - edge - width));
  let top = y + h > viewport.height - edge && y - h >= edge ? y - h : y;
  top = Math.max(edge, Math.min(top, viewport.height - edge - h));
  return { left, top, maxHeight };
}

/**
 * A submenu beside its row: to the right when it fits, else to the left,
 * else over the row's side with the most room. Its top lines up with the
 * row and slides up to stay inside the window.
 */
export function placeSubmenu({
  row,
  width,
  height,
  viewport,
  gap = 2,
  edge = EDGE,
}: {
  row: { left: number; top: number; right: number };
  width: number;
  height: number;
  viewport: Viewport;
  gap?: number;
  edge?: number;
}): { left: number; top: number; maxHeight: number } {
  const maxHeight = Math.max(0, viewport.height - edge * 2);
  const h = Math.min(height, maxHeight);
  const right = row.right + gap;
  const leftSide = row.left - gap - width;
  let left: number;
  if (right + width <= viewport.width - edge) left = right;
  else if (leftSide >= edge) left = leftSide;
  else left = viewport.width - row.right > row.left ? right : leftSide;
  left = Math.max(edge, Math.min(left, viewport.width - edge - width));
  const top = Math.max(edge, Math.min(row.top - 5, viewport.height - edge - h));
  return { left, top, maxHeight };
}

/** The area under the viewer's top bars: its clipped viewport, else the nearest scrolling box round the pages. */
export function viewerBounds(
  target?: Element | null,
  { underToolRow = true }: { underToolRow?: boolean } = {},
): { left: number; top: number; right: number; bottom: number } {
  const whole = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  // The viewer pans with its own camera inside this clipped box.
  const viewport = target
    ? target.closest('[data-testid="viewer-viewport"]')
    : document.querySelector('[data-testid="viewer-viewport"]');
  if (viewport) {
    const box = viewport.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) {
      const bottom = Math.min(window.innerHeight, box.bottom);
      // The tool settings lie over the top of the page (Survey's viewerBounds).
      const rows = underToolRow && document.getElementById("chrome-sub-toolbar-host")?.getBoundingClientRect();
      const under = rows && rows.height > 0 && rows.bottom < bottom ? rows.bottom : 0;
      return {
        left: Math.max(0, box.left),
        top: Math.max(0, box.top, under),
        right: Math.min(window.innerWidth, box.right),
        bottom,
      };
    }
  }
  // Another open walk's pages are in the page too, hidden: take one on screen.
  const shownPage = () => Array.from(document.querySelectorAll("[data-page-index]")).find((page) => page.getClientRects().length > 0);
  let node = (target ?? shownPage())?.parentElement ?? null;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(`${style.overflowY}${style.overflow}`)) {
      const box = node.getBoundingClientRect();
      return {
        left: Math.max(0, box.left),
        top: Math.max(0, box.top),
        right: Math.min(window.innerWidth, box.right),
        bottom: Math.min(window.innerHeight, box.bottom),
      };
    }
    node = node.parentElement;
  }
  return whole;
}

/** Chrome laid over the page on a phone (the tool rail, the pinned bar, a
 * sheet) marks itself with this, so floating bars can keep clear of it. */
export const VIEWER_OCCLUDER_SELECTOR = "[data-viewer-occluder]";
/** Every open tab keeps its viewer: a panel in a tab behind covers nothing here. */
export const inFrontTab = (node: Element) => !node.closest("[data-tab-behind]");
type Box = { left: number; top: number; right: number; bottom: number };

/**
 * How far each edge of `area` is covered by the boxes laid over it, as
 * Survey's resolveViewerOcclusionInsets: a rail (top to bottom, or taller
 * than wide) covers the side it touches; a sheet or bar (edge to edge across,
 * or wider than tall) the top or bottom it is nearest. At least 80 px always stays usable.
 */
export function occlusionInsets(area: Box, boxes: readonly Box[]): Box {
  const insets = { left: 0, top: 0, right: 0, bottom: 0 };
  const width = area.right - area.left;
  const height = area.bottom - area.top;
  if (!(width > 0) || !(height > 0)) return insets;
  for (const box of boxes) {
    const left = Math.max(area.left, box.left);
    const right = Math.min(area.right, box.right);
    const top = Math.max(area.top, box.top);
    const bottom = Math.min(area.bottom, box.bottom);
    if (!(right - left > 1) || !(bottom - top > 1)) continue;
    // A sheet runs edge to edge across, a rail top to bottom; anything else
    // goes by its shape.
    const fullWidth = left <= area.left + 1 && right >= area.right - 1;
    const fullHeight = top <= area.top + 1 && bottom >= area.bottom - 1;
    const side = fullWidth !== fullHeight ? fullHeight : bottom - top > right - left;
    if (side) {
      if (left - area.left <= area.right - right) insets.left = Math.max(insets.left, right - area.left);
      else insets.right = Math.max(insets.right, area.right - left);
    } else if (area.bottom - bottom <= top - area.top) {
      insets.bottom = Math.max(insets.bottom, area.bottom - top);
    } else {
      insets.top = Math.max(insets.top, bottom - area.top);
    }
  }
  const MIN = 80;
  if (width - insets.left - insets.right < MIN) insets.left = insets.right = 0;
  if (height - insets.top - insets.bottom < MIN) insets.top = insets.bottom = 0;
  return insets;
}

/** viewerBounds less the chrome laid over the page (the phone's rail, pinned
 * bar and sheets), so a selection's bar never hides under them. */
export function occludedViewerBounds(target?: Element | null): Box {
  const area = viewerBounds(target);
  const boxes = standingParts(VIEWER_OCCLUDER_SELECTOR)
    .filter((node) => inFrontTab(node) && node.getClientRects().length > 0)
    .map((node) => node.getBoundingClientRect());
  const insets = occlusionInsets(area, boxes);
  return {
    left: area.left + insets.left,
    top: area.top + insets.top,
    right: area.right - insets.right,
    bottom: area.bottom - insets.bottom,
  };
}

/** The pinned tools bar on screen: a bar by a picked thing keeps off it. */
export function pinnedToolsRect(): DOMRect | null {
  const dock = standingParts(".pinned-dock")
    .find((node) => inFrontTab(node) && node.getClientRects().length > 0);
  return dock?.getBoundingClientRect() ?? null;
}

/**
 * Where `place` puts a bar in `area`, or, when that lies over the pinned
 * tools, where it puts it in the part of the area beside them. No spot there:
 * over the pinned tools beats no bar.
 */
export function offPinnedTools<P extends { left: number; top: number }>(
  area: Box,
  size: { width: number; height: number },
  place: (area: Box) => P | null,
): P | null {
  const first = place(area);
  const pins = pinnedToolsRect();
  const over = (spot: P) =>
    !!pins && spot.left < pins.right && spot.left + size.width > pins.left && spot.top < pins.bottom && spot.top + size.height > pins.top;
  if (!first || !pins || !over(first)) return first;
  const nearest = [
    { room: area.right - pins.left, area: { ...area, right: pins.left } },
    { room: pins.right - area.left, area: { ...area, left: pins.right } },
    { room: area.bottom - pins.top, area: { ...area, bottom: pins.top } },
  ].sort((a, b) => a.room - b.room)[0];
  const beside = place(nearest.area);
  return beside && !over(beside) ? beside : first;
}

/** An open side panel: one that takes its room from the page, or, in a narrow
 * window, one that lies over it (the mark's value is empty then). */
const SIDE_PANELS = '[data-viewer-occluder="side"], [data-viewer-occluder=""]';

/** The page area's right edge, or that of an open side panel that lies over it. */
export function besideRightPanel(area: Box): number {
  const boxes = standingParts(SIDE_PANELS)
    .filter((node) => inFrontTab(node) && node.getClientRects().length > 0)
    .map((node) => node.getBoundingClientRect());
  return area.right - occlusionInsets(area, boxes).right;
}

/**
 * `area` less the side panels open over the page, as Survey's bar beside a
 * mark: near a panel it ran over the panel's own rows. Too little room left
 * for `width` gives the whole area: over the panel is better than no bar.
 */
export function besideSidePanels(area: Box, width: number): Box {
  const boxes = standingParts(`${SIDE_PANELS}, .properties-panel`)
    .filter((node) => inFrontTab(node) && node.getClientRects().length > 0)
    .map((node) => node.getBoundingClientRect());
  if (!boxes.length) return area;
  const { left, right } = occlusionInsets(area, boxes);
  const clear = { ...area, left: area.left + left, right: area.right - right };
  return clear.right - clear.left < width ? area : clear;
}

/** Deeper than a rail: a side panel stands there and has made the page area narrower. */
const DOCKED_PANEL_MIN = 120;

/**
 * `area`, let out just far enough over the side panel standing beside it for
 * something `width` wide. Any further and it hid the panel's own buttons.
 */
export function leastOverDockedPanel(area: Box, width: number, windowWidth: number): Box {
  const short = width - (area.right - area.left);
  if (short <= 0) return area;
  const left = area.left;
  const right = windowWidth - area.right;
  if (left >= right && left > DOCKED_PANEL_MIN && short <= left) return { ...area, left: left - short };
  if (right > left && right > DOCKED_PANEL_MIN && short <= right) return { ...area, right: area.right + short };
  return area;
}

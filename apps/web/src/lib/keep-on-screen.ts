/**
 * Keeps every floating menu inside the window (KAL-793, owner 2026-11-17:
 * "every pop-up and drop-down... fits within what can be seen"). The same
 * rules as Survey's src/utils/keepOnScreen.js.
 *
 * Each menu still places itself. This is the safety net: once a floating menu
 * or list appears it is measured, slid back inside the window (8px off each
 * edge) and, when it is taller or wider than the window, capped so it
 * scrolls. It runs again when the menu moves or grows, and on resize.
 *
 * The slide uses the CSS `translate` property, so it adds to the menu's own
 * left / top / transform. A menu that sets its own `translate` (a centred
 * card) or sits under data-keep-on-screen="off" is left alone.
 */

export const KEEP_ON_SCREEN_SELECTOR = [
  '[role="menu"]',
  '[role="listbox"]',
  '[data-keep-on-screen="on"]',
].join(", ");

const EDGE = 8;

type Rect = { left: number; top: number; width: number; height: number };

export type KeepOnScreenFit = { dx: number; dy: number; maxHeight: number | null; maxWidth: number | null };

/** How far to slide a box, and whether to cap it, so it sits in the window. */
export function keepOnScreenFit({
  rect,
  scrollHeight = rect.height,
  viewportWidth,
  viewportHeight,
  edge = EDGE,
}: {
  rect: Rect;
  scrollHeight?: number;
  viewportWidth: number;
  viewportHeight: number;
  edge?: number;
}): KeepOnScreenFit {
  const roomW = Math.max(0, viewportWidth - edge * 2);
  const roomH = Math.max(0, viewportHeight - edge * 2);
  const maxHeight = scrollHeight > roomH + 0.5 ? roomH : null;
  const maxWidth = rect.width > roomW + 0.5 ? roomW : null;
  const height = maxHeight ?? rect.height;
  const width = maxWidth ?? rect.width;
  const clamp = (start: number, size: number, room: number) =>
    Math.max(edge, Math.min(start, edge + Math.max(0, room - size))) - start;
  return {
    dx: Math.round(clamp(rect.left, width, roomW)),
    dy: Math.round(clamp(rect.top, height, roomH)),
    maxHeight,
    maxWidth,
  };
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
  align?: "centre" | "start";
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
  const wanted = align === "start" ? barRect.left : barRect.left + barRect.width / 2 - width / 2;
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
  let left = x + width <= viewport.width - edge ? x : x - width;
  left = Math.max(edge, Math.min(left, viewport.width - edge - width));
  let top = y + h <= viewport.height - edge ? y : y - h;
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
  const top = Math.max(edge, Math.min(row.top - 4, viewport.height - edge - h));
  return { left, top, maxHeight };
}

/** The area under the viewer's top bars: its clipped viewport, else the nearest scrolling box round the pages. */
export function viewerBounds(target?: Element | null): { left: number; top: number; right: number; bottom: number } {
  const whole = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  // The viewer pans with its own camera inside this clipped box.
  const viewport = target
    ? target.closest('[data-testid="viewer-viewport"]')
    : document.querySelector('[data-testid="viewer-viewport"]');
  if (viewport) {
    const box = viewport.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) {
      return {
        left: Math.max(0, box.left),
        top: Math.max(0, box.top),
        right: Math.min(window.innerWidth, box.right),
        bottom: Math.min(window.innerHeight, box.bottom),
      };
    }
  }
  let node = (target ?? document.querySelector("[data-page-index]"))?.parentElement ?? null;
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
  const boxes = Array.from(document.querySelectorAll(VIEWER_OCCLUDER_SELECTOR))
    .filter((node) => node.getClientRects().length > 0)
    .map((node) => node.getBoundingClientRect());
  const insets = occlusionInsets(area, boxes);
  return {
    left: area.left + insets.left,
    top: area.top + insets.top,
    right: area.right - insets.right,
    bottom: area.bottom - insets.bottom,
  };
}

type Applied = { dx: number; dy: number; translate: string; maxHeight: number | null; maxWidth: number | null };
const applied = new WeakMap<HTMLElement, Applied>();

function isFloating(el: HTMLElement): boolean {
  const style = getComputedStyle(el);
  if (style.position !== "fixed" && style.position !== "absolute") return false;
  return style.display !== "none" && style.visibility !== "hidden";
}

function ownsTranslate(el: HTMLElement, mine: string): boolean {
  const inline = el.style.translate;
  if (inline && inline !== mine) return true;
  const computed = getComputedStyle(el).translate;
  return !inline && Boolean(computed) && computed !== "none" && (el.getAnimations?.().length ?? 0) === 0;
}

export function fitElement(el: HTMLElement, edge = EDGE): void {
  if (!el.isConnected || el.closest('[data-keep-on-screen="off"]') || !isFloating(el)) return;
  const prev = applied.get(el) ?? { dx: 0, dy: 0, translate: "", maxHeight: null, maxWidth: null };
  if (ownsTranslate(el, prev.translate)) return;
  const shown = el.getBoundingClientRect();
  if (shown.width === 0 || shown.height === 0) return;
  const rect = { left: shown.left - prev.dx, top: shown.top - prev.dy, width: shown.width, height: shown.height };
  // Parked far off screen to be measured before it is placed: not yet.
  if (rect.left < -1000 || rect.top < -1000) return;
  const scrollHeight = prev.maxHeight != null ? Math.max(el.scrollHeight, shown.height) + 2 : shown.height;
  const vv = window.visualViewport;
  const next = keepOnScreenFit({
    rect,
    scrollHeight,
    viewportWidth: Math.min(window.innerWidth, vv ? vv.width : Infinity),
    viewportHeight: Math.min(window.innerHeight, vv ? vv.height : Infinity),
    edge,
  });
  const translate = next.dx || next.dy ? `${next.dx}px ${next.dy}px` : "";
  if (translate !== prev.translate) el.style.translate = translate;
  if (next.maxHeight !== prev.maxHeight) {
    el.style.maxHeight = next.maxHeight == null ? "" : `${next.maxHeight}px`;
    if (next.maxHeight != null) el.style.overflowY = "auto";
    else if (prev.maxHeight != null) el.style.overflowY = "";
  }
  if (next.maxWidth !== prev.maxWidth) el.style.maxWidth = next.maxWidth == null ? "" : `${next.maxWidth}px`;
  applied.set(el, { dx: next.dx, dy: next.dy, translate, maxHeight: next.maxHeight, maxWidth: next.maxWidth });
}

/** Watch the page for floating menus; returns a function that stops. */
export function installKeepOnScreen(root: HTMLElement = document.body, edge = EDGE): () => void {
  if (typeof MutationObserver === "undefined") return () => {};
  const tracked = new Set<HTMLElement>();
  const pending = new Set<HTMLElement>();
  let frame = 0;
  const flush = () => {
    frame = 0;
    const list = [...pending];
    pending.clear();
    for (const el of list) {
      if (!el.isConnected) {
        tracked.delete(el);
        sizes?.unobserve(el);
        continue;
      }
      fitElement(el, edge);
    }
  };
  const schedule = (el: HTMLElement) => {
    pending.add(el);
    if (!frame) frame = window.requestAnimationFrame(flush);
  };
  const sizes =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver((entries) => entries.forEach((entry) => schedule(entry.target as HTMLElement)));
  const track = (el: HTMLElement) => {
    if (!tracked.has(el)) {
      tracked.add(el);
      sizes?.observe(el);
      // Once more after an opening animation (a slide skews the first read).
      window.setTimeout(() => schedule(el), 220);
    }
    schedule(el);
  };
  const scan = (node: Node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.matches(KEEP_ON_SCREEN_SELECTOR)) track(node);
    node.querySelectorAll<HTMLElement>(KEEP_ON_SCREEN_SELECTOR).forEach(track);
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "childList") record.addedNodes.forEach(scan);
      else if (record.target instanceof HTMLElement) {
        if (tracked.has(record.target)) schedule(record.target);
        else if (record.target.matches(KEEP_ON_SCREEN_SELECTOR)) track(record.target);
      }
    }
  });
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style", "class", "data-side", "hidden"],
  });
  scan(root);
  const onResize = () => tracked.forEach(schedule);
  window.addEventListener("resize", onResize);
  window.visualViewport?.addEventListener("resize", onResize);
  return () => {
    observer.disconnect();
    sizes?.disconnect();
    window.removeEventListener("resize", onResize);
    window.visualViewport?.removeEventListener("resize", onResize);
    if (frame) window.cancelAnimationFrame(frame);
  };
}

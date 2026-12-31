import { viewerBounds } from "@/lib/keep-on-screen";
import { HANDLE_HIT_PAD_PEN_PX, SUITE_HIT_PAD_MOUSE_PX, SUITE_HIT_PAD_TOUCH_PX } from "./selection-handle-look";

export type ScreenBox = { left: number; top: number; right: number; bottom: number };
type Point = { left: number; top: number };
type Size = { width: number; height: number };

const frameByToolbar = new WeakMap<Element, Element>();
export function bindSelectionToolbar(toolbar: Element, frame: Element) {
  frameByToolbar.set(toolbar, frame);
}
export function toolbarSelection(anchor: Element) {
  const bar = anchor.closest("[data-selection-quick-bar]");
  return bar ? frameByToolbar.get(bar) : undefined;
}

function clipped(box: ScreenBox, bounds: ScreenBox): ScreenBox | null {
  const left = Math.max(box.left, bounds.left), right = Math.min(box.right, bounds.right);
  const top = Math.max(box.top, bounds.top), bottom = Math.min(box.bottom, bounds.bottom);
  return left <= right && top <= bottom ? { left, right, top, bottom } : null;
}

/** Keep the visible ink, its frame and all its drag targets clear, in screen pixels. */
export function selectionParts(frame: Element): Element[] {
  const imported = frame.closest("[data-pdf-imported-annotation-selection-box]");
  const page = frame.closest("[data-page-key]");
  const elements: Element[] = [frame];
  if (imported) elements.push(imported, ...imported.querySelectorAll("button"));
  else if (page) {
    elements.push(...page.querySelectorAll(
      "[data-picked-ink], [data-selection-handle], [data-poly-vertex], [data-add-vertex]",
    ));
  }
  return elements;
}

/** How wide a resize grabber can be pressed, by the input in use (markup-chrome.css). */
function grabberReach(): number {
  const input = document.documentElement.dataset.inputKind;
  return input === "touch" ? SUITE_HIT_PAD_TOUCH_PX : input === "pen" ? HANDLE_HIT_PAD_PEN_PX : SUITE_HIT_PAD_MOUSE_PX;
}

export function protectedSelection(frame: Element, bounds: ScreenBox, elements = selectionParts(frame)): ScreenBox | null {
  const reach = grabberReach();
  const visible = elements.map(el => {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    if (el.matches('[data-selection-handle]:not([data-selection-handle="rotate"])')) {
      // Its pad can be pressed too, so the bar keeps clear of it (Survey).
      const x = Math.max(0, (reach - r.width) / 2), y = Math.max(0, (reach - r.height) / 2);
      return clipped({ left: r.left - x, top: r.top - y, right: r.right + x, bottom: r.bottom + y }, bounds);
    }
    // An SVG path's client rect excludes its stroke. Include the painted edge at the current zoom.
    const inkWidth = Number(el.getAttribute("data-annotation-stroke-width"));
    const matrix = inkWidth && typeof (el as SVGGraphicsElement).getScreenCTM === "function"
      ? (el as SVGGraphicsElement).getScreenCTM() : null;
    const dx = matrix ? inkWidth * Math.hypot(matrix.a, matrix.c) / 2 : 0;
    const dy = matrix ? inkWidth * Math.hypot(matrix.b, matrix.d) / 2 : 0;
    return clipped({ left: r.left - dx, top: r.top - dy, right: r.right + dx, bottom: r.bottom + dy }, bounds);
  }).filter(r => r !== null);
  if (!visible.length) return null;
  return {
    left: Math.min(...visible.map(r => r.left)), right: Math.max(...visible.map(r => r.right)),
    top: Math.min(...visible.map(r => r.top)), bottom: Math.max(...visible.map(r => r.bottom)),
  };
}

export const isResizeGrabber = (part: Element) =>
  part.matches('[data-selection-handle]:not([data-selection-handle="rotate"]), [data-poly-vertex], [data-add-vertex]');

/**
 * Control held (to move, or to zoom with the wheel) takes the resize grabbers
 * away. The bar keeps the room they had, or it hops down onto the frame and
 * back up as the key is let go.
 */
export function keepGrabberRoom(
  rect: ScreenBox | null,
  /** The pick without its resize grabbers, or null while it shows none. */
  bare: ScreenBox | null,
  room: ScreenBox,
  keyHeld: boolean,
): ScreenBox | null {
  if (!rect) return rect;
  if (!bare && keyHeld) {
    return { left: rect.left - room.left, top: rect.top - room.top, right: rect.right + room.right, bottom: rect.bottom + room.bottom };
  }
  const own = bare ?? rect;
  room.left = own.left - rect.left;
  room.top = own.top - rect.top;
  room.right = rect.right - own.right;
  room.bottom = rect.bottom - own.bottom;
  return rect;
}

/** The closest clear position lies on a viewport or obstacle edge, or at the requested point. */
export function clearPosition(bounds: ScreenBox, size: Size, desired: Point, obstacles: ScreenBox[], scrollable = false) {
  const edge = 8, gap = 4;
  const minX = Math.ceil(bounds.left + edge), maxX = Math.floor(bounds.right - edge - size.width);
  const topEdge = Math.ceil(bounds.top + edge), bottomEdge = Math.floor(bounds.bottom - edge);
  if (maxX < minX || bottomEdge <= topEdge) return null;
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));
  const xs = new Set([clamp(desired.left, minX, maxX), minX, maxX]);
  for (const box of obstacles) {
    xs.add(clamp(Math.floor(box.left - gap - size.width), minX, maxX));
    xs.add(clamp(Math.ceil(box.right + gap), minX, maxX));
  }
  let best: (Point & { height: number }) | null = null;
  let distance = Infinity;
  for (const left of xs) {
    const blocked = obstacles.filter(b => left < b.right + gap && left + size.width > b.left - gap)
      .sort((a, b) => a.top - b.top);
    let start = topEdge;
    const consider = (end: number) => {
      const height = Math.min(size.height, end - start);
      if (height <= 0 || (height < size.height && (!scrollable || height < Math.min(size.height, 36)))) return;
      const top = clamp(desired.top, start, end - height);
      const score = (desired.left - left) ** 2 + (desired.top - top) ** 2;
      if (!best || height > best.height || (height === best.height && score < distance)) {
        best = { left, top, height };
        distance = score;
      }
    };
    for (const box of blocked) {
      consider(Math.min(bottomEdge, Math.floor(box.top - gap)));
      start = Math.max(start, Math.ceil(box.bottom + gap));
    }
    consider(bottomEdge);
  }
  return best as (Point & { height: number }) | null;
}

/** A strip a few rows tall is no menu: one you can use wins over a mark you can
 *  see (Survey's rule, src/utils/markMenuPlacement.js). */
const MIN_CLEAR_MENU = 200;
const usable = <T extends { height: number }>(place: T | null, size: Size) =>
  place && place.height >= Math.min(size.height, MIN_CLEAR_MENU) ? place : null;

export function placeSelectionMenu(frame: Element, size: Size, desired: Point, options: {
  extra?: ScreenBox[]; scrollable?: boolean; bounds?: ScreenBox; protectedBox?: ScreenBox | null;
  /** Scroll inside the plan before spilling over the bars round it (the
   *  phone: Survey's menu stays between its header and its dock). */
  stayInBounds?: boolean;
} = {}) {
  const bounds = options.bounds ?? viewerBounds(frame);
  const mark = options.protectedBox === undefined ? protectedSelection(frame, bounds) : options.protectedBox;
  const avoid = [...(mark ? [mark] : []), ...(options.extra ?? [])];
  // It may spill over the rails and the foot, never over the bars at the top.
  const windowBox = { left: 0, top: bounds.top, right: window.innerWidth, bottom: window.innerHeight };
  return clearPosition(bounds, size, desired, avoid)
    ?? (options.scrollable && options.stayInBounds ? usable(clearPosition(bounds, size, desired, avoid, true), size) : null)
    ?? clearPosition(windowBox, size, desired, avoid)
    // No room beside the mark: whole and over it reads better than a sliver.
    ?? clearPosition(windowBox, size, desired, options.extra ?? [])
    ?? (options.scrollable ? clearPosition(windowBox, size, desired, options.extra ?? [], true) : null);
}

/**
 * Where a card hung from the strip at the top stands while a mark is picked:
 * the nearest place on the plan that covers neither the mark nor the button
 * that opened it, so the mark shows its new paint while you choose (Survey).
 * Null with no mark picked, or no such place.
 */
export function placeClearOfPicked(anchor: Element, size: Size, desired: Point): Point | null {
  for (const bar of document.querySelectorAll("[data-selection-quick-bar]")) {
    const frame = frameByToolbar.get(bar);
    if (!frame?.isConnected) continue;
    const bounds = viewerBounds(frame);
    const mark = protectedSelection(frame, bounds);
    if (mark) return clearPosition(bounds, size, desired, [anchor.getBoundingClientRect(), mark]);
  }
  return null;
}

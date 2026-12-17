import { boundPlan } from "./planGeometry";

type View = { x: number; y: number; scale: number };
type Size = { width: number; height: number };

/**
 * Survey's phone pages scroll Down without a break (PdfjsViewerContainer:
 * the phone keeps continuous scroll, a 12px gap between pages, and its View
 * card has no Pages or Scroll choice on the phone). Walkthru's native plan
 * shows one page at a time, so the same finger move changes page here: drag
 * (or flick) a page past its top or bottom edge and the neighbouring page
 * glides in (PageGlide, Survey's 250ms page move). Past the first and the
 * last page the drag only stretches, and springs back.
 */

/** Which edges of the page show when a drag starts (both when the page fits). */
export function pageEdges(view: View, page: Size, box: Size) {
  "worklet";
  const free = box.height - page.height * view.scale;
  const top = free >= 0 ? free / 2 : 0;
  const bottom = free >= 0 ? free / 2 : free;
  return { top: view.y >= top - 0.5, bottom: view.y <= bottom + 0.5 };
}

/** A drag this far past an edge (on screen, after the stretch) turns the page. */
export function swipeCommitDistance(boxHeight: number) {
  "worklet";
  return Math.min(96, Math.max(56, boxHeight * 0.12));
}
/** A flick from an edge that already showed turns the page sooner. */
export const SWIPE_FLICK_SPEED = 500;
export const SWIPE_FLICK_DISTANCE = 12;

/**
 * Where a one-finger drag that has just ended goes: 1 = the next page,
 * -1 = the previous page, 0 = stay (settle as usual). `view` is the view as
 * shown when the finger lifts, `velocityY` in points per second (down is
 * positive), `edgesAtStart` the page's edges that showed when the drag began.
 */
export function pageSwipeDirection({
  view, page, box, velocityY, axis, edgesAtStart, hasPrevious, hasNext,
}: {
  view: View; page: Size; box: Size; velocityY: number;
  axis: "vertical" | "horizontal" | "free";
  edgesAtStart: { top: boolean; bottom: boolean };
  hasPrevious: boolean; hasNext: boolean;
}): 1 | -1 | 0 {
  "worklet";
  if (axis === "horizontal" || !(page.height > 0) || !(box.height > 0)) return 0;
  if (!Number.isFinite(view.y) || !Number.isFinite(view.scale)) return 0;
  const over = view.y - boundPlan(view, page, box).y;
  if (Math.abs(over) < 0.5) return 0;
  // Pulled down past the top edge: the page before. Up past the bottom: the next.
  const direction: 1 | -1 = over > 0 ? -1 : 1;
  if (direction === -1 ? !hasPrevious : !hasNext) return 0;
  const distance = Math.abs(over);
  if (distance >= swipeCommitDistance(box.height)) return direction;
  const speed = Number.isFinite(velocityY) ? -velocityY * direction : 0;
  const fromEdge = direction === -1 ? edgesAtStart.top : edgesAtStart.bottom;
  if (fromEdge && distance >= SWIPE_FLICK_DISTANCE && speed >= SWIPE_FLICK_SPEED) return direction;
  return 0;
}

import { MAX_PLAN_ZOOM, type PlanNav } from "./planGeometry";
import { elasticPlan, inverseRubberScale, rubberScale } from "./planPan";

/**
 * Survey's phone pinch (PdfjsViewerContainer.jsx startPinch / onTouchMove /
 * resolveGesturePreview), as pure worklet math for the plan's column.
 *
 * - It starts the moment a second finger lands: no slop, no recognizer
 *   threshold, so nothing the fingers do is lost and nothing jumps.
 * - It is absolute from where it started: the content point under the two
 *   fingers' midpoint stays under the midpoint, and the zoom is the start
 *   zoom times the fingers' spread over their spread at the start
 *   (rawScale = rawBaseScale * distance / startDistance). Moving the midpoint
 *   pans, in the same frame as the zoom.
 * - Past the zoom limits the zoom gives with resistance (rubberScale), past
 *   the edges the view stretches (the iOS rubber band, elasticPlan), and a
 *   page that fits sideways zooms about the centre line.
 * - A finger that lands or lifts while others stay down starts it again from
 *   what is shown (`beginPinch` on the view now), so nothing jumps.
 *
 * The view is { scale, x, y }: a content point p shows at x + scale * p.
 */

type View = { scale: number; x: number; y: number };
type Size = { width: number; height: number };
type Point = { x: number; y: number };
export type Touch = { id: number; x: number; y: number };

export type PinchAnchor = {
  /** The two fingers this pinch follows. */
  ids: [number, number];
  /** Their spread when it started (at least 1). */
  distance: number;
  /** The zoom it started from, with any rubber band taken off. */
  scale: number;
  /** The content point under the fingers' midpoint at the start. */
  x: number;
  y: number;
};

/** Survey's getTouchCenter and getTouchDistance for two touches. */
export function touchPair(a: Point, b: Point) {
  "worklet";
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) };
}

/**
 * A pinch starting from `view` with fingers `a` and `b` (Survey's
 * startPinch). The point under the midpoint is read off the view with its
 * edge stretch and zoom resistance undone, so the first frame shows exactly
 * the view it started on.
 */
export function beginPinch(view: View, a: Touch, b: Touch, nav: PlanNav, box: Size, min: number,
  max = MAX_PLAN_ZOOM): PinchAnchor {
  "worklet";
  const pair = touchPair(a, b);
  const raw = elasticPlan(view, nav, box, true);
  const scale = view.scale > 0 ? view.scale : 1;
  return {
    ids: [a.id, b.id],
    distance: pair.distance,
    scale: inverseRubberScale(scale, min, max),
    x: (pair.x - raw.x) / scale,
    y: (pair.y - raw.y) / scale,
  };
}

/** The view for the fingers now (Survey's onTouchMove + resolveGesturePreview). */
export function pinchView(anchor: PinchAnchor, a: Point, b: Point, nav: PlanNav, box: Size, min: number,
  max = MAX_PLAN_ZOOM): View {
  "worklet";
  const pair = touchPair(a, b);
  const scale = rubberScale(anchor.scale * pair.distance / anchor.distance, min, max);
  return elasticPlan({ scale, x: pair.x - anchor.x * scale, y: pair.y - anchor.y * scale }, nav, box);
}

/**
 * The two fingers a pinch follows among those down, in the order they
 * landed: the pinch's own two while both are down (a third finger is not
 * part of it), else the first two down. Null with fewer than two.
 */
export function pinchFingers(down: readonly Touch[], ids: readonly number[] | null): [Touch, Touch] | null {
  "worklet";
  if (down.length < 2) return null;
  if (ids) {
    let a: Touch | null = null, b: Touch | null = null;
    for (const touch of down) {
      if (touch.id === ids[0]) a = touch;
      else if (touch.id === ids[1]) b = touch;
    }
    if (a && b) return [a, b];
  }
  return [down[0]!, down[1]!];
}

/**
 * The touch list as Gesture Handler reports it (`all`, every touch it
 * tracks): a touch it no longer tracks leaves the list (its lift was lost),
 * one it tracks that the list lacks joins it, and the order they landed in
 * is kept. Without a report the list stays as it is.
 */
export function keepTouches(down: readonly Touch[], all: readonly Touch[] | undefined): readonly Touch[] {
  "worklet";
  if (!all) return down;
  const next: Touch[] = [];
  for (const touch of down) {
    let tracked = false;
    for (const other of all) if (other.id === touch.id) tracked = true;
    if (tracked) next.push(touch);
  }
  for (const other of all) {
    let known = false;
    for (const touch of next) if (touch.id === other.id) known = true;
    if (!known) next.push({ id: other.id, x: other.x, y: other.y });
  }
  return next;
}

/**
 * The touch list after an event: `changed` touches put down or moved
 * replace their entry (new ones go last), lifted ones leave it.
 */
export function updateTouches(down: readonly Touch[], changed: readonly Touch[], lifted: boolean): Touch[] {
  "worklet";
  const next: Touch[] = [];
  for (const touch of down) {
    let replaced: Touch | null = null;
    for (const change of changed) if (change.id === touch.id) replaced = change;
    if (!replaced) next.push(touch);
    else if (!lifted) next.push({ id: replaced.id, x: replaced.x, y: replaced.y });
  }
  if (!lifted) {
    for (const change of changed) {
      let known = false;
      for (const touch of down) if (touch.id === change.id) known = true;
      if (!known) next.push({ id: change.id, x: change.x, y: change.y });
    }
  }
  return next;
}

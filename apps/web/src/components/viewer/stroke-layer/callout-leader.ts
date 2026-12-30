import { bendAfterChange, calloutBend } from "@/vendor/survey-viewer/src/utils/calloutBend";
import { calculateCalloutConnection } from "@/vendor/survey-viewer/src/utils/calloutGeometry";
import type { CanonicalAnnotationStroke } from "./geometry-eraser";

/**
 * A callout's leader, after Survey's callouts: a line from an arrow tip on
 * the page to the side of the text box, with a short level landing at the
 * box. It is stored as the stroke's second centerline segment,
 * [tip, knee, anchor], beside the box ring (segment one). The box can move
 * or resize while the tip stays where it points, and the tip can be dragged
 * on its own.
 */
/** Page drawing px in one PDF point. */
export const PX_PER_PT = 4 / 3;

type Pct = { xPct: number; yPct: number };
type Px = { x: number; y: number };

const LANDING_PX = 14;

function round6(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function clampUnit(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function calloutBoxRing(stroke: Pick<CanonicalAnnotationStroke, "geometry">): Pct[] | null {
  if (stroke.geometry?.type !== "centerline") return null;
  const ring = stroke.geometry.segments[0];
  return ring && ring.length === 5 ? ring : null;
}

/** The point the callout's arrow touches, or null for a plain text box. */
export function calloutTip(stroke: Pick<CanonicalAnnotationStroke, "geometry" | "text">): Pct | null {
  if (stroke.text?.kind !== "callout" || stroke.geometry?.type !== "centerline") return null;
  const leader = stroke.geometry.segments[1];
  return leader && leader.length === 3 ? leader[0]! : null;
}

export function calloutKnee(stroke: Pick<CanonicalAnnotationStroke, "geometry" | "text">): Pct | undefined {
  if (!calloutTip(stroke) || stroke.geometry?.type !== "centerline") return undefined;
  return stroke.geometry.segments[1]?.[1];
}

/** Leader points, in page pixels, from the tip to the nearer side of the box. */
export function calloutLeaderPx(
  box: { left: number; top: number; right: number; bottom: number },
  tip: Px,
): [Px, Px, Px] {
  const midY = Math.min(box.bottom, Math.max(box.top, (box.top + box.bottom) / 2));
  const toLeft = tip.x < (box.left + box.right) / 2;
  const anchor = { x: toLeft ? box.left : box.right, y: midY };
  const room = toLeft ? anchor.x - tip.x : tip.x - anchor.x;
  const landing = Math.max(0, Math.min(LANDING_PX, room / 2));
  const knee = { x: anchor.x + (toLeft ? -landing : landing), y: anchor.y };
  return [tip, knee, anchor];
}

function boxOfRing(ring: Pct[], pageWidth: number, pageHeight: number) {
  const xs = ring.map((point) => point.xPct * pageWidth);
  const ys = ring.map((point) => point.yPct * pageHeight);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** The stroke with its leader pointing at `tip` (page fractions). */
export function withCalloutLeader<T extends CanonicalAnnotationStroke>(
  stroke: T,
  tip: Pct,
  pageWidth: number,
  pageHeight: number,
  knee = calloutKnee(stroke),
): T {
  const ring = calloutBoxRing(stroke);
  if (!ring || pageWidth <= 0 || pageHeight <= 0) return stroke;
  const box = boxOfRing(ring, pageWidth, pageHeight);
  const toPx = (p: Pct) => ({ x: clampUnit(p.xPct) * pageWidth, y: clampUnit(p.yPct) * pageHeight });
  const tipPx = toPx(tip);
  let points = calloutLeaderPx(box, tipPx);
  if (knee) {
    const connection = calculateCalloutConnection(box.left, box.top, box.right - box.left,
      box.bottom - box.top, toPx(knee), tipPx);
    points = [tipPx, connection.effectiveKnee, connection.line1Start];
  }
  const leader = points.map((point) => ({
    xPct: round6(clampUnit(point.x / pageWidth)),
    yPct: round6(clampUnit(point.y / pageHeight)),
  }));
  return {
    ...stroke,
    points: ring,
    geometry: { type: "centerline", segments: [ring, leader] },
  };
}

/** A new callout's leader: a short leg straight out of its box, then one line
 * to the tip (Survey's calloutBend.js). */
export function withNewCalloutLeader<T extends CanonicalAnnotationStroke>(
  stroke: T, tip: Pct, pageWidth: number, pageHeight: number,
): T {
  const ring = calloutBoxRing(stroke);
  if (!ring || pageWidth <= 0 || pageHeight <= 0) return stroke;
  const bend = calloutBend(bendBox(ring, pageWidth, pageHeight),
    { x: tip.xPct * pageWidth, y: tip.yPct * pageHeight }, PX_PER_PT);
  return withCalloutLeader(stroke, tip, pageWidth, pageHeight,
    bend ? { xPct: bend.x / pageWidth, yPct: bend.y / pageHeight } : tip);
}

function bendBox(ring: Pct[], pageWidth: number, pageHeight: number) {
  const { left, top, right, bottom } = boxOfRing(ring, pageWidth, pageHeight);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The bend once the box or the tip has changed: the app's own goes along with
 * them, one a person placed stays. */
export function calloutKneeAfter(
  before: Pick<CanonicalAnnotationStroke, "geometry" | "text">,
  ring: Pct[], tip: Pct, pageWidth: number, pageHeight: number,
): Pct | undefined {
  const knee = calloutKnee(before);
  const oldTip = calloutTip(before);
  const oldRing = calloutBoxRing(before);
  if (!knee || !oldTip || !oldRing || !(pageWidth > 0) || !(pageHeight > 0)) return knee;
  const toPx = (p: Pct) => ({ x: p.xPct * pageWidth, y: p.yPct * pageHeight });
  const was = toPx(knee);
  const bend = bendAfterChange(
    { box: bendBox(oldRing, pageWidth, pageHeight), tip: toPx(oldTip), knee: was },
    { box: bendBox(ring, pageWidth, pageHeight), tip: toPx(tip) },
    PX_PER_PT,
  );
  return bend === was ? knee : { xPct: bend.x / pageWidth, yPct: bend.y / pageHeight };
}

/** Where a new callout's box goes when dragged out to `end`: its corner at the
 * pointer, never over the tip and never off the page. */
export function draggedCalloutOrigin(
  tip: Px, end: Px, box: { w: number; h: number }, page: { w: number; h: number },
): Px {
  const clear = 10 / 0.75;
  const left = tip.x - box.w - clear;
  const right = tip.x + clear;
  const top = tip.y - box.h - clear;
  const bottom = tip.y + clear;
  let { x, y } = end;
  if (x > left && x < right && y > top && y < bottom) {
    const least = Math.min(x - left, right - x, y - top, bottom - y);
    if (least === x - left) x = left;
    else if (least === right - x) x = right;
    else if (least === y - top) y = top;
    else y = bottom;
  }
  return {
    x: Math.max(0, Math.min(page.w - box.w, x)),
    y: Math.max(0, Math.min(page.h - box.h, y)),
  };
}

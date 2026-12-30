import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import {
  HEAD_LENGTH_SHARE,
  LINE_ENDING_SET_DRAWBOARD,
  buildArrowheadRenderSpec,
  lineEndingBodyInset,
  pathLength,
} from "@/vendor/survey-viewer/src/utils/lineRenderHelpers.js";

export type HeadPoint = { x: number; y: number };
export type ArrowheadPart =
  | { type: "poly"; points: HeadPoint[]; closed: boolean; filled: boolean }
  | { type: "circle"; cx: number; cy: number; r: number };

/**
 * One end of a line, from Survey's own heads: every size is a number of line
 * widths, with the head's tip on the line's end. `from` is the next point in
 * along the line. Empty for "none" or a zero-length end. `length` is the whole
 * line's: a head keeps to Survey's share of it, so a short arrow has a small one.
 */
export function arrowheadParts(
  style: ArrowheadStyle | undefined,
  tip: HeadPoint,
  from: HeadPoint,
  strokeWidth: number,
  length?: number | null,
): ArrowheadPart[] {
  if (!style || style === "none") return [];
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  if (!(Math.hypot(dx, dy) > 0)) return [];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const spec = buildArrowheadRenderSpec(style, tip.x, tip.y, angle, "#000", strokeWidth, {
    geometry: LINE_ENDING_SET_DRAWBOARD,
    length,
  });
  return (spec.shapes ?? []).map((shape) =>
    shape.type === "circle"
      ? { type: "circle", cx: shape.cx, cy: shape.cy, r: shape.r }
      : { type: "poly", points: shape.points, closed: shape.closed, filled: shape.fill !== "none" },
  );
}

/**
 * A callout's head is max(8, 3 x line width) points across, as Survey's, held
 * to its share of the leg it sits on (`legLength`).
 */
export function calloutHeadSize(strokeWidth: number, unitsPerPt = 1, legLength = Infinity) {
  return Math.min(Math.max(8 * unitsPerPt, strokeWidth * 3), HEAD_LENGTH_SHARE * legLength);
}

/** The outline of that head: at least 2 points, thinner on a head that shrank. */
export function calloutHeadStroke(leader: readonly HeadPoint[], strokeWidth: number, unitsPerPt = 1) {
  const size = calloutHeadSize(strokeWidth, unitsPerPt, pathLength(leader.slice(0, 2)));
  return Math.max(strokeWidth, Math.min(2 * unitsPerPt, size / 4));
}

/** The head at a callout's tip. `unitsPerPt` is the drawing units in one point. */
export function calloutHeadParts(
  style: ArrowheadStyle | undefined,
  tip: HeadPoint,
  from: HeadPoint,
  strokeWidth: number,
  unitsPerPt = 1,
): ArrowheadPart[] {
  if (!style || style === "none") return [];
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!(length > 0)) return [];
  const cos = dx / length;
  const sin = dy / length;
  const size = calloutHeadSize(strokeWidth, unitsPerPt, length);
  const half = size / 2;
  // Local frame: +x runs out of the line through the tip.
  const at = (lx: number, ly: number): HeadPoint => ({
    x: tip.x + lx * cos - ly * sin,
    y: tip.y + lx * sin + ly * cos,
  });
  const triangle = [at(-size / 3, -half), at((size * 2) / 3, 0), at(-size / 3, half)];
  switch (style) {
    case "solidTriangle":
      return [{ type: "poly", points: triangle, closed: true, filled: true }];
    case "openTriangle":
      return [{ type: "poly", points: triangle, closed: true, filled: false }];
    case "openCircle":
      return [{ type: "circle", cx: tip.x, cy: tip.y, r: half }];
    case "vShape": {
      const spread = Math.PI / 6;
      const arm = (angle: number) => at(-size * Math.cos(angle), -size * Math.sin(angle));
      return [{ type: "poly", points: [arm(-spread), tip, arm(spread)], closed: false, filled: false }];
    }
    case "rOpenArrow": {
      // Survey drawboardHeadShapes: arms point back into the line (vertex at -5.6*cos30*u).
      const u = size / 8;
      const c30 = Math.cos(Math.PI / 6);
      const s30 = Math.sin(Math.PI / 6);
      return [{
        type: "poly",
        points: [at(0, -5.6 * s30 * u), at(-5.6 * c30 * u, 0), at(0, 5.6 * s30 * u)],
        closed: false,
        filled: false,
      }];
    }
    case "rClosedArrow": {
      const u = size / 8;
      return [{
        type: "poly",
        points: [at(0, -2.8 * u), at(-4.85 * u, 0), at(0, 2.8 * u)],
        closed: true,
        filled: true,
      }];
    }
    case "horizontalLine":
      return [{ type: "poly", points: [at(0, half), at(0, -half)], closed: false, filled: false }];
    case "diamond":
      return [{ type: "poly", points: [at(half, 0), at(0, half), at(-half, 0), at(0, -half)], closed: true, filled: false }];
    case "square":
      return [{ type: "poly", points: [at(-half, -half), at(half, -half), at(half, half), at(-half, half)], closed: true, filled: false }];
    case "slash": {
      // PDF /LE Slash: 30° clockwise from the perpendicular.
      const angle = Math.PI / 2 + Math.PI / 6;
      const ux = Math.cos(angle) * half;
      const uy = Math.sin(angle) * half;
      return [{ type: "poly", points: [at(ux, uy), at(-ux, -uy)], closed: false, filled: false }];
    }
    default:
      return [];
  }
}

/** A circle as a closed polyline, for writers that only draw lines. */
export function circlePolyline(part: Extract<ArrowheadPart, { type: "circle" }>, steps = 16): HeadPoint[] {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    return { x: part.cx + part.r * Math.cos(angle), y: part.cy + part.r * Math.sin(angle) };
  });
}

/**
 * Both ends of an open path: the start head points back past point 0. The
 * heads keep to their share of the whole path; a picker's sample passes a null
 * length to show them at full size.
 */
export function pathArrowheads(
  points: HeadPoint[],
  start: ArrowheadStyle | undefined,
  end: ArrowheadStyle | undefined,
  strokeWidth: number,
  length: number | null = pathLength(points),
): ArrowheadPart[] {
  if (points.length < 2) return [];
  return [
    ...arrowheadParts(start, points[0]!, points[1]!, strokeWidth, length),
    ...arrowheadParts(end, points.at(-1)!, points.at(-2)!, strokeWidth, length),
  ];
}

/**
 * The line between its two heads: it stops at the back of a filled or hollow
 * head, so no line shows inside a circle or past a sharp tip.
 */
export function shaftBetweenHeads(
  points: HeadPoint[],
  start: ArrowheadStyle | undefined,
  end: ArrowheadStyle | undefined,
  strokeWidth: number,
  length: number | null = pathLength(points),
): HeadPoint[] {
  const inset = (style: ArrowheadStyle | undefined) =>
    style && style !== "none" ? lineEndingBodyInset(style, strokeWidth, LINE_ENDING_SET_DRAWBOARD, length) : 0;
  return trimPath(points, inset(start), inset(end));
}

/** A callout's leader, tip first, stopped at the back of a triangle head. */
export function calloutLeaderBody(
  points: HeadPoint[],
  style: ArrowheadStyle | undefined,
  strokeWidth: number,
  unitsPerPt = 1,
): HeadPoint[] {
  const tucked = style === "solidTriangle" || style === "openTriangle";
  if (!tucked) return points;
  return trimPath(points, calloutHeadSize(strokeWidth, unitsPerPt, pathLength(points.slice(0, 2))) / 3, 0);
}

/** Takes a length off each end of an open path, never past its other end. */
function trimPath(points: HeadPoint[], startInset: number, endInset: number): HeadPoint[] {
  const cut = (path: HeadPoint[], inset: number) => {
    let left = inset;
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]!;
      const b = path[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length > left) {
        const t = left / length;
        return [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ...path.slice(i)];
      }
      left -= length;
    }
    return path.slice(-1);
  };
  let path = points;
  if (startInset > 0) path = cut(path, startInset);
  if (endInset > 0) path = cut([...path].reverse(), endInset).reverse();
  return path;
}

import type { ArrowheadStyle } from "@/lib/annotation-mutation";

/**
 * Line endings, sized and shaped like Survey's classic set: the head is
 * max(8, 3 × line width) across, in the same units as the points.
 */
export type HeadPoint = { x: number; y: number };
export type ArrowheadPart =
  | { type: "poly"; points: HeadPoint[]; closed: boolean; filled: boolean }
  | { type: "circle"; cx: number; cy: number; r: number };

export function arrowheadSize(strokeWidth: number) {
  return Math.max(8, strokeWidth * 3);
}

/**
 * Parts for the head at `tip`, pointing away from `from` (the next point in
 * along the line). Empty for "none" or a zero-length end.
 */
export function arrowheadParts(
  style: ArrowheadStyle | undefined,
  tip: HeadPoint,
  from: HeadPoint,
  strokeWidth: number,
): ArrowheadPart[] {
  if (!style || style === "none") return [];
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const length = Math.hypot(dx, dy);
  if (!(length > 0)) return [];
  const cos = dx / length;
  const sin = dy / length;
  const size = arrowheadSize(strokeWidth);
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

/** Both ends of an open path: the start head points back past point 0. */
export function pathArrowheads(
  points: HeadPoint[],
  start: ArrowheadStyle | undefined,
  end: ArrowheadStyle | undefined,
  strokeWidth: number,
): ArrowheadPart[] {
  if (points.length < 2) return [];
  return [
    ...arrowheadParts(start, points[0]!, points[1]!, strokeWidth),
    ...arrowheadParts(end, points.at(-1)!, points.at(-2)!, strokeWidth),
  ];
}

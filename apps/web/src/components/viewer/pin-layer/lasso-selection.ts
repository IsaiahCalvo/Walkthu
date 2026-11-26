import {
  doesGeometryCrossLasso,
  isGeometryFullyInsideLasso,
  normalizeLassoPolygon,
  type LassoGeometry,
  type LassoMode,
  type LassoPoint,
} from "@/vendor/survey-selection/lassoGeometry";
import type { MarqueeSelectable } from "./marquee-selection";

const INTERSECT_EPSILON = 1e-7;

function sameLassoPoint(a: LassoPoint, b: LassoPoint): boolean {
  return Math.abs(a.x - b.x) <= INTERSECT_EPSILON && Math.abs(a.y - b.y) <= INTERSECT_EPSILON;
}

function segmentIntersectionPoint(
  a: LassoPoint,
  b: LassoPoint,
  c: LassoPoint,
  d: LassoPoint,
): LassoPoint | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) <= INTERSECT_EPSILON) return null;
  const qpX = c.x - a.x;
  const qpY = c.y - a.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  if (
    t < -INTERSECT_EPSILON ||
    t > 1 + INTERSECT_EPSILON ||
    u < -INTERSECT_EPSILON ||
    u > 1 + INTERSECT_EPSILON
  ) {
    return null;
  }
  const clampedT = Math.max(0, Math.min(1, t));
  return { x: a.x + clampedT * rX, y: a.y + clampedT * rY };
}

function polygonTwiceArea(polygon: readonly LassoPoint[]): number {
  let twiceArea = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i]!;
    const next = polygon[(i + 1) % polygon.length]!;
    twiceArea += current.x * next.y - next.x * current.y;
  }
  return Math.abs(twiceArea);
}

/**
 * Normalize a closed lasso trail into a simple polygon. When a freehand loop
 * crosses back over its own starting tail, extract the largest simple closed
 * loop instead of discarding the entire selection.
 */
export function resolveLassoPolygon(trail: readonly LassoPoint[]): LassoPoint[] | null {
  const direct = normalizeLassoPolygon(trail);
  if (direct) return direct;

  const points: LassoPoint[] = [];
  for (const point of trail) {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) continue;
    if (!points.length || !sameLassoPoint(points[points.length - 1]!, point)) {
      points.push({ x: point.x, y: point.y });
    }
  }
  if (points.length > 1 && sameLassoPoint(points[0]!, points[points.length - 1]!)) {
    points.pop();
  }
  const count = points.length;
  if (count < 3) return null;

  let best: LassoPoint[] | null = null;
  let bestArea = 0;
  const consider = (candidate: LassoPoint[]) => {
    const simple = normalizeLassoPolygon(candidate);
    if (!simple) return;
    const area = polygonTwiceArea(simple);
    if (area > bestArea) {
      best = simple;
      bestArea = area;
    }
  };

  for (let i = 0; i < count; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % count]!;
    for (let j = i + 2; j < count; j += 1) {
      if (i === 0 && j === count - 1) continue;
      const c = points[j]!;
      const d = points[(j + 1) % count]!;
      const crossing = segmentIntersectionPoint(a, b, c, d);
      if (!crossing) continue;
      consider([crossing, ...points.slice(i + 1, j + 1)]);
      consider([crossing, ...points.slice(j + 1), ...points.slice(0, i + 1)]);
    }
  }
  return best;
}

function paintedOutline(item: MarqueeSelectable): LassoGeometry {
  const { left, top, right, bottom } = item.bounds;
  if (!item.geometry) {
    const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
    return { bounds: item.bounds, outlines: [corners], interiorSelectable: true };
  }

  const { points, strokeWidth, interiorSelectable = false } = item.geometry;
  const radius = strokeWidth / 2;
  const outlines: LassoPoint[][] = interiorSelectable ? [[...points]] : [];
  // Give Survey the painted width of the segments and round end caps. A
  // bent stroke can leave a large empty region inside its bounding box.
  for (let i = 0; i < points.length; i++) {
    const point = points[i]!;
    if (radius > 0) {
      const cap = Array.from({ length: 16 }, (_, step) => ({
        x: point.x + radius * Math.cos(step * Math.PI / 8),
        y: point.y + radius * Math.sin(step * Math.PI / 8),
      }));
      outlines.push(cap);
    }
    const next = points[i + 1];
    if (!next) continue;
    const length = Math.hypot(next.x - point.x, next.y - point.y) || 1;
    const x = -(next.y - point.y) * radius / length;
    const y = (next.x - point.x) * radius / length;
    outlines.push([
      { x: point.x + x, y: point.y + y }, { x: next.x + x, y: next.y + y },
      { x: next.x - x, y: next.y - y }, { x: point.x - x, y: point.y - y },
    ]);
  }
  if (outlines.length === 0) outlines.push([...points]);
  return { bounds: item.bounds, outlines, interiorSelectable };
}

export function resolveLassoSelection(
  items: readonly MarqueeSelectable[], trail: readonly LassoPoint[], mode: LassoMode,
): string[] {
  const effectiveTrail = mode === "fence" ? trail : (resolveLassoPolygon(trail) ?? trail);
  const hits = new Map<string, boolean>();
  for (const item of items) {
    const geometry = paintedOutline(item);
    // A single annotation can contain several ink strokes. A window must
    // contain every one; a crossing or fence only needs to touch one.
    const hit = mode === "window"
      ? (hits.get(item.id) ?? true) && isGeometryFullyInsideLasso(geometry, effectiveTrail)
      : (hits.get(item.id) ?? false) || doesGeometryCrossLasso(geometry, effectiveTrail, { fenceOnly: mode === "fence" });
    hits.set(item.id, hit);
  }
  return Array.from(hits).filter(([, hit]) => hit).map(([id]) => id);
}

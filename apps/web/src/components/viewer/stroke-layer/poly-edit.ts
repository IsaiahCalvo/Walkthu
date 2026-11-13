import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";

/**
 * Corner editing for a saved polygon or polyline, after Survey: drag a
 * corner, drag a side's "+" to add one, double-click a side to add one
 * there, and right-click, Alt-click or Delete to remove one. Points are page
 * pixels here; the stroke stores page fractions, and a polygon repeats its
 * first corner at the end to close.
 */
export type PolyPoint = { x: number; y: number };
export type EditablePoly = { kind: "polygon" | "polyline"; points: PolyPoint[] };

const MIN_POINTS = { polygon: 3, polyline: 2 } as const;

export function editablePoly(
  stroke: Pick<AnnotationStroke, "shape" | "geometry" | "points">,
  width: number,
  height: number,
): EditablePoly | null {
  const kind = stroke.shape?.kind;
  if ((kind !== "polygon" && kind !== "polyline") || width <= 0 || height <= 0) return null;
  // An erased shape is an outline now, with no corners left to edit.
  if (stroke.geometry && (stroke.geometry.type !== "centerline" || stroke.geometry.segments.length !== 1)) {
    return null;
  }
  const source = stroke.geometry ? stroke.geometry.segments[0] : stroke.points;
  if (!source) return null;
  const points = source.map((point) => ({ x: point.xPct * width, y: point.yPct * height }));
  if (kind === "polygon" && points.length > 1) {
    const first = points[0]!;
    const last = points.at(-1)!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) points.pop();
  }
  return points.length >= MIN_POINTS[kind] ? { kind, points } : null;
}

export function canRemovePolyPoint(poly: EditablePoly) {
  return poly.points.length > MIN_POINTS[poly.kind];
}

export function removePolyPoint(poly: EditablePoly, index: number): EditablePoly | null {
  if (!canRemovePolyPoint(poly) || !Number.isInteger(index)) return null;
  if (index < 0 || index >= poly.points.length) return null;
  return { ...poly, points: poly.points.filter((_, i) => i !== index) };
}

export function movePolyPoint(poly: EditablePoly, index: number, to: PolyPoint): EditablePoly {
  return { ...poly, points: poly.points.map((point, i) => (i === index ? to : point)) };
}

/** Number of sides: a polygon also has the closing side. */
export function polySideCount(poly: EditablePoly) {
  return poly.kind === "polygon" ? poly.points.length : poly.points.length - 1;
}

/** A new corner on side `side` (from corner `side` to the next) at fraction t. */
export function insertPolyPoint(poly: EditablePoly, side: number, t: number): EditablePoly | null {
  if (!Number.isInteger(side) || side < 0 || side >= polySideCount(poly)) return null;
  if (!(t > 0 && t < 1)) return null;
  const a = poly.points[side]!;
  const b = poly.points[(side + 1) % poly.points.length]!;
  const points = poly.points.slice();
  points.splice(side + 1, 0, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  return { ...poly, points };
}

/** The side nearest `at`, within `tolerance` px, and where along it. */
export function nearestPolySide(
  poly: EditablePoly,
  at: PolyPoint,
  tolerance: number,
): { side: number; t: number } | null {
  let best: { side: number; t: number; distance: number; length: number } | null = null;
  for (let side = 0; side < polySideCount(poly); side += 1) {
    const a = poly.points[side]!;
    const b = poly.points[(side + 1) % poly.points.length]!;
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const length2 = vx * vx + vy * vy;
    if (length2 === 0) continue;
    const t = Math.min(1, Math.max(0, ((at.x - a.x) * vx + (at.y - a.y) * vy) / length2));
    const distance = Math.hypot(a.x + t * vx - at.x, a.y + t * vy - at.y);
    if (!best || distance < best.distance) {
      best = { side, t, distance, length: Math.sqrt(length2) };
    }
  }
  if (!best || best.distance > tolerance) return null;
  // A spot on a corner is that corner, not a new one.
  if (best.t * best.length < 1 || (1 - best.t) * best.length < 1) return null;
  return { side: best.side, t: best.t };
}

/** The stroke with these corners, or null when it would not be valid. */
export function strokeWithPoly<T extends AnnotationStroke>(
  stroke: T,
  poly: EditablePoly,
  width: number,
  height: number,
): T | null {
  if (width <= 0 || height <= 0) return null;
  const points = poly.points.map((point) => ({
    xPct: Math.round(Math.min(1, Math.max(0, point.x / width)) * 1_000_000) / 1_000_000,
    yPct: Math.round(Math.min(1, Math.max(0, point.y / height)) * 1_000_000) / 1_000_000,
  }));
  if (poly.kind === "polygon" && points[0]) points.push({ ...points[0] });
  const next = normalizeAnnotationStroke({
    ...stroke,
    points,
    geometry: { type: "centerline", segments: [points] },
  });
  return next.ok ? (next.value as T) : null;
}

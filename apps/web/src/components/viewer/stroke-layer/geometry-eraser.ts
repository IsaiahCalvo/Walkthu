// Pure-fn module — no React. Asserted by geometry-eraser.test.ts.
//
// True "cookie-cutter" partial erase, ported from Survey's
// src/utils/geometryEraser.js (Fabric-specific transforms dropped; the
// polyline→ribbon conversion, circle union, and Martinez boolean diff are
// kept 1:1 in spirit).
//
// Coordinate discipline: all boolean geometry runs in PIXEL space for one
// page rect, because eraser circles distort into ellipses in percent space
// on non-square pages. Callers convert percent→pixel with the page rect the
// pointer events were measured against, we run the subtraction, then
// re-normalize back to percent. Degenerate float-rounding output (rings with
// <3 distinct vertices, near-zero area slivers) is dropped before returning.

import { diff, union, type MultiPolygon, type Polygon, type Ring } from "martinez-polygon-clipping";
import { flattenCatmullRom, type PixelPoint, type StrokePoint } from "./stroke-path";

export type EraserCircle = {
  /** Center, pixel space of the page rect. */
  x: number;
  y: number;
  /** Radius in the same pixel space. */
  r: number;
};

export type ErasableStrokeGeometry = {
  /** Centerline points in percent space (always present). */
  points: ReadonlyArray<StrokePoint>;
  /** Rendered stroke width in px (ribbon width for centerline strokes). */
  widthPx: number;
  /**
   * Present when the stroke was already converted to a filled outline by a
   * previous erase: rings in percent space, rings[0] = outer, rest = holes.
   */
  outlineRings?: ReadonlyArray<ReadonlyArray<StrokePoint>> | null;
};

export type EraseFragment = {
  /** Outer ring in percent space — doubles as the back-compat points array. */
  points: StrokePoint[];
  /** Full polygon (outer + holes) in percent space. */
  rings: StrokePoint[][];
};

export type EraseGeometryResult =
  | { changed: false }
  | { changed: true; fragments: EraseFragment[] };

// Fragments smaller than this (px²) are float-rounding slivers, not ink.
const MIN_FRAGMENT_AREA_PX2 = 0.5;
// Mirrors MAX_FRAGMENTS_PER_ANNOTATION in eraseAnnotationStrokesAction (a
// "use server" module can only export async functions, so the cap can't be
// imported). Capping here keeps the live preview and the committed batch
// identical; the dropped fragments are the smallest slivers, so the visible
// ink survives.
export const MAX_FRAGMENTS_PER_STROKE = 64;
// Vertices closer than this (px) collapse into one after re-normalization.
const MIN_VERTEX_DISTANCE_PX = 0.05;
const CIRCLE_SEGMENTS = 20;
// Percent-space precision — 1/10000 of the page edge (matches round4 used
// for freshly drawn stroke points in stroke-layer-model.ts).
const PCT_PRECISION = 10_000;

/**
 * Cheap pre-check so callers can skip Martinez entirely for strokes the
 * eraser never came near. Distance test against the flattened centerline
 * (inflated by half the ribbon width) or the outline rings.
 */
export function strokeHitByEraser(
  stroke: ErasableStrokeGeometry,
  pageWidth: number,
  pageHeight: number,
  circles: ReadonlyArray<EraserCircle>,
): boolean {
  if (!isUsablePage(pageWidth, pageHeight) || circles.length === 0) return false;

  if (hasOutline(stroke)) {
    const rings = stroke.outlineRings!.map((ring) =>
      toPixels(ring, pageWidth, pageHeight),
    );
    for (const circle of circles) {
      for (const ring of rings) {
        if (ring.length < 3) continue;
        if (pointInRing(circle, ring) || circleTouchesPolyline(circle, ring, 0, true)) {
          return true;
        }
      }
    }
    return false;
  }

  const centerline = flattenCatmullRom(toPixels(stroke.points, pageWidth, pageHeight));
  if (centerline.length === 0) return false;
  const pad = Math.max(stroke.widthPx, 0) / 2;
  for (const circle of circles) {
    if (circleTouchesPolyline(circle, centerline, pad, false)) return true;
  }
  return false;
}

/**
 * Boolean-subtracts the eraser circles from the stroke. Centerline strokes
 * are first converted to a constant-width ribbon polygon (bisector miter
 * offsets — Survey's strokeToPolygon); outline strokes use their rings
 * directly. Returns `{ changed: false }` when nothing was hit, otherwise the
 * surviving fragments (possibly none → stroke fully erased).
 */
export function eraseStrokeGeometry(
  stroke: ErasableStrokeGeometry,
  pageWidth: number,
  pageHeight: number,
  circles: ReadonlyArray<EraserCircle>,
): EraseGeometryResult {
  if (!isUsablePage(pageWidth, pageHeight) || circles.length === 0) {
    return { changed: false };
  }
  if (!strokeHitByEraser(stroke, pageWidth, pageHeight, circles)) {
    return { changed: false };
  }

  const subjects: Polygon[] = [];
  if (hasOutline(stroke)) {
    const polygon: Polygon = [];
    for (const ring of stroke.outlineRings!) {
      const px = toPixels(ring, pageWidth, pageHeight);
      if (px.length < 3) continue;
      polygon.push(closeRing(px.map((p) => [p.x, p.y])));
    }
    if (polygon.length > 0) subjects.push(polygon);
  } else {
    const centerline = flattenCatmullRom(
      toPixels(stroke.points, pageWidth, pageHeight),
    );
    const ribbon = strokeToRibbonPolygon(centerline, Math.max(stroke.widthPx, 1));
    if (ribbon) subjects.push(ribbon);
  }
  if (subjects.length === 0) {
    // Degenerate source geometry (e.g. a dot) that was still "hit" — treat
    // as fully erased rather than leaving an untouchable sliver behind.
    return { changed: true, fragments: [] };
  }

  const eraserPoly = unionEraserCircles(circles);
  if (!eraserPoly) return { changed: false };

  const collected: Array<{ fragment: EraseFragment; areaPx2: number }> = [];
  for (const subject of subjects) {
    let result: MultiPolygon | null = null;
    try {
      result = diff(subject, eraserPoly);
    } catch {
      // Martinez can throw on pathological self-intersections from float
      // rounding; treat as "no change" rather than crashing the gesture.
      return { changed: false };
    }
    for (const polygon of result ?? []) {
      const fragment = polygonToFragment(polygon, pageWidth, pageHeight);
      if (fragment) {
        collected.push({
          fragment,
          areaPx2: Math.abs(ringAreaPx2(polygon[0]!)),
        });
      }
    }
  }
  return { changed: true, fragments: capFragments(collected) };
}

/** Keep the MAX_FRAGMENTS_PER_STROKE largest fragments, in original order. */
function capFragments(
  collected: Array<{ fragment: EraseFragment; areaPx2: number }>,
): EraseFragment[] {
  if (collected.length <= MAX_FRAGMENTS_PER_STROKE) {
    return collected.map((entry) => entry.fragment);
  }
  return collected
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => b.areaPx2 - a.areaPx2)
    .slice(0, MAX_FRAGMENTS_PER_STROKE)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.fragment);
}

/**
 * Survey's strokeToPolygon: converts a polyline centerline into a closed
 * constant-width ribbon polygon using per-vertex bisector offsets with a
 * miter-length compensation (so bends don't pinch) and a conservative miter
 * limit (so hairpins don't spike).
 */
export function strokeToRibbonPolygon(
  polyline: ReadonlyArray<PixelPoint>,
  width: number,
): Polygon | null {
  const pts = dedupeConsecutive(polyline, 1e-6);
  if (pts.length === 1) {
    // A dot: emit a small circle polygon of the ribbon width.
    return [
      circleRing({ x: pts[0]!.x, y: pts[0]!.y, r: Math.max(width, 1) / 2 }),
    ];
  }
  if (pts.length < 2) return null;

  const halfWidth = width / 2;
  const n = pts.length;
  const perpSeg: Array<PixelPoint | null> = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1]!.x - pts[i]!.x;
    const dy = pts[i + 1]!.y - pts[i]!.y;
    const len = Math.hypot(dx, dy);
    perpSeg[i] = len === 0 ? null : { x: -dy / len, y: dx / len };
  }

  let firstSeg = 0;
  while (firstSeg < perpSeg.length && !perpSeg[firstSeg]) firstSeg++;
  if (firstSeg >= perpSeg.length) return null;

  const MITER_LIMIT = 4;
  const leftSide: PixelPoint[] = new Array(n);
  const rightSide: PixelPoint[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const prev = i > 0 ? perpSeg[i - 1] : null;
    const next = i < perpSeg.length ? perpSeg[i] : null;
    let offX = 0;
    let offY = 0;

    if (prev && next) {
      let bx = prev.x + next.x;
      let by = prev.y + next.y;
      const blen = Math.hypot(bx, by);
      if (blen < 1e-6) {
        // Anti-parallel segments; fall back to one perpendicular.
        offX = prev.x * halfWidth;
        offY = prev.y * halfWidth;
      } else {
        bx /= blen;
        by /= blen;
        // offset = halfWidth / cos(angle/2); cos(angle/2) = bisector · perp.
        const dot = prev.x * bx + prev.y * by;
        let miter = dot !== 0 ? 1 / dot : 1;
        if (miter > MITER_LIMIT) miter = MITER_LIMIT;
        if (miter < -MITER_LIMIT) miter = -MITER_LIMIT;
        offX = bx * halfWidth * miter;
        offY = by * halfWidth * miter;
      }
    } else if (next) {
      offX = next.x * halfWidth;
      offY = next.y * halfWidth;
    } else if (prev) {
      offX = prev.x * halfWidth;
      offY = prev.y * halfWidth;
    }

    leftSide[i] = { x: p.x + offX, y: p.y + offY };
    rightSide[i] = { x: p.x - offX, y: p.y - offY };
  }

  const ring: Ring = [];
  for (let i = 0; i < n; i++) ring.push([leftSide[i]!.x, leftSide[i]!.y]);
  for (let i = n - 1; i >= 0; i--) ring.push([rightSide[i]!.x, rightSide[i]!.y]);
  ring.push([ring[0]![0]!, ring[0]![1]!]);
  return [ring];
}

function unionEraserCircles(
  circles: ReadonlyArray<EraserCircle>,
): MultiPolygon | null {
  let combined: MultiPolygon | null = null;
  for (const circle of circles) {
    if (!Number.isFinite(circle.x) || !Number.isFinite(circle.y)) continue;
    if (!Number.isFinite(circle.r) || circle.r <= 0) continue;
    const poly: Polygon = [circleRing(circle)];
    if (!combined) {
      combined = [poly];
      continue;
    }
    try {
      combined = union(combined, poly) ?? combined;
    } catch {
      // Skip a circle the union stage chokes on instead of dropping the sweep.
    }
  }
  return combined;
}

function circleRing(circle: EraserCircle): Ring {
  const ring: Ring = [];
  for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
    const angle = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
    ring.push([
      circle.x + Math.cos(angle) * circle.r,
      circle.y + Math.sin(angle) * circle.r,
    ]);
  }
  ring.push([ring[0]![0]!, ring[0]![1]!]);
  return ring;
}

function polygonToFragment(
  polygon: Polygon,
  pageWidth: number,
  pageHeight: number,
): EraseFragment | null {
  const rings: StrokePoint[][] = [];
  for (let i = 0; i < polygon.length; i++) {
    const raw = polygon[i]!;
    // Drop slivers below the area floor (holes included — a microscopic hole
    // is float noise, not visible geometry).
    if (Math.abs(ringAreaPx2(raw)) < MIN_FRAGMENT_AREA_PX2) {
      if (i === 0) return null;
      continue;
    }
    const pct = pixelRingToPct(raw, pageWidth, pageHeight);
    if (pct.length < 3) {
      if (i === 0) return null;
      continue;
    }
    rings.push(pct);
  }
  if (rings.length === 0) return null;
  return { points: rings[0]!.slice(), rings };
}

function pixelRingToPct(
  ring: Ring,
  pageWidth: number,
  pageHeight: number,
): StrokePoint[] {
  const out: StrokePoint[] = [];
  let last: PixelPoint | null = null;
  for (const pos of ring) {
    const x = pos[0]!;
    const y = pos[1]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (last && Math.hypot(x - last.x, y - last.y) < MIN_VERTEX_DISTANCE_PX) {
      continue;
    }
    last = { x, y };
    out.push({
      xPct: roundPct(clampUnit(x / pageWidth)),
      yPct: roundPct(clampUnit(y / pageHeight)),
    });
  }
  // Martinez closes rings (first === last); drop the duplicate closing vertex
  // — SVG `Z` re-closes and the DB payload stays smaller.
  if (out.length > 1) {
    const first = out[0]!;
    const lastPt = out[out.length - 1]!;
    if (first.xPct === lastPt.xPct && first.yPct === lastPt.yPct) out.pop();
  }
  return out;
}

function ringAreaPx2(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    area += a[0]! * b[1]! - b[0]! * a[1]!;
  }
  return area / 2;
}

function circleTouchesPolyline(
  circle: EraserCircle,
  points: ReadonlyArray<PixelPoint>,
  pad: number,
  closed: boolean,
): boolean {
  const reach = circle.r + pad;
  const reach2 = reach * reach;
  const n = points.length;
  if (n === 0) return false;
  if (n === 1) {
    const p = points[0]!;
    return dist2(p.x, p.y, circle.x, circle.y) <= reach2;
  }
  const end = closed ? n : n - 1;
  for (let i = 0; i < end; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (distToSegment2(circle.x, circle.y, a, b) <= reach2) return true;
  }
  return false;
}

function pointInRing(circle: EraserCircle, ring: ReadonlyArray<PixelPoint>): boolean {
  // Ray-cast the circle CENTER — edge proximity is handled separately.
  let inside = false;
  const { x, y } = circle;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]!.x;
    const yi = ring[i]!.y;
    const xj = ring[j]!.x;
    const yj = ring[j]!.y;
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distToSegment2(px: number, py: number, a: PixelPoint, b: PixelPoint): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) return dist2(px, py, a.x, a.y);
  let t = ((px - a.x) * abx + (py - a.y) * aby) / len2;
  t = Math.max(0, Math.min(1, t));
  return dist2(px, py, a.x + t * abx, a.y + t * aby);
}

function dist2(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function toPixels(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): PixelPoint[] {
  const out: PixelPoint[] = [];
  for (const p of points ?? []) {
    if (!p || !Number.isFinite(p.xPct) || !Number.isFinite(p.yPct)) continue;
    out.push({
      x: clampUnit(p.xPct) * pageWidth,
      y: clampUnit(p.yPct) * pageHeight,
    });
  }
  return out;
}

function dedupeConsecutive(
  points: ReadonlyArray<PixelPoint>,
  epsilon: number,
): PixelPoint[] {
  const out: PixelPoint[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) <= epsilon) continue;
    out.push(p);
  }
  return out;
}

function closeRing(ring: Ring): Ring {
  if (ring.length === 0) return ring;
  const first = ring[0]!;
  const last = ring[ring.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0]!, first[1]!]);
  }
  return ring;
}

function hasOutline(stroke: ErasableStrokeGeometry): boolean {
  return Array.isArray(stroke.outlineRings) && stroke.outlineRings.length > 0;
}

function isUsablePage(pageWidth: number, pageHeight: number): boolean {
  return (
    Number.isFinite(pageWidth) &&
    Number.isFinite(pageHeight) &&
    pageWidth > 0 &&
    pageHeight > 0
  );
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function roundPct(n: number): number {
  return Math.round(n * PCT_PRECISION) / PCT_PRECISION;
}

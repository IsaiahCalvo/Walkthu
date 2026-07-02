// Pure-fn module — no React, no Tailwind. Asserted by stroke-path.test.ts.
//
// Converts an ordered list of canonical-coord points (xPct/yPct in [0..1]) to
// an SVG path `d` string in pixel space, given the rendered page dimensions.
// The SVG element fills the page wrapper at 100% × 100% so we map percent →
// pixel by multiplying through the page rect.
//
// Edge cases:
//   - empty array → empty string ("" — caller skips rendering an empty path)
//   - single point → small "dot" subpath (M x,y l 0.01,0) so the SVG draws
//     a visible round endpoint via stroke-linecap="round"; without the tiny
//     `l` the M alone renders nothing.
//   - 2+ points → polyline (pointsToSvgPath) or Catmull-Rom smoothed cubic
//     spline (pointsToSmoothSvgPath).
//
// Filters non-finite or out-of-range values defensively so a bad payload
// can't crash render. xPct/yPct are clamped to [0..1] (matches Phase 1
// canonical convention; see packages/shared/src/coords.ts:116 clampUnit).

export type StrokePoint = { xPct: number; yPct: number };
export type PixelPoint = { x: number; y: number };

export function pointsToSvgPath(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): string {
  const sanitized = sanitizeToPixels(points, pageWidth, pageHeight);
  if (!sanitized) return "";

  if (sanitized.length === 1) {
    const p = sanitized[0]!;
    // Tiny segment so stroke-linecap=round renders a circular dot.
    return `M ${round2(p.x)} ${round2(p.y)} l 0.01 0`;
  }

  const head = sanitized[0]!;
  let d = `M ${round2(head.x)} ${round2(head.y)}`;
  for (let i = 1; i < sanitized.length; i++) {
    const p = sanitized[i]!;
    d += ` L ${round2(p.x)} ${round2(p.y)}`;
  }
  return d;
}

// Catmull-Rom smoothed variant — used for pen/highlighter rendering so
// freehand ink looks like a curve instead of a jagged polyline. Each pair of
// consecutive points becomes a cubic Bézier whose control points derive from
// the standard uniform Catmull-Rom → Bézier conversion:
//   c1 = p1 + (p2 - p0) / 6,  c2 = p2 - (p3 - p1) / 6
// The curve interpolates every input point, so hit-testing against the raw
// points (marquee, eraser) stays a faithful approximation.
export function pointsToSmoothSvgPath(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): string {
  const sanitized = sanitizeToPixels(points, pageWidth, pageHeight);
  if (!sanitized) return "";
  if (sanitized.length === 1) {
    const p = sanitized[0]!;
    return `M ${round2(p.x)} ${round2(p.y)} l 0.01 0`;
  }
  if (sanitized.length === 2) {
    const [a, b] = sanitized as [PixelPoint, PixelPoint];
    return `M ${round2(a.x)} ${round2(a.y)} L ${round2(b.x)} ${round2(b.y)}`;
  }

  const n = sanitized.length;
  const head = sanitized[0]!;
  let d = `M ${round2(head.x)} ${round2(head.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = sanitized[Math.max(i - 1, 0)]!;
    const p1 = sanitized[i]!;
    const p2 = sanitized[i + 1]!;
    const p3 = sanitized[Math.min(i + 2, n - 1)]!;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${round2(c1x)} ${round2(c1y)} ${round2(c2x)} ${round2(c2y)} ${round2(p2.x)} ${round2(p2.y)}`;
  }
  return d;
}

// Densifies a pixel-space polyline along the same Catmull-Rom curve that
// pointsToSmoothSvgPath renders, capping each output segment at ~maxSegmentPx.
// The eraser boolean geometry consumes this so a cut through a curved stroke
// follows the drawn curve, not the straight chords between input points
// (mirrors Survey's adaptive Q/C flattening in geometryEraser.js).
export function flattenCatmullRom(
  points: ReadonlyArray<PixelPoint>,
  maxSegmentPx = 2,
): PixelPoint[] {
  if (points.length < 3) return points.slice();
  const n = points.length;
  const out: PixelPoint[] = [points[0]!];
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(i + 2, n - 1)]!;
    const chord = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const samples = Math.max(1, Math.ceil(chord / Math.max(maxSegmentPx, 0.5)));
    for (let s = 1; s <= samples; s++) {
      const t = s / samples;
      out.push(catmullRomPoint(p0, p1, p2, p3, t));
    }
  }
  return out;
}

// Filled outline-polygon path (post-erase fragments). rings[0] is the outer
// boundary; subsequent rings are holes. Rendered with fill-rule="evenodd" so
// hole winding doesn't matter.
export function outlineToSvgPath(
  rings: ReadonlyArray<ReadonlyArray<StrokePoint>>,
  pageWidth: number,
  pageHeight: number,
): string {
  if (!Array.isArray(rings) || rings.length === 0) return "";
  if (!isPositiveFinite(pageWidth) || !isPositiveFinite(pageHeight)) return "";
  let d = "";
  for (const ring of rings) {
    const sanitized = sanitizeToPixels(ring, pageWidth, pageHeight);
    if (!sanitized || sanitized.length < 3) continue;
    d += `${d ? " " : ""}M ${round2(sanitized[0]!.x)} ${round2(sanitized[0]!.y)}`;
    for (let i = 1; i < sanitized.length; i++) {
      d += ` L ${round2(sanitized[i]!.x)} ${round2(sanitized[i]!.y)}`;
    }
    d += " Z";
  }
  return d;
}

function catmullRomPoint(
  p0: PixelPoint,
  p1: PixelPoint,
  p2: PixelPoint,
  p3: PixelPoint,
  t: number,
): PixelPoint {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function sanitizeToPixels(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): PixelPoint[] | null {
  if (!Array.isArray(points) || points.length === 0) return null;
  if (!isPositiveFinite(pageWidth) || !isPositiveFinite(pageHeight)) return null;

  const sanitized = points
    .filter(
      (p) =>
        p &&
        Number.isFinite(p.xPct) &&
        Number.isFinite(p.yPct),
    )
    .map((p) => ({
      x: clampUnit(p.xPct) * pageWidth,
      y: clampUnit(p.yPct) * pageHeight,
    }));

  return sanitized.length === 0 ? null : sanitized;
}

function isPositiveFinite(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

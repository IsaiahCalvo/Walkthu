// Curved polyline (Nightly, flag "spline-polyline"), after Survey's
// utils/polySpline.js: the user clicks corners as usual and the line bends
// smoothly through every one of them.
//
// The stroke stores the drawn curve itself as dense points plus
// shape.spline = { step }: clicked corner j sits at points[j * step]. Every
// renderer, export, hit test and eraser keeps reading plain points; only
// corner editing goes through these helpers, which edit the corners and
// draw the curve again.
//
// The curve is a centripetal Catmull-Rom spline (alpha 0.5): it passes
// through each corner and never loops or overshoots where corners bunch up.
// It looks the same at any zoom, since an even scale leaves it unchanged.

export const SPLINE_STEP = 12;
/** Most corners a curve may have: its dense points must fit one stroke. */
export const SPLINE_MAX_CORNERS = Math.floor((10_000 - 1) / SPLINE_STEP);

type XY = { x: number; y: number };

/** The spline step of a curved polyline whose points fit it, else 0. */
export function splineStep(
  shape: { kind?: string; spline?: { step: number } } | undefined,
  pointCount: number,
): number {
  const step = shape?.spline?.step;
  if (shape?.kind !== "polyline" || typeof step !== "number") return 0;
  if (!Number.isInteger(step) || step < 2) return 0;
  if (pointCount < step + 1 || (pointCount - 1) % step !== 0) return 0;
  return step;
}

/** The clicked corners among a curve's dense points. */
export function splineCorners<T>(points: readonly T[], step: number): T[] {
  if (!(step > 0)) return [];
  const out: T[] = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i]!);
  return out;
}

const knot = (t: number, a: XY, b: XY) => t + Math.max(Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)), 1e-6);

// Point at fraction u (0..1) of the span p1 -> p2 (Barry-Goldman pyramid).
function catmullRomPoint(p0: XY, p1: XY, p2: XY, p3: XY, u: number): XY {
  const t0 = 0;
  const t1 = knot(t0, p0, p1);
  const t2 = knot(t1, p1, p2);
  const t3 = knot(t2, p2, p3);
  const t = t1 + (t2 - t1) * u;
  const lerp = (a: XY, b: XY, ta: number, tb: number) => {
    const w = (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w };
  };
  const a1 = lerp(p0, p1, t0, t1);
  const a2 = lerp(p1, p2, t1, t2);
  const a3 = lerp(p2, p3, t2, t3);
  const b1 = lerp(a1, a2, t0, t2);
  const b2 = lerp(a2, a3, t1, t3);
  return lerp(b1, b2, t1, t2);
}

/**
 * Dense curve through `corners` (open), `step` samples per span. Corner j is
 * returned unchanged at index j * step. Two corners give a straight line.
 */
export function sampleSpline(corners: readonly XY[], step = SPLINE_STEP): XY[] {
  const pts = corners.map((point) => ({ x: point.x, y: point.y }));
  if (pts.length < 2 || !(step >= 1)) return pts;
  const n = pts.length;
  // Mirrored end points, so the first and last spans leave their corner
  // heading toward the next one.
  const at = (i: number): XY => {
    if (i < 0) return { x: 2 * pts[0]!.x - pts[1]!.x, y: 2 * pts[0]!.y - pts[1]!.y };
    if (i >= n) return { x: 2 * pts[n - 1]!.x - pts[n - 2]!.x, y: 2 * pts[n - 1]!.y - pts[n - 2]!.y };
    return pts[i]!;
  };
  const out: XY[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    out.push(p1);
    const same = p1.x === p2.x && p1.y === p2.y;
    for (let k = 1; k < step; k += 1) {
      out.push(same ? { ...p1 } : catmullRomPoint(at(i - 1), p1, p2, at(i + 2), k / step));
    }
  }
  out.push(pts[n - 1]!);
  return out;
}

/** The point at fraction t (0..1) along span `span` of the dense curve. */
export function splineSpanPoint(dense: readonly XY[], step: number, span: number, t: number): XY | null {
  const position = (span + Math.min(1, Math.max(0, t))) * step;
  const lower = Math.floor(position);
  const a = dense[lower];
  if (!a) return null;
  const b = dense[Math.min(dense.length - 1, lower + 1)]!;
  const w = position - lower;
  return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w };
}

/** Dense points with a page-fraction stroke's corners, drawn as a curve in page pixels. */
export function sampleSplinePercent(
  corners: readonly { xPct: number; yPct: number }[],
  step: number,
  width: number,
  height: number,
): { xPct: number; yPct: number }[] {
  if (width <= 0 || height <= 0) return corners.map((point) => ({ ...point }));
  const round = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1_000_000) / 1_000_000;
  return sampleSpline(
    corners.map((point) => ({ x: point.xPct * width, y: point.yPct * height })),
    step,
  ).map((point, index) =>
    // Corners keep their exact saved values.
    index % step === 0 && corners[index / step]
      ? { ...corners[index / step]! }
      : { xPct: round(point.x / width), yPct: round(point.y / height) },
  );
}

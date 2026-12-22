// Curved polyline (Nightly, flag "spline-polyline"): the user clicks corners
// as usual and the line bends smoothly through every one of them. The curve
// is Survey's own code (utils/polySpline.js); this file reads and writes
// Walkthru's strokes with it.
//
// The stroke stores the drawn curve itself as dense points plus
// shape.spline = { step }: clicked corner j sits at points[j * step]. Every
// renderer, export, hit test and eraser keeps reading plain points; only
// corner editing goes through these helpers, which edit the corners and
// draw the curve again.
import { SPLINE_STEP, sampleSpline } from "@/vendor/survey-viewer/src/utils/polySpline";

export { SPLINE_STEP, sampleSpline };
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

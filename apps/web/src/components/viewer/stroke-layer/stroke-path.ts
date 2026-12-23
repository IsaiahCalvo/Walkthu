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
//   - 2+ points → standard M + L… polyline.
//
// Filters non-finite values defensively so a bad live point can't crash
// render. Persisted canonical geometry is strictly validated before this.

export type StrokePoint = { xPct: number; yPct: number };

export function pointsToSvgPath(
  points: ReadonlyArray<StrokePoint>,
  pageWidth: number,
  pageHeight: number,
): string {
  if (!Array.isArray(points) || points.length === 0) return "";
  if (!Number.isFinite(pageWidth) || !Number.isFinite(pageHeight)) return "";
  if (pageWidth <= 0 || pageHeight <= 0) return "";

  const sanitized = points
    .filter((p) => p && Number.isFinite(p.xPct) && Number.isFinite(p.yPct))
    .map((p) => ({
      x: clampUnit(p.xPct) * pageWidth,
      y: clampUnit(p.yPct) * pageHeight,
    }));

  if (sanitized.length === 0) return "";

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

export function segmentsToSvgPath(
  segments: ReadonlyArray<ReadonlyArray<StrokePoint>>,
  pageWidth: number,
  pageHeight: number,
): string {
  if (!Array.isArray(segments)) return "";
  return segments
    .map((segment) => pointsToSvgPath(segment, pageWidth, pageHeight))
    .filter(Boolean)
    .join(" ");
}

/** A rectangle's outline, joined up at its first corner so that all four are square. */
export function rectSvgPath(
  segments: ReadonlyArray<ReadonlyArray<StrokePoint>>,
  pageWidth: number,
  pageHeight: number,
): string {
  const path = segmentsToSvgPath(segments, pageWidth, pageHeight);
  return path && `${path} Z`;
}

const QUARTER_CURVE = (4 / 3) * (Math.SQRT2 - 1);

/**
 * A whole ellipse as four curves. It is saved as evenly spaced points on its
 * edge (shape-geometry.ts), and straight pieces between them show as corners
 * once zoomed in. Holds for a turned or stretched ellipse too. Null when the
 * points are not a whole ellipse (one cut by the eraser): draw those as they
 * are.
 */
export function ellipseSvgPath(
  segments: ReadonlyArray<ReadonlyArray<StrokePoint>>,
  pageWidth: number,
  pageHeight: number,
): string | null {
  const ring = segments.length === 1 ? segments[0]! : [];
  const quarter = (ring.length - 1) / 4;
  if (quarter < 2 || !Number.isInteger(quarter) || !(pageWidth > 0) || !(pageHeight > 0)) return null;
  if (ring.some((p) => !(p.xPct >= 0 && p.xPct <= 1 && p.yPct >= 0 && p.yPct <= 1))) return null;
  const at = (index: number) => ({
    x: ring[index]!.xPct * pageWidth,
    y: ring[index]!.yPct * pageHeight,
  });
  const [p0, p1, p2] = [at(0), at(quarter), at(quarter * 2)];
  const center = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  const a = { x: p0.x - center.x, y: p0.y - center.y };
  const b = { x: p1.x - center.x, y: p1.y - center.y };
  const tolerance = 0.5 + 0.002 * (Math.hypot(a.x, a.y) + Math.hypot(b.x, b.y));
  const whole = ring.every((_, index) => {
    const angle = (index / (ring.length - 1)) * Math.PI * 2;
    const p = at(index);
    return Math.hypot(
      center.x + a.x * Math.cos(angle) + b.x * Math.sin(angle) - p.x,
      center.y + a.y * Math.cos(angle) + b.y * Math.sin(angle) - p.y,
    ) <= tolerance;
  });
  if (!whole) return null;
  const spot = (u: number, v: number) =>
    `${round2(center.x + a.x * u + b.x * v)} ${round2(center.y + a.y * u + b.y * v)}`;
  const k = QUARTER_CURVE;
  return [
    `M ${spot(1, 0)}`,
    `C ${spot(1, k)} ${spot(k, 1)} ${spot(0, 1)}`,
    `C ${spot(-k, 1)} ${spot(-1, k)} ${spot(-1, 0)}`,
    `C ${spot(-1, -k)} ${spot(-k, -1)} ${spot(0, -1)}`,
    `C ${spot(k, -1)} ${spot(1, -k)} ${spot(1, 0)}`,
    "Z",
  ].join(" ");
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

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

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

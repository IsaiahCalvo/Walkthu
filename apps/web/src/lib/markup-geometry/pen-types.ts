import { union, type MultiPolygon, type Position, type Ring } from "martinez-polygon-clipping";

/**
 * Drawboard / Survey's three pen types, and the outline of a stroke whose width
 * changes along it (after Survey src/utils/penWidthInk.js). How wide each pen is
 * at each point is Survey's own code: see pen-width.ts.
 *   basic       "Fixed width"    - uniform stroke width
 *   pro         "Variable width" - stylus pressure curve, or mouse/finger speed + start taper
 *   calligraphy "Dynamic width"  - direction-based nib width (down thick, up/side thin)
 *
 * Relative width factors (1 = chosen width) are stored per centerline point so
 * resizing, moving, or changing stroke width preserves the exact ink shape.
 */
export const PEN_TYPES = [
  { id: "basic", label: "Basic", sub: "Fixed width" },
  { id: "pro", label: "Pro", sub: "Variable width" },
  { id: "calligraphy", label: "Calligraphy", sub: "Dynamic width" },
] as const;

export type PenType = (typeof PEN_TYPES)[number]["id"];

export function isPenType(value: unknown): value is PenType {
  return value === "basic" || value === "pro" || value === "calligraphy";
}

// ---------------------------------------------------------------------------
// Variable-width outline construction (Survey src/utils/penWidthInk.js).

const CAP_STEPS = 14;

function closeRing(ring: Position[]): Ring {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

function circleRing(c: { x: number; y: number }, r: number, steps = CAP_STEPS * 2): Ring {
  const ring: Position[] = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    ring.push([c.x + Math.cos(a) * r, c.y + Math.sin(a) * r]);
  }
  return closeRing(ring);
}

function arc(
  output: Position[],
  c: { x: number; y: number },
  r: number,
  from: number,
  to: number,
  steps: number,
): void {
  for (let i = 1; i < steps; i += 1) {
    const a = from + ((to - from) * i) / steps;
    output.push([c.x + Math.cos(a) * r, c.y + Math.sin(a) * r]);
  }
}

export function compactWithRadii(
  points: ReadonlyArray<{ x: number; y: number }>,
  radii: readonly number[],
  min = 0.05,
): { points: Array<{ x: number; y: number }>; radii: number[] } {
  const pts: Array<{ x: number; y: number }> = [];
  const rs: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const r = radii[i] ?? 1;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= min) {
      pts.push({ x: p.x, y: p.y });
      rs.push(r);
    } else {
      rs[rs.length - 1] = Math.max(rs[rs.length - 1]!, r);
    }
  }
  return { points: pts, radii: rs };
}

function segmentsCross(a: Position, b: Position, c: Position, d: Position): boolean {
  const ccw = (p1: Position, p2: Position, p3: Position) =>
    (p3[1] - p1[1]) * (p2[0] - p1[0]) > (p2[1] - p1[1]) * (p3[0] - p1[0]);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function ringHasSelfIntersection(ring: Ring): boolean {
  const n = ring.length - 1;
  if (n < 4 || n > 1200) return n > 1200;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i]!;
    const b = ring[i + 1]!;
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, ring[j]!, ring[j + 1]!)) return true;
    }
  }
  return false;
}

export function directVariableRing(
  points: ReadonlyArray<{ x: number; y: number }>,
  radii: readonly number[],
  { check = true } = {},
): Ring | null {
  const n = points.length;
  if (n < 2) return null;
  const left: Position[] = [];
  const right: Position[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    let tx = b.x - a.x;
    let ty = b.y - a.y;
    const len = Math.hypot(tx, ty);
    if (len === 0) return null;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;
    const dr = (radii[Math.min(n - 1, i + 1)] ?? 1) - (radii[Math.max(0, i - 1)] ?? 1);
    const s = Math.max(-0.9, Math.min(0.9, dr / len));
    const c = Math.sqrt(1 - s * s);
    const r = radii[i] ?? 1;
    const p = points[i]!;
    left.push([p.x + r * (c * nx - s * tx), p.y + r * (c * ny - s * ty)]);
    right.push([p.x + r * (-c * nx - s * tx), p.y + r * (-c * ny - s * ty)]);
  }
  const ring: Position[] = [...left];
  const end = points[n - 1]!;
  const start = points[0]!;
  const angle = (pt: Position, c: { x: number; y: number }) => Math.atan2(pt[1] - c.y, pt[0] - c.x);
  let a0 = angle(left[n - 1]!, end);
  let a1 = angle(right[n - 1]!, end);
  while (a1 > a0) a1 -= Math.PI * 2;
  arc(ring, end, radii[n - 1]!, a0, a1, CAP_STEPS);
  for (let i = n - 1; i >= 0; i -= 1) ring.push(right[i]!);
  a0 = angle(right[0]!, start);
  a1 = angle(left[0]!, start);
  while (a1 > a0) a1 -= Math.PI * 2;
  arc(ring, start, radii[0]!, a0, a1, CAP_STEPS);
  closeRing(ring);
  if (check && ringHasSelfIntersection(ring)) return null;
  return ring;
}

function taperedCapsule(
  a: { x: number; y: number },
  ra: number,
  b: { x: number; y: number },
  rb: number,
): Ring {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(ra - rb)) return ra >= rb ? circleRing(a, ra) : circleRing(b, rb);
  const theta = Math.atan2(dy, dx);
  const phi = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / d)));
  const ring: Position[] = [];
  ring.push([b.x + Math.cos(theta - phi) * rb, b.y + Math.sin(theta - phi) * rb]);
  arc(ring, b, rb, theta - phi, theta + phi, CAP_STEPS);
  ring.push([b.x + Math.cos(theta + phi) * rb, b.y + Math.sin(theta + phi) * rb]);
  ring.push([a.x + Math.cos(theta + phi) * ra, a.y + Math.sin(theta + phi) * ra]);
  arc(ring, a, ra, theta + phi, theta - phi + Math.PI * 2, CAP_STEPS);
  ring.push([a.x + Math.cos(theta - phi) * ra, a.y + Math.sin(theta - phi) * ra]);
  return closeRing(ring);
}

function capsuleUnion(
  points: ReadonlyArray<{ x: number; y: number }>,
  radii: readonly number[],
): MultiPolygon {
  let parts: MultiPolygon[] = [];
  for (let i = 1; i < points.length; i += 1) {
    parts.push([[taperedCapsule(points[i - 1]!, radii[i - 1]!, points[i]!, radii[i]!)]]);
  }
  if (!parts.length) return [[circleRing(points[0]!, radii[0]!)]];
  while (parts.length > 1) {
    const merged: MultiPolygon[] = [];
    for (let i = 0; i < parts.length; i += 2) {
      if (i + 1 < parts.length) {
        const result = union(parts[i]!, parts[i + 1]!);
        if (result && Array.isArray(result) && result.length > 0) {
          merged.push(result as MultiPolygon);
        } else {
          merged.push(parts[i]!);
        }
      } else {
        merged.push(parts[i]!);
      }
    }
    parts = merged;
  }
  return parts[0] ?? [];
}

/** Exact MultiPolygon outline for a variable-width stroke (used by partial eraser & PDF export). */
export function variableWidthPolygon(
  points: ReadonlyArray<{ x: number; y: number }>,
  radii: readonly number[],
): MultiPolygon {
  const compact = compactWithRadii(points, radii);
  if (!compact.points.length) return [];
  if (compact.points.length === 1) return [[circleRing(compact.points[0]!, compact.radii[0]!)]];
  const ring = directVariableRing(compact.points, compact.radii);
  return ring ? [[ring]] : capsuleUnion(compact.points, compact.radii);
}

/** Fast SVG path string for live drawing and saved variable-width rendering (filled nonzero). */
export function variableWidthPreviewD(
  points: ReadonlyArray<{ x: number; y: number }>,
  radii: readonly number[],
): string {
  const compact = compactWithRadii(points, radii, 0.2);
  if (!compact.points.length) return "";
  const ring =
    compact.points.length === 1
      ? circleRing(compact.points[0]!, compact.radii[0]!)
      : directVariableRing(compact.points, compact.radii, { check: false });
  if (!ring) return "";
  return `M ${ring.map(([x, y]) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`).join(" L ")} Z`;
}

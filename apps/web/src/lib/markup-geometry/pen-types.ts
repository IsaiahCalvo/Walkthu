import { union, type MultiPolygon, type Position, type Ring } from "martinez-polygon-clipping";

/**
 * Drawboard / Survey's three pen types (ported 1:1 from Survey src/utils/penTypes.js
 * and src/utils/penWidthInk.js):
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

export type PenSamplePoint = {
  x: number;
  y: number;
  /** Timestamp in ms (for mouse/finger speed in Pro pen). */
  t?: number;
  /** Pointer pressure 0..1 (for stylus pressure in Pro pen). */
  p?: number;
  /** Pointer type ("pen" | "mouse" | "touch"). */
  k?: string;
  tilt?: number;
};

export type LivePenSample = {
  t?: number;
  p?: number;
  k?: string;
  tilt?: number;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Pro with a stylus: Survey/Drawboard's pressure curve. */
export function proPressureFactor(pressure: number): number {
  const p = Number(pressure) || 0;
  if (p <= 0.05) return 0.5;
  if (p <= 0.13) return lerp(0.5, 0.75, (p - 0.05) / 0.08);
  if (p <= 0.27) return lerp(0.75, 1, (p - 0.13) / 0.14);
  return 1;
}

const PRO_SLOW = 0.25;
const PRO_FAST = 1.5;

/** Pro with a mouse or finger: page units per ms. Slow = full width, fast = half. */
export function proSpeedFactor(speed: number): number {
  return 1 - 0.5 * clamp01((Number(speed) - PRO_SLOW) / (PRO_FAST - PRO_SLOW));
}

const CALLIGRAPHY_TABLE: ReadonlyArray<readonly [number, number]> = [
  [0, 0.5],
  [45, 1.2],
  [90, 1.75],
  [135, 0.75],
  [180, 0.5],
];

/** Calligraphy nib factor by direction of travel (degrees, screen y down). */
export function calligraphyFactor(angleDeg: number): number {
  const a = ((Number(angleDeg) % 360) + 360) % 360;
  if (a > 180) return 0.5;
  for (let i = 1; i < CALLIGRAPHY_TABLE.length; i += 1) {
    const [a1, f1] = CALLIGRAPHY_TABLE[i]!;
    if (a <= a1) {
      const [a0, f0] = CALLIGRAPHY_TABLE[i - 1]!;
      const t = (a - a0) / (a1 - a0);
      return lerp(f0, f1, (1 - Math.cos(Math.PI * t)) / 2);
    }
  }
  return 0.5;
}

function smoothAlong(
  points: ReadonlyArray<{ x: number; y: number }>,
  factors: readonly number[],
  span: number,
): number[] {
  if (factors.length < 3 || !(span > 0)) return [...factors];
  const out = new Array<number>(factors.length);
  let prev = factors[0]!;
  out[0] = prev;
  for (let i = 1; i < factors.length; i += 1) {
    const ds = Math.hypot(
      points[i]!.x - points[i - 1]!.x,
      points[i]!.y - points[i - 1]!.y,
    );
    const k = 1 - Math.exp(-ds / span);
    prev += (factors[i]! - prev) * k;
    out[i] = prev;
  }
  return out;
}

/**
 * Width factor per point for a stroke drawn with `type`, or null for Basic.
 * Points are in page pixels and may carry t (ms), p (pressure), and k (pointerType).
 */
export function penWidthFactors(
  points: ReadonlyArray<PenSamplePoint>,
  type: PenType | undefined,
  width = 2,
): number[] | null {
  if (!Array.isArray(points) || points.length === 0 || (type !== "pro" && type !== "calligraphy")) {
    return null;
  }
  const w = Math.max(0.5, Number(width) || 2);
  const n = points.length;
  if (type === "calligraphy") {
    const raw: Array<number | null> = points.map((pt, i) => {
      let a = i;
      let b = i;
      while (a > 0 && Math.hypot(pt.x - points[a]!.x, pt.y - points[a]!.y) < w) a -= 1;
      while (b < n - 1 && Math.hypot(points[b]!.x - pt.x, points[b]!.y - pt.y) < w) b += 1;
      const dx = points[b]!.x - points[a]!.x;
      const dy = points[b]!.y - points[a]!.y;
      if (dx === 0 && dy === 0) return null;
      return calligraphyFactor((Math.atan2(dy, dx) * 180) / Math.PI);
    });
    const firstKnown = raw.find((f) => f != null) ?? 1;
    let last = firstKnown;
    const filled = raw.map((f) => (f == null ? last : (last = f)));
    return smoothAlong(points, filled, w * 0.75);
  }
  // Pro.
  const pens = points.filter((pt) => pt.k === "pen" && Number(pt.p) > 0).length;
  if (pens > n / 2) {
    return smoothAlong(
      points,
      points.map((pt) => proPressureFactor(pt.p ?? 0) * (1 + 0.45 * clamp01((pt.tilt ?? 0) / 90))),
      w * 0.5,
    );
  }
  const timed = points.every((pt) => Number.isFinite(pt.t));
  const raw = points.map((pt, i) => {
    if (!timed || i === 0) return 1;
    const prev = points[i - 1]!;
    const dt = Math.max(1, (pt.t ?? 0) - (prev.t ?? 0));
    return proSpeedFactor(Math.hypot(pt.x - prev.x, pt.y - prev.y) / dt);
  });
  const smooth = smoothAlong(points, raw, w * 2);
  let travelled = 0;
  return smooth.map((f, i) => {
    if (i > 0) {
      travelled += Math.hypot(
        points[i]!.x - points[i - 1]!.x,
        points[i]!.y - points[i - 1]!.y,
      );
    }
    return Math.min(f, 0.5 + 0.5 * clamp01(travelled / (4 * w)));
  });
}

export function roundPenFactors(factors: readonly number[]): number[] {
  return factors.map((f) => Math.round(f * 1000) / 1000);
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

// Laser pointer (Nightly, flag "laser-pointer"), ported from Survey's
// utils/laserTrail.js so both apps behave the same.
//
// A laser stroke is never a mark: it is not saved, not sent, and has no Undo.
// It follows the pen, mouse or finger as a glowing line and fades away soon
// after you let go.

export type LaserPoint = { x: number; y: number };
export type LaserStroke = {
  id: string;
  points: LaserPoint[];
  /** null while the stroke is still being drawn. */
  endedAt: number | null;
};

/** How long a finished stroke stays fully lit before it starts to fade. */
export const LASER_HOLD_MS = 650;
/** How long the fade itself takes. */
export const LASER_FADE_MS = 450;
export const LASER_COLOR = "#ff2d2d";
/** Screen width of the line (px) and of the lit head (px radius). */
export const LASER_WIDTH = 4;
export const LASER_HEAD_RADIUS = 5;
/** Points closer than this (px) to the last one are skipped. */
export const LASER_MIN_STEP = 1.5;
/** A very long stroke keeps only its newest points. */
export const LASER_MAX_POINTS = 2000;

/** Add a point to a stroke's point list (a new array), skipping tiny steps. */
export function addLaserPoint(
  points: readonly LaserPoint[],
  x: number,
  y: number,
): LaserPoint[] {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return points as LaserPoint[];
  const last = points[points.length - 1];
  if (last && Math.hypot(last.x - x, last.y - y) < LASER_MIN_STEP) {
    return points as LaserPoint[];
  }
  const next =
    points.length >= LASER_MAX_POINTS
      ? points.slice(points.length - LASER_MAX_POINTS + 1)
      : points.slice();
  next.push({ x, y });
  return next;
}

/** An SVG path through the points, smoothed with midpoint curves. */
export function laserPath(points: readonly LaserPoint[]): string {
  if (!points.length) return "";
  const r = (n: number) => Math.round(n * 10) / 10;
  const first = points[0]!;
  if (points.length === 1) return `M${r(first.x)} ${r(first.y)}l0.01 0`;
  let d = `M${r(first.x)} ${r(first.y)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i]!;
    const q = points[i + 1]!;
    d += `Q${r(p.x)} ${r(p.y)} ${r((p.x + q.x) / 2)} ${r((p.y + q.y) / 2)}`;
  }
  const end = points[points.length - 1]!;
  return `${d}L${r(end.x)} ${r(end.y)}`;
}

/**
 * How lit a stroke is at time `now`: 1 while drawing and for LASER_HOLD_MS
 * after release, then down to 0 over LASER_FADE_MS.
 */
export function laserOpacity(endedAt: number | null, now: number): number {
  if (endedAt == null) return 1;
  const since = now - endedAt;
  if (since <= LASER_HOLD_MS) return 1;
  return Math.max(0, 1 - (since - LASER_HOLD_MS) / LASER_FADE_MS);
}

/** True once a finished stroke has faded out and can be dropped. */
export function laserGone(endedAt: number | null, now: number): boolean {
  return endedAt != null && laserOpacity(endedAt, now) <= 0;
}

// The smooth zoom glide, ported from Survey (src/utils/zoomGlide.js, owner
// 2026-10-07, Drawboard parity: "you can see it grow into it and shrink out
// of it"). Pure math, no DOM.
//
// A tween in log-scale space, so 100% -> 200% feels the same as 200% ->
// 400%, monotonic (never overshoots). A second press during the glide starts
// a new ease FROM WHAT IS SHOWN and at the speed it is moving, toward the new
// target, so repeated presses run together as one glide with no jump.

export const ZOOM_GLIDE_MS = 220;
const MIN_STEP_MS = 1000 / 120;

export function easeOutCubic(u: number): number {
  const t = Math.min(1, Math.max(0, Number(u) || 0));
  return 1 - (1 - t) ** 3;
}

const positive = (value: number, fallback = 1) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export type ZoomGlide = {
  durationMs: number;
  from: number;
  shown: number;
  target: number;
  /** Log units per whole glide at its start. */
  slope: number;
  /** How fast the shown scale changes now, in log units per ms. */
  velocity: number;
  t0: number;
  done: boolean;
};

// A cubic Hermite curve in log scale: it leaves `from` with slope `slope` and
// arrives at `target` at rest. slope = 3 * gap is exactly easeOutCubic.
function hermite(gap: number, slope: number, u: number) {
  const u2 = u * u;
  const u3 = u2 * u;
  return gap * (3 * u2 - 2 * u3) + slope * (u3 - 2 * u2 + u);
}

function hermiteSlope(gap: number, slope: number, u: number) {
  return gap * (6 * u - 6 * u * u) + slope * (3 * u * u - 4 * u + 1);
}

/** A new glide from the scale on screen (`from`) toward `to`. */
export function createZoomGlide({ from, to, now = 0, durationMs = ZOOM_GLIDE_MS }: { from: number; to: number; now?: number; durationMs?: number }): ZoomGlide {
  const start = positive(from);
  const target = positive(to, start);
  return {
    durationMs: positive(durationMs, ZOOM_GLIDE_MS),
    from: start,
    shown: start,
    target,
    slope: 3 * Math.log(target / start),
    velocity: 0,
    t0: Number(now) || 0,
    done: false,
  };
}

/**
 * Point a running glide at a new target. It carries on from what is shown
 * (never from where it started) and keeps the speed it is moving at, capped
 * so it never overshoots.
 */
export function retargetZoomGlide(glide: ZoomGlide | null, { to, now = 0, durationMs = ZOOM_GLIDE_MS }: { to: number; now?: number; durationMs?: number }): ZoomGlide {
  if (!glide) return createZoomGlide({ from: to, to, now, durationMs });
  const from = positive(glide.shown);
  const target = positive(to, from);
  const gap = Math.log(target / from);
  let slope = 0;
  if (gap !== 0) {
    const carried = (glide.done ? 0 : Number(glide.velocity) || 0) * durationMs;
    const low = Math.min(1.5 * gap, 3 * gap);
    const high = Math.max(1.5 * gap, 3 * gap);
    slope = Math.min(high, Math.max(low, carried));
  }
  return { ...glide, durationMs, from, target, slope, t0: Number(now) || 0, done: false };
}

/** Advance the glide to time `now` (ms). Returns a new glide object. */
export function stepZoomGlide(glide: ZoomGlide, now: number): ZoomGlide {
  const t = Number(now) || 0;
  const target = positive(glide.target);
  if (glide.done) return { ...glide, shown: target, velocity: 0 };
  const duration = positive(glide.durationMs, ZOOM_GLIDE_MS);
  const elapsed = Math.max(MIN_STEP_MS, t - glide.t0);
  const u = Math.min(1, elapsed / duration);
  const done = u >= 1;
  const from = positive(glide.from);
  const gap = Math.log(target / from);
  const slope = Number.isFinite(glide.slope) ? glide.slope : 3 * gap;
  const shown = done ? target : from * Math.exp(hermite(gap, slope, u));
  const velocity = done ? 0 : hermiteSlope(gap, slope, u) / duration;
  return { ...glide, shown, velocity, done };
}

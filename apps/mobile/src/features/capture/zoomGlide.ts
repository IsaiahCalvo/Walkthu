// Survey's zoom glide (src/utils/zoomGlide.js, "tween" mode), for the plan's
// zoom buttons, Fit choices and the jump to a Node: 220ms, easing out, in LOG
// scale, so 100% to 200% feels the same as 200% to 400%. A press while a glide
// is still moving starts a new one from what is shown, at the speed it is
// moving (a cubic Hermite in log scale, capped so it never overshoots), so a
// quick second tap reads as one glide going further, never a stop and a jolt.
//
// The view is { scale, x, y } (screen = x + scale * page point). The page
// point that stays put is the one both ends show at the same spot, so the
// plan grows out of that point, as Survey's does about the zoom's centre.
// Pure worklet math: the Reanimated animation in PlanView calls it per frame.

export const ZOOM_GLIDE_MS = 220;
/** The first frame always moves (a frame stamp can come a little early). */
const MIN_STEP_MS = 1000 / 120;
/** Below this log-scale gap the glide is a plain move (no zoom to pivot on). */
const SAME_SCALE = 1e-4;

export type ZoomView = { scale: number; x: number; y: number };
export type ZoomGlide = {
  from: ZoomView;
  to: ZoomView;
  /** Log-scale distance, ln(to.scale / from.scale). */
  gap: number;
  /** Log units per whole glide at the start: 3 * gap is a plain ease out. */
  slope: number;
  duration: number;
};

function hermite(gap: number, slope: number, u: number) {
  "worklet";
  const u2 = u * u, u3 = u2 * u;
  return gap * (3 * u2 - 2 * u3) + slope * (u3 - 2 * u2 + u);
}

function hermiteSlope(gap: number, slope: number, u: number) {
  "worklet";
  return gap * (6 * u - 6 * u * u) + slope * (3 * u * u - 4 * u + 1);
}

function positive(value: number) {
  "worklet";
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * A glide from what is shown (`from`) to `to`. `velocity` is how fast the
 * glide already on screen changes scale, in log units per ms (0 at rest).
 */
export function startZoomGlide(from: ZoomView, to: ZoomView, velocity = 0, duration = ZOOM_GLIDE_MS): ZoomGlide {
  "worklet";
  const gap = Math.log(positive(to.scale) / positive(from.scale));
  let slope = 3 * gap;
  if (velocity !== 0 && gap !== 0) {
    // Keep the speed already shown, but at least half a fresh press's push
    // and at most a fresh ease out's start, which keeps it monotonic.
    const carried = velocity * ZOOM_GLIDE_MS;
    const low = Math.min(1.5 * gap, 3 * gap), high = Math.max(1.5 * gap, 3 * gap);
    slope = Math.min(high, Math.max(low, carried));
  }
  return { from, to, gap, slope, duration: positive(duration) };
}

/** Where the glide is `elapsed` ms in, and how fast its scale is moving. */
export function zoomGlideFrame(glide: ZoomGlide, elapsed: number): { view: ZoomView; velocity: number; done: boolean } {
  "worklet";
  const u = Math.min(1, Math.max(MIN_STEP_MS, elapsed) / glide.duration);
  if (u >= 1) return { view: glide.to, velocity: 0, done: true };
  const { from, to, gap, slope } = glide;
  if (Math.abs(gap) < SAME_SCALE) {
    // No zoom, only a move: a plain ease out.
    const eased = 1 - Math.pow(1 - u, 3);
    return {
      view: { scale: from.scale + (to.scale - from.scale) * eased, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased },
      velocity: 0,
      done: false,
    };
  }
  const scale = positive(from.scale) * Math.exp(hermite(gap, slope, u));
  // The share of the scale change done so far moves x and y the same share,
  // which holds still the page point both ends show at the same spot.
  const share = (scale - from.scale) / (to.scale - from.scale);
  return {
    view: { scale, x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share },
    velocity: hermiteSlope(gap, slope, u) / glide.duration,
    done: false,
  };
}

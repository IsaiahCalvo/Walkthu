import { boundPlan, fitsSideways, MAX_PLAN_ZOOM, planLimits, zoomAt, type PlanNav } from "./planGeometry";

type View = { x: number; y: number; scale: number };
type Size = { width: number; height: number };
type Point = { x: number; y: number };

// Survey src/utils/elasticEdges.js and panMomentum.js. Gesture Handler reports
// points per second. Keep the curves in screen points regardless of page zoom.
const TAU = -1 / Math.log(0.998);
const REST = 0.09;
const RESISTANCE = 0.55;
const OMEGA = 11;

function stretch(distance: number, dimension: number, inverse: boolean) {
  "worklet";
  if (dimension <= 0 || !distance) return 0;
  if (inverse) return distance / (RESISTANCE * Math.max(0.001, 1 - Math.abs(distance) / dimension));
  return distance * RESISTANCE / (1 + Math.abs(distance) * RESISTANCE / dimension);
}

// Undo the display resistance on grab. Reapplying it to an already stretched
// frame would jump toward the edge on re-touch or every two-finger pan event.
export function elasticPlan(view: View, page: PlanNav, box: Size, inverse = false): View {
  "worklet";
  const rest = boundPlan(view, page, box);
  return {
    scale: view.scale,
    // A page that fits sideways never stretches sideways (Survey's
    // VIEWER-PAN-ZOOM-RULES rule 1; resolveGesturePreview's band check).
    x: rest.x + (fitsSideways(view.scale, page, box) ? 0 : stretch(view.x - rest.x, box.width, inverse)),
    y: rest.y + stretch(view.y - rest.y, box.height, inverse),
  };
}

// Survey src/utils/panAxisRules.js. Small sideways finger wobble should
// not drift a near-straight drag. Changing direction unlocks that axis.
export function startRail() {
  "worklet";
  return { x: 0, y: 0, at: -Infinity, axis: "vertical" as "vertical" | "horizontal" | "free" };
}

export function railStep(state: ReturnType<typeof startRail>, dx: number, dy: number, at: number) {
  "worklet";
  const previous = at - state.at > 80 ? startRail() : state;
  const x = previous.x * 0.82 + Math.abs(dx);
  const y = previous.y * 0.82 + Math.abs(dy);
  let axis = previous.axis;
  if (Math.max(x, y) >= 2) {
    if ((axis === "vertical" && x > y * 0.3) || (axis === "horizontal" && y > x * 0.3)) axis = "free";
    if (axis === "free") {
      if (x < y * 0.2) axis = "vertical";
      else if (y < x * 0.2) axis = "horizontal";
    }
  }
  return { x, y, at, axis };
}

// Survey src/utils/elasticEdges.js: zoom past [min, max] gives with
// resistance, levelling off at x1.8 over the max and x0.43 under the min
// (Drawboard-measured ceilings, ELASTIC_ZOOM_OVER_MAX / _UNDER_MIN).
export const ZOOM_OVER_MAX = Math.log(1.8);
export const ZOOM_UNDER_MIN = Math.log(1 / 0.43);
/** Survey's ZOOM_RAW_CAP_FRACTION: the inverse stays shy of the asymptote. */
const RAW_CAP = 0.96;

/** Survey's rubberScale: the scale shown for a pinch that asks for `requested`. */
export function rubberScale(requested: number, min: number, max = MAX_PLAN_ZOOM) {
  "worklet";
  const lo = Math.max(1e-6, Number.isFinite(min) ? min : 1e-6);
  const hi = Math.max(lo, Number.isFinite(max) ? max : lo);
  const s = Number.isFinite(requested) ? requested : 1;
  if (s > hi) return hi * Math.exp(ZOOM_OVER_MAX * Math.tanh(Math.log(s / hi) * RESISTANCE / ZOOM_OVER_MAX));
  if (s < lo && s > 0) return lo * Math.exp(ZOOM_UNDER_MIN * Math.tanh(Math.log(s / lo) * RESISTANCE / ZOOM_UNDER_MIN));
  if (s <= 0) return lo * Math.exp(-ZOOM_UNDER_MIN);
  return s;
}

/** Survey's inverseRubberScale: the pinch scale that shows `shown`. */
export function inverseRubberScale(shown: number, min: number, max = MAX_PLAN_ZOOM) {
  "worklet";
  const lo = Math.max(1e-6, Number.isFinite(min) ? min : 1e-6);
  const hi = Math.max(lo, Number.isFinite(max) ? max : lo);
  const s = Math.max(1e-6, Number.isFinite(shown) ? shown : 1);
  const undo = (value: number, ceiling: number) => {
    "worklet";
    const u = Math.max(-RAW_CAP, Math.min(RAW_CAP, value / ceiling));
    return (ceiling / RESISTANCE) * Math.atanh(u);
  };
  if (s > hi) return hi * Math.exp(undo(Math.log(s / hi), ZOOM_OVER_MAX));
  if (s < lo) return lo * Math.exp(undo(Math.log(s / lo), ZOOM_UNDER_MIN));
  return s;
}

function launchSpeed(speed: number, idleMs: number) {
  "worklet";
  const launch = speed / 1000 * Math.max(0, Math.min(1, (140 - idleMs) / 80));
  if (!Number.isFinite(launch) || launch < 0.3) return 0;
  return Math.min(12, launch * Math.max(1, Math.pow(launch / 0.7, 0.6)));
}

// Solve when the exponential glide hits each edge. The other axis can
// keep gliding while this one springs back at its own impact velocity.
function releaseAxis(start: number, min: number, max: number, viewport: number, speed: number, finger: number, launch: number) {
  "worklet";
  const rest = Math.max(min, Math.min(max, start));
  const offset = start - rest;
  const edge = speed > 0 ? max : min;
  const canGlide = !offset || (max > min && offset * speed < 0 && Math.abs(speed) * TAU * (1 - REST / launch) > Math.abs(offset));
  const cap = viewport * 0.3 * OMEGA * Math.E;
  const slope = RESISTANCE * Math.pow(Math.max(0, 1 - Math.abs(offset) / Math.max(1, viewport)), 2);
  const velocity = canGlide ? 0 : finger * slope;
  const hit = speed && canGlide ? (edge - start) / (speed * TAU) : 1;
  return {
    start, rest, speed: canGlide ? speed : 0, edge,
    hitMs: hit < 1 ? -TAU * Math.log(1 - hit) : Infinity,
    bounce: Math.min(cap, Math.max(-cap, canGlide ? speed * (1 - hit) * 1000 : velocity)),
  };
}

function axisFrame(axis: ReturnType<typeof releaseAxis>, now: number, stop: number) {
  "worklet";
  if (axis.speed && Math.min(now, stop) <= axis.hitMs) {
    const distance = axis.speed * TAU * (1 - Math.exp(-Math.min(now, stop) / TAU));
    return { value: axis.start + distance, done: now >= stop };
  }
  const end = axis.speed ? axis.edge : axis.rest;
  const x = axis.speed ? 0 : axis.start - end;
  const time = (axis.speed ? now - axis.hitMs : now) / 1000;
  const b = axis.bounce + OMEGA * x;
  const decay = Math.exp(-OMEGA * time);
  const offset = (x + b * time) * decay;
  const done = time >= 1.2 || (Math.abs(offset) < 0.2 && Math.abs(b * decay - OMEGA * offset) < 6);
  return { value: done ? end : end + offset, done };
}

/**
 * The settle after a pan, a fling or a pinch: momentum (Survey's
 * panMomentum.js), the edge spring (elasticEdges.js criticallyDampedSpring,
 * omega 11) and, for a pinch let go past a zoom limit, Survey's
 * zoomLimitSpring (decay 14/s in log scale) pivoting on `focal`, the point
 * under the fingers (PdfjsViewerContainer commitGesture: the leftover is
 * drawn as a transform about the committed anchor and eased away).
 */
export function planRelease(start: View, page: PlanNav, box: Size, vx: number, vy: number, idle: number, focal: Point, min = 1,
  max = MAX_PLAN_ZOOM) {
  "worklet";
  const target = boundPlan(start.scale >= min && start.scale <= max ? start : zoomAt(start, focal, start.scale, min, max), page, box);
  if (!Number.isFinite(vx)) vx = 0;
  if (!Number.isFinite(vy)) vy = 0;
  if (fitsSideways(start.scale, page, box)) vx = 0;
  const speed = Math.hypot(vx, vy);
  const launch = launchSpeed(speed, idle);
  const gain = launch ? launch / speed : 0;
  const stop = launch ? -TAU * Math.log(REST / launch) : 0;
  const limits = planLimits(start.scale, page, box);
  const x = releaseAxis(start.x, limits.minX, limits.maxX, box.width, vx * gain, launch ? vx : 0, launch);
  const y = releaseAxis(start.y, limits.minY, limits.maxY, box.height, vy * gain, launch ? vy : 0, launch);
  const anchor = { x: Number.isFinite(focal.x) ? focal.x : box.width / 2, y: Number.isFinite(focal.y) ? focal.y : box.height / 2 };
  return { start, target, x, y, stop, anchor };
}

/** Survey's ELASTIC_ZOOM_SPRING_DECAY. */
export const ZOOM_SPRING_DECAY = 14;

export function planFrame(motion: ReturnType<typeof planRelease>, elapsed: number) {
  "worklet";
  const { start, target, stop, anchor } = motion;
  if (start.scale !== target.scale) {
    // Survey's zoomLimitSpring about the fingers' point: the scale's log and
    // the translation left over both decay by e^(-14t); the point under the
    // fingers holds still while the scale returns.
    const decay = Math.exp(-ZOOM_SPRING_DECAY * elapsed / 1000);
    const z0 = start.scale / target.scale;
    const z = Math.exp(Math.log(z0) * decay);
    const tx = (start.x - (anchor.x + z0 * (target.x - anchor.x))) * decay;
    const ty = (start.y - (anchor.y + z0 * (target.y - anchor.y))) * decay;
    const done = elapsed >= 1200 || (Math.abs(Math.log(z)) < 5e-4 && Math.hypot(tx, ty) < 0.25);
    return {
      view: done ? target : {
        scale: target.scale * z,
        x: anchor.x + z * (target.x - anchor.x) + tx,
        y: anchor.y + z * (target.y - anchor.y) + ty,
      },
      done,
    };
  }
  const x = axisFrame(motion.x, elapsed, stop);
  const y = axisFrame(motion.y, elapsed, stop);
  return { view: { scale: start.scale, x: x.value, y: y.value }, done: x.done && y.done };
}

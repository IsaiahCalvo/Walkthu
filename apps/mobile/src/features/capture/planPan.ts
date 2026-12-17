import { boundPlan, MAX_PLAN_ZOOM, zoomAt } from "./planGeometry";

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
export function elasticPlan(view: View, page: Size, box: Size, inverse = false): View {
  "worklet";
  const rest = boundPlan(view, page, box);
  return {
    scale: view.scale,
    x: rest.x + (page.width * view.scale <= box.width ? 0 : stretch(view.x - rest.x, box.width, inverse)),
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

function elasticScale(scale: number, inverse: boolean, min = 1) {
  "worklet";
  const limit = Math.max(min, Math.min(scale, MAX_PLAN_ZOOM));
  if (scale === limit) return scale;
  const ceiling = scale < min ? Math.log(1 / 0.43) : Math.log(1.8);
  const delta = Math.log(Math.max(1e-6, scale) / limit) / ceiling;
  return limit * Math.exp(ceiling * (inverse
    ? Math.atanh(Math.min(0.96, Math.max(-0.96, delta))) / RESISTANCE
    : Math.tanh(delta * RESISTANCE)));
}

/** `min`: how far out the view zooms (1 = the fitted page; a page column goes further). */
export function pinchPlan(current: View, from: Point, to: Point, ratio: number, page: Size, box: Size, min = 1) {
  "worklet";
  if (!Number.isFinite(ratio) || ratio <= 0 || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return current;
  const raw = elasticPlan(current, page, box, true);
  const scale = elasticScale(elasticScale(current.scale, true, min) * ratio, false, min);
  return elasticPlan({
    scale,
    x: to.x - (from.x - raw.x) * scale / current.scale,
    y: to.y - (from.y - raw.y) * scale / current.scale,
  }, page, box);
}

function launchSpeed(speed: number, idleMs: number) {
  "worklet";
  const launch = speed / 1000 * Math.max(0, Math.min(1, (140 - idleMs) / 80));
  if (!Number.isFinite(launch) || launch < 0.3) return 0;
  return Math.min(12, launch * Math.max(1, Math.pow(launch / 0.7, 0.6)));
}

// Solve when the exponential glide hits each edge. The other axis can
// keep gliding while this one springs back at its own impact velocity.
function releaseAxis(start: number, size: number, viewport: number, speed: number, finger: number, launch: number) {
  "worklet";
  const free = viewport - size;
  const min = free >= 0 ? free / 2 : free;
  const max = free >= 0 ? free / 2 : 0;
  const rest = Math.max(min, Math.min(max, start));
  const offset = start - rest;
  const edge = speed > 0 ? max : min;
  const canGlide = !offset || (free < 0 && offset * speed < 0 && Math.abs(speed) * TAU * (1 - REST / launch) > Math.abs(offset));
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

export function planRelease(start: View, page: Size, box: Size, vx: number, vy: number, idle: number, focal: Point, min = 1) {
  "worklet";
  const target = boundPlan(start.scale >= min && start.scale <= MAX_PLAN_ZOOM ? start : zoomAt(start, focal, start.scale, min), page, box);
  if (!Number.isFinite(vx)) vx = 0;
  if (!Number.isFinite(vy)) vy = 0;
  if (page.width * start.scale <= box.width) vx = 0;
  const speed = Math.hypot(vx, vy);
  const launch = launchSpeed(speed, idle);
  const gain = launch ? launch / speed : 0;
  const stop = launch ? -TAU * Math.log(REST / launch) : 0;
  const x = releaseAxis(start.x, page.width * start.scale, box.width, vx * gain, launch ? vx : 0, launch);
  const y = releaseAxis(start.y, page.height * start.scale, box.height, vy * gain, launch ? vy : 0, launch);
  return { start, target, x, y, stop };
}

export function planFrame(motion: ReturnType<typeof planRelease>, elapsed: number) {
  "worklet";
  const { start, target, stop } = motion;
  if (start.scale !== target.scale) {
    const decay = Math.exp(-14 * elapsed / 1000);
    const log = Math.log(start.scale / target.scale) * decay;
    const dx = (start.x - target.x) * decay, dy = (start.y - target.y) * decay;
    const done = elapsed > 1200 || (Math.abs(log) < 0.0005 && Math.hypot(dx, dy) < 0.25);
    return { view: done ? target : { x: target.x + dx, y: target.y + dy, scale: target.scale * Math.exp(log) }, done };
  }
  const x = axisFrame(motion.x, elapsed, stop);
  const y = axisFrame(motion.y, elapsed, stop);
  return { view: { scale: start.scale, x: x.value, y: y.value }, done: x.done && y.done };
}

import { boundPlan } from "./planGeometry";

const TAU = -1 / Math.log(0.998);
const REST = 0.09;

/** Survey's panMomentum curve. Gesture Handler reports points per second. */
export function planGlide(
  current: { x: number; y: number; scale: number },
  page: { width: number; height: number },
  box: { width: number; height: number },
  velocityX: number, velocityY: number, idleMs: number,
) {
  "worklet";
  const speed = Math.hypot(velocityX, velocityY);
  const launch = speed / 1000 * Math.max(0, Math.min(1, (140 - idleMs) / 80));
  if (!Number.isFinite(launch) || launch < 0.3) return null;
  const boosted = Math.min(12, launch * Math.max(1, Math.pow(launch / 0.7, 0.6)));
  const distance = (boosted - REST) * TAU;
  const target = boundPlan({
    ...current,
    x: current.x + velocityX / speed * distance,
    y: current.y + velocityY / speed * distance,
  }, page, box);
  // Stop sooner near an edge so a short remaining trip still feels like a flick.
  const travel = Math.hypot(target.x - current.x, target.y - current.y);
  if (travel < 1) return null;
  const fraction = Math.min(travel, distance) / (boosted * TAU);
  const duration = -TAU * Math.log(1 - fraction);
  return {
    target,
    duration,
    easing: (t: number) => {
      "worklet";
      return (1 - Math.exp(-t * duration / TAU)) / fraction;
    },
  };
}

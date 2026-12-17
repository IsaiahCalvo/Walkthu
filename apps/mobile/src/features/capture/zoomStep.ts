import { MAX_PLAN_ZOOM } from "./planGeometry";

/**
 * One step of Survey's zoom stepper: 1.25x in or out, as a whole percent,
 * held to `min` (the view's own zoom-out limit; 100 when not given) and 2000%.
 */
export function zoomStep(percent: number, direction: 1 | -1, min = 100) {
  const next = Math.round(percent * Math.pow(1.25, direction));
  return Math.min(MAX_PLAN_ZOOM * 100, Math.max(min, next === percent ? percent + direction : next));
}

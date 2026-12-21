import type { CanvasTouchMotion } from "@walkthrough/shared";
import {
  capBounceVelocity,
  criticallyDampedSpring,
  inverseRubberBand,
  inverseRubberScale,
  rubberBand,
  rubberScale,
  zoomLimitSpring,
} from "@/vendor/survey-viewer/src/utils/elasticEdges";
import {
  createPanMomentumRunner,
  createPanVelocityTracker,
  panEventTime,
  TOUCH_PAN_MOMENTUM,
} from "@/vendor/survey-viewer/src/utils/panMomentum";
import { createAxisSnap, DRAG_AXIS_SNAP } from "@/vendor/survey-viewer/src/utils/panAxisRules";

/**
 * Survey's touch motion, from its own files (vendor/survey-viewer):
 * the rubber band past the zoom limits and the page edges, the springs home
 * the flick and the rails a near-straight drag runs on (KAL-953). The shared
 * touch navigation runs it. Every gesture here is a finger, so the flick is
 * Survey's finger curve (TOUCH_PAN_MOMENTUM: plain iOS like Drawboard's
 * iPhone app, no boost, KAL-964).
 */
export const surveyTouchMotion: CanvasTouchMotion = {
  rubberScale: (raw, min, max) => rubberScale(raw, min, max),
  inverseRubberScale: (shown, min, max) => inverseRubberScale(shown, min, max),
  zoomLimitSpring: (z0, tx0, ty0, t) => zoomLimitSpring(z0, tx0, ty0, t),
  rubberBand: (excess, dimension) => rubberBand(excess, dimension),
  inverseRubberBand: (offset, dimension) => inverseRubberBand(offset, dimension),
  criticallyDampedSpring: (x0, v0, t) => criticallyDampedSpring(x0, v0, t),
  capBounceVelocity: (velocity, dimension) => capBounceVelocity(velocity, dimension),
  createPanVelocityTracker: () => createPanVelocityTracker(TOUCH_PAN_MOMENTUM),
  createPanMomentumRunner: (io) => createPanMomentumRunner({ ...io, config: TOUCH_PAN_MOMENTUM }),
  panEventTime: (event) => panEventTime(event),
  createAxisSnap: () => createAxisSnap(DRAG_AXIS_SNAP),
};

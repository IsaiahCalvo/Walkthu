/**
 * The rules behind SwipeActionsRow: Survey's own utils/swipeActions.js,
 * mirrored (KAL-966), so a row slides, opens and runs its action the same in
 * both apps. A row has at most one action on each side: slide left for
 * Delete, slide right for one everyday action (the list picks it with
 * `lead`). Change the numbers in Survey.
 */
import {
  releaseVelocity as surveyReleaseVelocity,
  splitSwipeSides as surveySplitSwipeSides,
  SWIPE_INTENT_SLOP,
  type SideAction,
  type SwipeSideName,
} from "@/vendor/survey-viewer/src/utils/swipeActions.js";

export {
  canFullSwipe,
  fullSwipeThreshold,
  rubberBand,
  settleSwipe,
  SWIPE_ACTION_WIDTH,
  SWIPE_FULL_HYSTERESIS,
  SWIPE_INTENT_SLOP,
  swipeOffset,
  swipeSide,
} from "@/vendor/survey-viewer/src/utils/swipeActions.js";
export type { SwipeSideName };

export type SwipeIntent = "swipe" | "scroll" | null;

/** Whether a move so far is a swipe, a scroll, or too small to tell. */
export function swipeIntent(dx: number, dy: number): SwipeIntent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_INTENT_SLOP && ay < SWIPE_INTENT_SLOP) return null;
  return ax > ay ? "swipe" : "scroll";
}

/** The one action on each side of a row; `lead` names the left one. */
export function splitSwipeSides<T extends SideAction>(
  actions: readonly T[],
  lead: string | null = null,
): { leading: T[]; trailing: T[] } {
  return surveySplitSwipeSides(lead ? Object.assign([...actions], { lead }) : [...actions]);
}

/** px/s from the last 80ms of the gesture ({ x, t } with t in ms). */
export function releaseVelocity(samples: ReadonlyArray<{ x: number; t: number }>): number {
  return surveyReleaseVelocity(samples.map(({ x, t }) => [t, x] as const));
}

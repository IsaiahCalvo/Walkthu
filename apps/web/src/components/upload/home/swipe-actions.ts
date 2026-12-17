/**
 * The pure rules behind SwipeActionsRow (KAL-932, redone in KAL-907 round 5
 * to match Survey's utils/swipeActions.js value for value): a row has at most
 * one action on each side.
 *   - slide LEFT  -> Delete on the right (danger); a long slide deletes;
 *   - slide RIGHT -> one everyday action on the left (Duplicate, Move, Copy
 *     or Share; the list picks it with `lead`); a long slide runs it.
 * Every other action stays in the row's own menu. No DOM, so tests pin every
 * number.
 */

/** One action's width when the row sits open (Survey's 76px). */
export const SWIPE_ACTION_WIDTH = 76;
/** The finger must move this far, more sideways than up or down, before the
 * row takes the gesture; less, and the list scrolls as usual. */
export const SWIPE_INTENT_SLOP = 8;
/** A flick faster than this (px/s) decides, whatever the distance. */
export const SWIPE_FLING_VELOCITY = 900;
/** How far a release "throws" the row: offset + velocity * this. */
export const SWIPE_PROJECTION_S = 0.1;
/** A full swipe must pass the open action by this much, and 56% of the row. */
export const SWIPE_FULL_EXTRA = 48;
export const SWIPE_FULL_ROW_SHARE = 0.56;
/** Once armed, a full swipe stays armed until the finger comes back this far. */
export const SWIPE_FULL_HYSTERESIS = 20;
/** Which action slides in from the left when a list does not say. */
export const SWIPE_LEAD_ORDER: readonly string[] = ["duplicate", "move", "copy", "share"];

export type SwipeIntent = "swipe" | "scroll" | null;
export type SwipeSideName = "leading" | "trailing";

type SideAction = { key: string; danger?: boolean; reason?: string | null };

/** Whether a move so far is a swipe, a scroll, or too small to tell. */
export function swipeIntent(dx: number, dy: number): SwipeIntent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_INTENT_SLOP && ay < SWIPE_INTENT_SLOP) return null;
  return ax > ay ? "swipe" : "scroll";
}

/** The one action on each side: Delete (the last danger action) on the
 * right; on the left the `lead` action, else the first of the lead order
 * that may run now (a blocked one stays in the row's menu). */
export function splitSwipeSides<T extends SideAction>(actions: readonly T[], lead: string | null = null): { leading: T[]; trailing: T[] } {
  const list = actions.filter(Boolean);
  const trailing = list.filter((action) => action.danger).slice(-1);
  const order = lead ? [lead, ...SWIPE_LEAD_ORDER] : SWIPE_LEAD_ORDER;
  let leading: T[] = [];
  for (const key of order) {
    const hit = list.find((action) => action.key === key && !action.danger && !action.reason);
    if (hit) {
      leading = [hit];
      break;
    }
  }
  return { leading, trailing };
}

/** Which side a row offset shows: right of rest = leading, left = trailing. */
export const swipeSide = (x: number): SwipeSideName | null => (x > 0 ? "leading" : x < 0 ? "trailing" : null);

/** A side can be full-swiped when it has an action that may run. */
export const canFullSwipe = (side: readonly SideAction[]) => side.length > 0 && !side[side.length - 1].reason;

/** Past the edge the row still follows the finger, but less. */
export function rubberBand(overshoot: number, dimension: number): number {
  return (1 - 1 / ((overshoot * 0.55) / dimension + 1)) * dimension;
}

/** How far the row must travel before letting go runs the action. */
export const fullSwipeThreshold = (count: number, rowWidth: number) =>
  Math.max(count * SWIPE_ACTION_WIDTH + SWIPE_FULL_EXTRA, rowWidth * SWIPE_FULL_ROW_SHARE);

/**
 * Where the row sits for a raw drag position `x` (positive = slid right). It
 * follows 1:1 up to the open action (or the whole row when that side can be
 * full-swiped), then rubber-bands; a side with no action does not move.
 */
export function swipeOffset(
  x: number,
  { leading = [], trailing = [], rowWidth = 320 }: { leading?: readonly SideAction[]; trailing?: readonly SideAction[]; rowWidth?: number } = {},
): number {
  const side = swipeSide(x);
  if (!side) return 0;
  const actions = side === "leading" ? leading : trailing;
  if (actions.length === 0) return 0;
  const width = rowWidth || 320;
  const limit = canFullSwipe(actions) ? width : actions.length * SWIPE_ACTION_WIDTH;
  const travel = Math.abs(x);
  return Math.sign(x) * (travel <= limit ? travel : limit + rubberBand(travel - limit, width));
}

/** px/s from the last 80ms of the gesture ({ x, t } with t in ms). */
export function releaseVelocity(samples: ReadonlyArray<{ x: number; t: number }>): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((sample) => last.t - sample.t <= 80) ?? last;
  const dt = (last.t - first.t) / 1000;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

/**
 * What a let-go does: "full" (run that side's action), "open" or "close".
 *   - an armed full swipe, not flicked back hard: full;
 *   - a hard flick past the open action that would carry past the line: full;
 *   - otherwise the throw decides: past half the action opens, else shuts.
 */
export function settleSwipe({ offset, velocity, count, rowWidth, full, armed }: {
  offset: number;
  velocity: number;
  count: number;
  rowWidth: number;
  full: boolean;
  armed: boolean;
}): "full" | "open" | "close" {
  if (!count) return "close";
  const dir = Math.sign(offset) || 1;
  const travel = Math.abs(offset);
  const push = velocity * dir;
  const projected = travel + push * SWIPE_PROJECTION_S;
  const open = count * SWIPE_ACTION_WIDTH;
  if (full && armed && push > -SWIPE_FLING_VELOCITY) return "full";
  if (full && travel > open && push > SWIPE_FLING_VELOCITY && projected > fullSwipeThreshold(count, rowWidth)) return "full";
  return projected > open / 2 ? "open" : "close";
}

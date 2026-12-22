// Walkthru's types for Survey's swipeActions.js (copied byte for byte by scripts/sync-survey-viewer.mjs).
export type SwipeSideName = "leading" | "trailing";
export type SideAction = { key: string; danger?: boolean; reason?: string | null };
export const SWIPE_ACTION_WIDTH: number;
export const SWIPE_INTENT_SLOP: number;
export const SWIPE_FLING_VELOCITY: number;
export const SWIPE_PROJECTION_S: number;
export const SWIPE_FULL_EXTRA: number;
export const SWIPE_FULL_ROW_SHARE: number;
export const SWIPE_FULL_HYSTERESIS: number;
export const SWIPE_LEAD_ORDER: readonly string[];
/** The list may carry `lead`, the action that slides in from the left. */
export function splitSwipeSides<T extends SideAction>(
  actions: T[] & { lead?: string },
): { leading: T[]; trailing: T[] };
export function swipeSide(x: number): SwipeSideName | null;
export function canFullSwipe(side: readonly SideAction[]): boolean;
export function rubberBand(overshoot: number, dimension: number): number;
export function fullSwipeThreshold(count: number, rowWidth: number): number;
export function swipeOffset(
  x: number,
  row?: { leading?: readonly SideAction[]; trailing?: readonly SideAction[]; rowWidth?: number },
): number;
/** Samples are [time in ms, x]. */
export function releaseVelocity(samples: ReadonlyArray<readonly [number, number]>): number;
export function settleSwipe(release: {
  offset: number;
  velocity: number;
  count: number;
  rowWidth: number;
  full: boolean;
  armed: boolean;
}): "full" | "open" | "close";

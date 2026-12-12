/**
 * The pure rules behind SwipeActionsRow (KAL-932), from Survey's
 * utils/swipeActions.js: a finger slides a phone row left to show its
 * actions behind it. No DOM, so tests pin every number.
 */

/** One action's width when the row sits open. Four fit a phone row. */
export const SWIPE_ACTION_WIDTH = 64;
/** The finger must move this far, more sideways than up or down, before the
 * row takes the gesture; less, and the list scrolls as usual. */
export const SWIPE_INTENT_SLOP = 8;
/** A flick faster than this (px/s) decides, whatever the distance. */
export const SWIPE_FLING_VELOCITY = 900;
/** How far a release "throws" the row: offset + velocity * this. */
export const SWIPE_PROJECTION_S = 0.1;

export type SwipeIntent = "swipe" | "scroll" | null;

/** Whether a move so far is a swipe, a scroll, or too small to tell. */
export function swipeIntent(dx: number, dy: number): SwipeIntent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_INTENT_SLOP && ay < SWIPE_INTENT_SLOP) return null;
  return ax > ay ? "swipe" : "scroll";
}

/** Past the open width the row still follows the finger, but less. */
export function rubberBand(overshoot: number, dimension: number): number {
  return (1 - 1 / ((overshoot * 0.55) / dimension + 1)) * dimension;
}

/**
 * Where the row sits for a finger at `dx` from where the gesture started
 * (`start` is 0 for a shut row, -openWidth for an open one). Only left:
 * pulled right it stops at shut.
 */
export function swipeOffset(start: number, dx: number, openWidth: number, rowWidth = 360): number {
  const raw = start + dx;
  if (raw >= 0) return 0;
  if (-raw <= openWidth) return raw;
  return -(openWidth + rubberBand(-raw - openWidth, rowWidth));
}

/** px/s from the last samples of the gesture ({ x, t } with t in ms). */
export function releaseVelocity(samples: ReadonlyArray<{ x: number; t: number }>): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = samples[0];
  for (const sample of samples) {
    if (last.t - sample.t <= 100) {
      first = sample;
      break;
    }
  }
  const dt = last.t - first.t;
  // Under one frame apart the samples say nothing about speed.
  return dt >= 16 ? ((last.x - first.x) / dt) * 1000 : 0;
}

/** Let go: does the row sit open or shut? */
export function settleSwipe(offset: number, velocity: number, openWidth: number): "open" | "shut" {
  if (velocity <= -SWIPE_FLING_VELOCITY) return "open";
  if (velocity >= SWIPE_FLING_VELOCITY) return "shut";
  const thrown = offset + velocity * SWIPE_PROJECTION_S;
  return -thrown > openWidth / 2 ? "open" : "shut";
}

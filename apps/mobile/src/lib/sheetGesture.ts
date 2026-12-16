// The one source of a phone sheet's physics, copied from Survey's
// src/mobile/useMobileSheetMotion.js (and Walkthru web's phone-sheet.tsx,
// which copies the same): the shared Sheet (components/ui.tsx), Settings'
// pull to close and the plan's Pages drawer (capture/sheetMotion.ts, on the
// UI thread) all read these. Plain numbers and functions, so the tests read
// them without React Native. The open and close slides themselves (260ms /
// 220ms on the iOS sheet curve) are SHEET.openMs, closeMs and curve in
// phoneLayout.ts.

/** Nothing starts until the finger has moved this far (SHEET_SLOP_PX). */
export const SHEET_SLOP = 8;
/** Letting go this far below where it rests closes the sheet (SHEET_DISMISS_DY). */
export const SHEET_DISMISS_DY = 82;
/** A flick faster than this, in points per millisecond, closes it too (SHEET_DISMISS_VY). */
export const SHEET_DISMISS_VY = 0.65;
/** A pull upward past rest moves the sheet this fraction of the finger's travel. */
export const SHEET_UP_RESISTANCE = 0.2;
/** The spring back: critically damped at 27 rad/s, so it settles without bouncing. */
export const SHEET_SPRING_OMEGA = 27;
/** Survey keeps the settle between these, whatever the finger's speed. */
export const SHEET_SETTLE_MIN_MS = 140;
export const SHEET_SETTLE_MAX_MS = 420;
/** Survey's close waits this long after the slide before the sheet unmounts. */
export const SHEET_CLOSE_UNMOUNT_PAD_MS = 30;
/** The spring's stiffness and damping for a unit mass: critically damped (damping = 2·ω). */
export const SHEET_SPRING_STIFFNESS = SHEET_SPRING_OMEGA * SHEET_SPRING_OMEGA;
export const SHEET_SPRING_DAMPING = 2 * SHEET_SPRING_OMEGA;
/** A release looks this far ahead (ms of the finger's speed) to pick the nearest height. */
export const SHEET_PROJECT_MS = 180;
/**
 * A close thrown by the finger (SHEET_FLING_*): it starts at slope 3, so
 * 3 · distance / speed leaves the sheet at the speed it was let go with,
 * held to 150–320ms.
 */
export const SHEET_FLING_MIN_MS = 150;
export const SHEET_FLING_MAX_MS = 320;
/** cubic-bezier(0.2, 0.6, 0.35, 1) */
export const SHEET_FLING_CURVE = [0.2, 0.6, 0.35, 1] as const;

/** A thrown close's length: 3 · distance / speed (pt/ms), held to 150–320ms; the longest with no speed. */
export function sheetFlingMs(distance: number, speedPerMs: number): number {
  "worklet";
  const speed = Math.abs(speedPerMs);
  if (!(speed > 0)) return SHEET_FLING_MAX_MS;
  return Math.min(SHEET_FLING_MAX_MS, Math.max(SHEET_FLING_MIN_MS, (3 * Math.max(0, distance)) / speed));
}

/**
 * The close after a pull let go downward (Survey: a fling only when the
 * finger was still moving down): its length, or null for the plain 220ms slide.
 */
export function sheetFlingCloseMs(height: number, vyPerMs: number): number | null {
  if (!(vyPerMs > 0) || !(height > 0)) return null;
  return Math.round(sheetFlingMs(height, Math.max(vyPerMs, 0.5)));
}

/** Where the sheet's top edge sits for a finger that has moved dy (down is positive). */
export function sheetDragOffset(dy: number): number {
  return dy >= 0 ? dy : dy * SHEET_UP_RESISTANCE;
}

/** True once a move is a downward-or-upward drag of the sheet rather than a tap or a sideways swipe. */
export function isSheetDrag(dx: number, dy: number): boolean {
  return Math.abs(dy) > SHEET_SLOP && Math.abs(dy) > Math.abs(dx);
}

/**
 * A drag that starts in the body: only a downward pull, only while the body's
 * list is scrolled to its top and the keyboard is down. Otherwise the list
 * scrolls (and a field keeps its text selection).
 */
export function isBodySheetDrag(dx: number, dy: number, scrollTop: number, keyboardUp: boolean): boolean {
  return !keyboardUp && scrollTop <= 0 && dy > SHEET_SLOP && dy > Math.abs(dx);
}

/** On release: close past 82pt of travel or on a downward flick over 0.65pt/ms; otherwise spring back. */
export function sheetReleaseAction(dy: number, vy: number): "close" | "settle" {
  if (vy >= SHEET_DISMISS_VY) return "close";
  if (vy <= -SHEET_DISMISS_VY) return "settle";
  return dy >= SHEET_DISMISS_DY ? "close" : "settle";
}

/** The scrim's share of its full dim while the sheet is pulled offset points down. */
export function sheetScrimShare(offset: number, height: number): number {
  if (height <= 0) return offset > 0 ? 0 : 1;
  return Math.min(1, Math.max(0, 1 - offset / height));
}

/**
 * React Native's spring for the settle: critically damped (damping = 2·ω for
 * a unit mass), so it lands at rest without a bounce, starting at the
 * finger's speed (Animated wants units per second; PanResponder gives per ms).
 */
export function sheetSpringConfig(vyPerMs: number) {
  return {
    toValue: 0,
    stiffness: SHEET_SPRING_STIFFNESS,
    damping: SHEET_SPRING_DAMPING,
    mass: 1,
    velocity: vyPerMs * 1000,
    overshootClamping: true,
    restDisplacementThreshold: 0.5,
    restSpeedThreshold: 0.5,
  } as const;
}

/**
 * How far below rest the sheet is parked before it opens: all of it, so the
 * first frame shows none of it (never a fixed distance; a tall sheet started
 * 400pt down had its top half on screen at once).
 */
export function sheetParkedOffset(height: number, bottomInset: number): number {
  return Math.max(1, Math.ceil(height + bottomInset + 1));
}

/**
 * Where a sheet's body scrolls so a focused field (at `top`, `height` tall in
 * the body's content) shows above the keyboard with `margin` round it; null
 * when it already shows.
 */
export function revealScrollOffset(top: number, height: number, scrollTop: number, viewport: number, margin = 16): number | null {
  if (viewport <= 0) return null;
  if (top - margin < scrollTop) return Math.max(0, top - margin);
  const bottom = top + height + margin;
  if (bottom > scrollTop + viewport) return Math.max(0, bottom - viewport);
  return null;
}

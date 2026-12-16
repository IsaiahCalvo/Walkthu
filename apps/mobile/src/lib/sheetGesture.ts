// The numbers and decisions behind a phone sheet's drag, copied from Survey's
// src/mobile/useMobileSheetMotion.js (and Walkthru web's phone-sheet.tsx,
// which copies the same). Plain functions, so the tests read them without
// React Native.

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
  const stiffness = SHEET_SPRING_OMEGA * SHEET_SPRING_OMEGA;
  return {
    toValue: 0,
    stiffness,
    damping: 2 * SHEET_SPRING_OMEGA,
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

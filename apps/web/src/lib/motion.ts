/**
 * The JS side of the suite's motion times (docs/suite/SUITE-RULES.md, Motion;
 * the CSS names live in app/globals.css). JS needs the numbers to know how
 * long to keep something on screen while it leaves, and to time a Web
 * Animation. motion.test.ts checks these against globals.css.
 */
export { prefersReducedMotion } from "./drag-motion";

export const MOTION_MS = Object.freeze({
  state: 150,
  menu: 100,
  menuExit: 80,
  dialog: 150,
  dialogExit: 120,
  toast: 150,
  toastExit: 120,
  panel: 200,
  /** A side panel or rail leaves a little faster than it came (Survey's panelExit). */
  panelExit: 150,
  collapse: 300,
  drag: 200,
  /** The menu hover strip glides to the next row (Survey's --motion-glide). */
  glide: 180,
  /** A phone screen opens over Home and goes back (KAL-963, Survey's --motion-screen). */
  screen: 320,
  screenExit: 260,
});

/** Toasts stay up this long (Survey utils/motion.js TOAST_DURATION_MS):
 * news for 3s, a warning or an error for 9s. Hover pauses the clock. */
export const TOAST_DURATION_MS = Object.freeze({
  info: 3000,
  success: 3000,
  warning: 9000,
  error: 9000,
});
export type ToastKind = keyof typeof TOAST_DURATION_MS;

/** The phone sheet's own arc (Survey src/mobile/useMobileSheetMotion.js):
 * it rises on the iOS sheet curve and leaves faster on the same curve. Owner
 * 2026-12-21 (KAL-969): opening matches Drawboard's ~450ms settle. */
export const SHEET_OPEN_MS = 450;
export const SHEET_CLOSE_MS = 220;
export const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
/** A sheet that holds several panels fades its content through on a switch. */
export const SHEET_SWAP_MS = 200;

/** Ease out: cubic-bezier(0.33, 1, 0.68, 1), the curve things arrive on. */
export const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";
/** Ease in: cubic-bezier(0.32, 0, 0.67, 0), the curve things leave on. */
export const EASE_IN = "cubic-bezier(0.32, 0, 0.67, 0)";

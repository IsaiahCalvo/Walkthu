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
  collapse: 300,
  drag: 200,
});

/** Ease out: cubic-bezier(0.33, 1, 0.68, 1), the curve things arrive on. */
export const EASE_OUT = "cubic-bezier(0.33, 1, 0.68, 1)";
/** Ease in: cubic-bezier(0.32, 0, 0.67, 0), the curve things leave on. */
export const EASE_IN = "cubic-bezier(0.32, 0, 0.67, 0)";

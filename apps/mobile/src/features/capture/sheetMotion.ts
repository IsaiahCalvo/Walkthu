// The Pages drawer's physics. The numbers are the one sheet physics in
// lib/sheetGesture.ts (Survey's useMobileSheetMotion.js), shared with the
// Sheet; this file only adds the drawer's two heights and its release rule.
// Pure helpers, so the drawer can run them on the UI thread and the tests
// can read them without React Native.
import { VIEWER } from "@/phoneLayout";
import {
  SHEET_DISMISS_DY,
  SHEET_DISMISS_VY,
  SHEET_FLING_CURVE,
  SHEET_FLING_MAX_MS,
  SHEET_FLING_MIN_MS,
  SHEET_PROJECT_MS,
  SHEET_SLOP,
  SHEET_SPRING_DAMPING,
  SHEET_SPRING_STIFFNESS,
  sheetFlingMs,
} from "@/lib/sheetGesture";

/** lib/sheetGesture.ts's numbers in the units the drawer's gesture reports (px per second). */
export const SHEET_DRAG = {
  /** Nothing moves until the finger has gone this far. */
  slop: SHEET_SLOP,
  /** Past this much travel a pull down closes (or drops a height). */
  dismissDy: SHEET_DISMISS_DY,
  /** A flick at least this fast, in px per second (0.65 px/ms), goes the way it was thrown. */
  dismissVy: SHEET_DISMISS_VY * 1000,
  /** How far ahead a release is projected to pick the nearest height. */
  projectMs: SHEET_PROJECT_MS,
  /** Critically damped spring, omega 27 rad/s. */
  stiffness: SHEET_SPRING_STIFFNESS,
  damping: SHEET_SPRING_DAMPING,
  /** The thrown close: 3 * distance / speed, held to this range. */
  closeMinMs: SHEET_FLING_MIN_MS,
  closeMaxMs: SHEET_FLING_MAX_MS,
  /** cubic-bezier(0.2, 0.6, 0.35, 1) */
  closeCurve: SHEET_FLING_CURVE,
  /** The dim fades in on --motion-dialog. */
  scrimInMs: 150,
} as const;

/** The dock's full height: a 36pt band, then the larger of 10pt or the home bar. */
export function dockHeight(bottomInset: number) {
  return VIEWER.dockBar + Math.max(VIEWER.dockMinInset, bottomInset);
}

/**
 * The Pages drawer's two heights. It stands on the dock; Full is the screen
 * below the top bar less 18pt, Standard is Survey's 448 (or Full if smaller).
 */
export function drawerHeights(windowHeight: number, top: number, bottom: number) {
  const inset = dockHeight(bottom);
  const full = Math.max(0, windowHeight - top - 18 - inset);
  return { inset, standard: Math.min(448, full), full };
}

export type DrawerStop = "standard" | "full" | "closed";

/**
 * Where a released drag goes. `height` is how much of the drawer shows at
 * release, `velocity` is px per second, positive downward.
 * - From Full, a pull down drops to Standard; closing needs a second swipe.
 * - From Standard, a pull down past 82pt or a firm flick down closes.
 * - Otherwise the nearest height to where the release would carry it wins,
 *   and a firm flick always goes the way it was thrown.
 */
export function drawerRelease(input: {
  from: "standard" | "full"; height: number; travel: number; velocity: number;
  standard: number; full: number;
}): DrawerStop {
  "worklet";
  const { from, height, travel, velocity, standard, full } = input;
  const firmDown = velocity >= SHEET_DRAG.dismissVy;
  const firmUp = velocity <= -SHEET_DRAG.dismissVy;
  if (from === "standard" && (travel > SHEET_DRAG.dismissDy || firmDown) && height <= standard + 1) return "closed";
  if (firmUp) return "full";
  if (firmDown) return from === "full" ? "standard" : "closed";
  const projected = height - velocity * SHEET_DRAG.projectMs / 1000;
  if (from === "full" && projected < standard) return "standard";
  return Math.abs(projected - full) < Math.abs(projected - standard) ? "full" : "standard";
}

/** Survey's close time from the finger's speed (px per second): 3 * distance / velocity, held to 150-320ms. */
export function closeDuration(remaining: number, velocity: number) {
  "worklet";
  return sheetFlingMs(remaining, velocity / 1000);
}

/**
 * Whether a drag that just started moves the Pages drawer rather than its
 * list (Survey: the list scrolls at both stops). The grip and the tabs above
 * the list always move the panel; on the list, only a pull down with the list
 * already at its top does.
 */
export function drawerTakesDrag(y: number, listTop: number, scrollY: number, travel: number) {
  "worklet";
  return y < listTop || (scrollY <= 0 && travel > 0);
}

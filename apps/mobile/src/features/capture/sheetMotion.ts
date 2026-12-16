// Survey's phone sheet physics (src/mobile/useMobileSheetMotion.js), as plain
// numbers and pure helpers so the Pages drawer can use them on the UI thread
// and the tests can read them without React Native.
import { VIEWER } from "@/phoneLayout";

export const SHEET_DRAG = {
  /** Nothing moves until the finger has gone this far. */
  slop: 8,
  /** Past this much travel a pull down closes (or drops a height). */
  dismissDy: 82,
  /** A flick at least this fast, in px per second (Survey: 0.65 px/ms), goes the way it was thrown. */
  dismissVy: 650,
  /** How far ahead a release is projected to pick the nearest height. */
  projectMs: 180,
  /** Critically damped spring, omega 27 rad/s. */
  stiffness: 729,
  damping: 54,
  /** The close glide: 3 * distance / speed, held to this range. */
  closeMinMs: 150,
  closeMaxMs: 320,
  /** cubic-bezier(0.2, 0.6, 0.35, 1) */
  closeCurve: [0.2, 0.6, 0.35, 1] as const,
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

/** Survey's close time from the finger's speed: 3 * distance / velocity, held to 150-320ms. */
export function closeDuration(remaining: number, velocity: number) {
  "worklet";
  const speed = Math.abs(velocity) / 1000;
  if (!(speed > 0)) return SHEET_DRAG.closeMaxMs;
  return Math.min(SHEET_DRAG.closeMaxMs, Math.max(SHEET_DRAG.closeMinMs, (3 * Math.max(0, remaining)) / speed));
}

import type { ZoomTarget } from "./planGeometry";

export type FitChoice = Exclude<ZoomTarget, number>;

/** Survey's phone View card is min(264, screen - 16) wide (ViewStripMenu.css). */
export function viewCardWidth(screenWidth: number) {
  return Math.min(264, screenWidth - 16);
}

/** The word under "Fit": the fit in use, or Custom after a pinch or a step. */
export function fitWord(fit: FitChoice | null) {
  return fit === "page" ? "Page" : fit === "width" ? "Width" : fit === "height" ? "Height" : "Custom";
}

/**
 * Where Survey's "Marks hidden" notice stands, in points above the plan's
 * foot: 8 clear of the dock, or 8 clear of the pinned row (44pt pins in a
 * 4pt frame) when that row shows at `pinnedRowBottom`.
 */
export function marksHiddenBottom(pinnedRowBottom: number | null) {
  return pinnedRowBottom === null ? 8 : pinnedRowBottom + 52 + 8;
}

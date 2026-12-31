// How long a dash is drawn, and with which ends (KAL-995). The runs, and how
// they grow with the line so a thick dashed line still shows its gaps, are
// Survey's own code. Drawing only: a mark saves its line style and width,
// never these numbers.
import { dashForLineStyle, dashGrowth, growDash } from "../vendor/survey-viewer/src/utils/lineStyleOptions.js";

export type DashStyle = "dashed" | "dotted" | "longDash" | "dashDot";

/** A mark's width is in page pixels, 96 to the inch. */
const PAGE_PX_PER_PT = 4 / 3;

/**
 * The dash runs to draw `style` with, or none for a solid or cloud line.
 * `strokeWidth` and the runs are in the same unit, `unitsPerPt` of them to a point.
 */
export const lineDash = (style: string | undefined, strokeWidth: number, unitsPerPt = 1): number[] =>
  (growDash(dashForLineStyle(style), strokeWidth / unitsPerPt) ?? []).map((run) => run * unitsPerPt);

/**
 * The runs a PDF's border entry (/BS /D) names. Another app draws them with its
 * own flat ends, so dots are told as short dashes: a run of no length shows nothing.
 */
export const describedDash = (style: string | undefined, strokeWidth: number, unitsPerPt = 1): number[] => {
  const width = strokeWidth / unitsPerPt;
  return (dashForLineStyle(style) ?? []).map((run) => run * dashGrowth(width) * unitsPerPt);
};

/** The same runs for a mark drawn in page pixels. */
export const lineDashPx = (style: string | undefined, widthPx: number) =>
  lineDash(style, widthPx, PAGE_PX_PER_PT);

/**
 * The ends a dash is drawn with, as Survey: flat round a closed shape or a
 * text box, round on a line. A solid line keeps its round ends, and a dot is
 * all end: it is round everywhere.
 */
export const dashCap = (style: string | undefined, closed: boolean): "butt" | "round" =>
  closed && style !== "dotted" && dashForLineStyle(style) ? "butt" : "round";

export const isClosedShape = (kind: string | undefined): boolean =>
  kind === "rect" || kind === "ellipse" || kind === "polygon";

/** Long dash and Dash-dot are told from any other dash by the ratio of their runs, at any width. */
export function dashStyleOf(dash: readonly number[]): DashStyle {
  for (const style of ["longDash", "dashDot"] as const) {
    const runs = dashForLineStyle(style)!;
    const growth = (dash[0] ?? 0) / runs[0]!;
    if (growth > 0 && runs.length === dash.length
      && runs.every((run, i) => Math.abs(run * growth - dash[i]!) < 0.02 * growth)) return style;
  }
  return dash.length > 1 && dash[0]! < dash[1]! ? "dotted" : "dashed";
}

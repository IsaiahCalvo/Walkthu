// Survey's dashed line styles (Survey src/utils/lineStyleOptions.js): the runs
// a line up to 2 pt wide takes, in points. They grow with a wider line, so a
// thick dashed line still shows its gaps (KAL-995). Drawing only: a mark saves
// its line style and width, never these numbers.
const LINE_DASHES = {
  dashed: [6, 4],
  dotted: [2, 4],
  longDash: [13, 6],
  dashDot: [11, 4, 2, 4],
} as const;

export type DashStyle = keyof typeof LINE_DASHES;

const DASH_BASE_WIDTH_PT = 2;
/** A mark's width is in page pixels, 96 to the inch. */
const PAGE_PX_PER_PT = 4 / 3;

const isDashStyle = (style: string | undefined): style is DashStyle =>
  style !== undefined && Object.prototype.hasOwnProperty.call(LINE_DASHES, style);

/**
 * The dash runs to draw `style` with, or none for a solid or cloud line.
 * `strokeWidth` and the runs are in the same unit, `unitsPerPt` of them to a point.
 */
export function lineDash(style: string | undefined, strokeWidth: number, unitsPerPt = 1): number[] {
  if (!isDashStyle(style)) return [];
  const growth = Math.max(1, strokeWidth / unitsPerPt / DASH_BASE_WIDTH_PT);
  return LINE_DASHES[style].map((run) => run * unitsPerPt * growth);
}

/** The same runs for a mark drawn in page pixels. */
export const lineDashPx = (style: string | undefined, widthPx: number) =>
  lineDash(style, widthPx, PAGE_PX_PER_PT);

/**
 * The ends a dash is drawn with, as Survey: flat round a closed shape or a
 * text box, round on a line. A solid line keeps its round ends.
 */
export const dashCap = (style: string | undefined, closed: boolean): "butt" | "round" =>
  closed && isDashStyle(style) ? "butt" : "round";

export const isClosedShape = (kind: string | undefined): boolean =>
  kind === "rect" || kind === "ellipse" || kind === "polygon";

/** Long dash and Dash-dot are told from any other dash by the ratio of their runs, at any width. */
export function dashStyleOf(dash: readonly number[]): DashStyle {
  for (const style of ["longDash", "dashDot"] as const) {
    const runs = LINE_DASHES[style];
    const growth = (dash[0] ?? 0) / runs[0];
    if (growth > 0 && runs.length === dash.length
      && runs.every((run, i) => Math.abs(run * growth - dash[i]!) < 0.02 * growth)) return style;
  }
  return dash.length > 1 && dash[0]! < dash[1]! ? "dotted" : "dashed";
}

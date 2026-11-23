// The values, order and page-unit patterns come from Survey's lineStyleOptions.js.
export const importedLineLabels = {
  solid: "Solid",
  dashed: "Dashed",
  dotted: "Dotted",
  longDash: "Long dash",
  dashDot: "Dash-dot",
  cloud: "Cloud",
} as const;

export type ImportedLineStyle = keyof typeof importedLineLabels;
export const importedLineStyles = Object.keys(importedLineLabels) as ImportedLineStyle[];

const surveyDashes = {
  longDash: [13, 6],
  dashDot: [11, 4, 2, 4],
} as const;

export function importedDashArray(style: ImportedLineStyle, strokeWidth: number, pageScale = 1) {
  if (style === "longDash" || style === "dashDot") return surveyDashes[style].map(run => run * pageScale);
  // Preserve the width-relative patterns used in saved Walkthru drawings.
  if (style === "dashed") return [strokeWidth * 4, strokeWidth * 2.5];
  if (style === "dotted") return [strokeWidth, strokeWidth * 2.5];
  return [];
}

export function importedStyleForDash(dash: readonly number[]): ImportedLineStyle {
  for (const style of ["longDash", "dashDot"] as const) {
    const runs = surveyDashes[style];
    if (runs.length === dash.length && runs.every((run, i) => run === dash[i])) return style;
  }
  if (!dash.length) return "solid";
  return dash.length > 1 && dash[0]! < dash[1]! ? "dotted" : "dashed";
}

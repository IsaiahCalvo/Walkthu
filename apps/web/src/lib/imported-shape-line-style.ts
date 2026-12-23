import { dashStyleOf, lineDash } from "./line-dash";

// The values and their order come from Survey's lineStyleOptions.js.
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

/** `strokeWidth` and the runs are in the caller's unit, `pageScale` of them to a point. */
export const importedDashArray = (style: ImportedLineStyle, strokeWidth: number, pageScale = 1) =>
  lineDash(style, strokeWidth, pageScale);

export const importedStyleForDash = (dash: readonly number[]): ImportedLineStyle =>
  dash.length ? dashStyleOf(dash) : "solid";

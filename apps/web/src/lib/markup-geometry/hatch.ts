// Hatch fill (Nightly, flag "hatch-fill"), after Survey's utils/hatchFill.js:
// a rectangle, ellipse or polygon can carry a line pattern inside it, over
// its fill colour, drawn in the shape's border colour. Stored as
// shape.hatch = pattern id.
//
// This file names the patterns; hatch-lines.ts works out where their lines go.

export const HATCH_PATTERNS = [
  { id: "diagonal", label: "Diagonal lines" },
  { id: "back-diagonal", label: "Back diagonal lines" },
  { id: "crosshatch", label: "Crosshatch" },
  { id: "horizontal", label: "Horizontal lines" },
  { id: "vertical", label: "Vertical lines" },
  { id: "grid", label: "Grid" },
] as const;

export type HatchPattern = (typeof HATCH_PATTERNS)[number]["id"];

export const HATCH_PATTERN_IDS: readonly HatchPattern[] = HATCH_PATTERNS.map((p) => p.id);
/** Shapes that can hold a hatch. */
export const HATCH_SHAPE_KINDS = ["rect", "ellipse", "polygon"] as const;
/** Page points between lines, near enough to come out even, and the line width in page points. */
export const HATCH_SPACING_PT = 6;
export const HATCH_LINE_WIDTH_PT = 0.75;

export function isHatchPattern(value: unknown): value is HatchPattern {
  return typeof value === "string" && (HATCH_PATTERN_IDS as readonly string[]).includes(value);
}

export function canHoldHatch(kind: string | undefined): boolean {
  return (HATCH_SHAPE_KINDS as readonly string[]).includes(kind ?? "");
}

// Nightly "suite-match": which marks get an opacity pill, and what it writes,
// as Survey has it (Survey: src/utils/suiteOpacity.js suiteOpacityPills).
// Pure rules, so they are unit tested apart from the bars.

/** Line and Arrow get one Opacity pill: the stroke's opacity. */
export const LINE_OPACITY_TOOLS: ReadonlySet<string> = new Set(["shape-line", "shape-arrow"]);

/**
 * Tools whose armed opacity pill sets the stroke opacity a new mark is drawn
 * with: Line and Arrow (Opacity). Survey draws them at the opacity the pill
 * shows (buildLineCommitJSON).
 */
export const DRAWN_OPACITY_TOOLS: ReadonlySet<string> = new Set([...LINE_OPACITY_TOOLS]);

/** A picked plain line or arrow (not a polyline, not a measurement). */
export function isPickedLine(selection: { shapeKind?: string; measure?: boolean; textKind?: string }): boolean {
  return (
    (selection.shapeKind === "line" || selection.shapeKind === "arrow") &&
    !selection.measure &&
    !selection.textKind
  );
}

/**
 * The stroke opacity a newly drawn mark takes from its tool's style, or the
 * mark unchanged: only with the flag, only for DRAWN_OPACITY_TOOLS, and only
 * for an opacity the save accepts (0.05-1). Flag off, every mark is drawn as
 * before (at 100%).
 */
export function withDrawnOpacity<T extends { opacity: number }>(
  stroke: T,
  tool: string,
  opacity: number | undefined,
  suiteMatch: boolean,
): T {
  if (!suiteMatch || !DRAWN_OPACITY_TOOLS.has(tool)) return stroke;
  if (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < 0.05 || opacity > 1) return stroke;
  return stroke.opacity === opacity ? stroke : { ...stroke, opacity };
}

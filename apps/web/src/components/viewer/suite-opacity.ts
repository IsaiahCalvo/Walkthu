import type { AnnotationRecord } from "@/lib/walkthroughs";

// Nightly "suite-match": which marks get an opacity pill, and what it writes,
// as Survey has it (Survey: src/utils/suiteOpacity.js suiteOpacityPills).
// Pure rules, so they are unit tested apart from the bars.

/** Survey's line and border go down to 0%: a filled shape with no border. */
export const MIN_STROKE_OPACITY = 0;

export type OpacityChannel = "opacity" | "fillOpacity";

export function strokeWithOpacity(
  stroke: AnnotationRecord["stroke"],
  channel: OpacityChannel,
  value: number,
): AnnotationRecord["stroke"] {
  if (stroke.locked || stroke.image || stroke.counter || stroke.text || stroke.textMarkup) return stroke;
  // A measured line has no opacity pill; an area or a perimeter has, as in Survey.
  if (stroke.measure && stroke.shape?.kind !== "polygon") return stroke;
  if (channel === "opacity") return stroke.opacity === value ? stroke : { ...stroke, opacity: value };
  if (!stroke.shape?.fillColor || !isVisiblePaint(stroke.shape.fillColor) || (stroke.shape.fillOpacity ?? 1) === value) return stroke;
  return { ...stroke, shape: { ...stroke.shape, fillOpacity: value } };
}

/** Line, Arrow and Polyline get one Opacity pill: the stroke's opacity. */
export const LINE_OPACITY_TOOLS: ReadonlySet<string> = new Set(["shape-line", "shape-arrow", "shape-polyline"]);

/**
 * Tools whose armed opacity pill sets the stroke opacity a new mark is drawn
 * with: Line, Arrow and Polyline (Opacity), and the shapes (Border opacity). Survey
 * draws these at the opacity the pill shows (buildLineCommitJSON,
 * buildBoundaryShapeCommitJSON, buildPolyShapeCommitJSON).
 */
export const DRAWN_OPACITY_TOOLS: ReadonlySet<string> = new Set([
  ...LINE_OPACITY_TOOLS,
  "shape-rect",
  "shape-ellipse",
  "shape-polygon",
  "shape-cloud",
  "measure-area",
  "measure-perimeter",
  "measure-wall-area",
  "measure-volume",
]);

/** A picked plain line, arrow or polyline (not a measurement). */
export function isPickedLine(selection: { shapeKind?: string; measure?: boolean; textKind?: string }): boolean {
  return (
    (selection.shapeKind === "line" || selection.shapeKind === "arrow" || selection.shapeKind === "polyline") &&
    !selection.measure &&
    !selection.textKind
  );
}

function isVisiblePaint(value: string | undefined | null): boolean {
  if (value == null) return false;
  const text = String(value).trim().toLowerCase();
  return (
    text !== "" &&
    text !== "none" &&
    text !== "transparent" &&
    text !== "rgba(0,0,0,0)" &&
    text !== "rgba(0, 0, 0, 0)"
  );
}

/** A fill with a saved colour can be restored even at 0%. */
export function showsFillOpacity(fillColor: string | undefined | null, fillOpacity: number): boolean {
  return isVisiblePaint(fillColor) && Number.isFinite(fillOpacity);
}

/**
 * The stroke opacity a newly drawn mark takes from its tool's style, or the
 * mark unchanged: only with the flag, only for DRAWN_OPACITY_TOOLS, and only
 * for an opacity the save accepts (0-1). Flag off, every mark is drawn as
 * before (at 100%).
 */
export function withDrawnOpacity<T extends { opacity: number }>(
  stroke: T,
  tool: string,
  opacity: number | undefined,
  suiteMatch: boolean,
): T {
  if (!suiteMatch || !DRAWN_OPACITY_TOOLS.has(tool)) return stroke;
  if (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < MIN_STROKE_OPACITY || opacity > 1) return stroke;
  return stroke.opacity === opacity ? stroke : { ...stroke, opacity };
}

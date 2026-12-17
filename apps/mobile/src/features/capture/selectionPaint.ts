import { editedStroke, markFields } from "./markFields";
import type { MarkStroke, PlanMark } from "./marks";
import type { Ending, PaintTool, ToolPaint } from "./toolPaint";

/** The drawing tool a mark looks like, so its strip and settings sheet are that tool's (Survey's contextTool). */
export function markTool(mark: Pick<PlanMark, "kind" | "stroke">): PaintTool {
  const { stroke } = mark;
  if (stroke.text) return stroke.text.kind;
  // A measurement keeps its own ends; it takes a colour and a width only.
  if (stroke.measure) return "pen";
  const kind = stroke.shape?.kind;
  if (kind === "rect") return stroke.lineStyle === "cloud" ? "cloud" : "rectangle";
  if (kind === "ellipse" || kind === "polygon" || kind === "polyline" || kind === "line" || kind === "arrow") return kind;
  return mark.kind === "highlighter" ? "highlighter" : "pen";
}

/**
 * Survey's strip with a mark selected ("the strip is that mark's",
 * MobilePdfViewerChrome): the selected mark's paint in the same shape a
 * drawing tool's paint has, so the strip and the "…" settings sheet show it
 * with the same controls and write it back live. `tool` is the tool the mark
 * looks like. A plain text box has a colour and a font size only; a callout
 * whose frame has no border has no width.
 */
export function selectionPaint(mark: Pick<PlanMark, "kind" | "stroke">): { tool: PaintTool; paint: ToolPaint } | null {
  const fields = markFields(mark.stroke);
  if (!fields.color) return null;
  let tool = markTool(mark);
  if (tool === "callout" && fields.width === undefined) tool = "text";
  const paint: ToolPaint = { color: fields.color, widthPx: fields.width ?? 0 };
  if (fields.opacity !== undefined) paint.opacity = fields.opacity;
  if (fields.fontSizePx !== undefined) paint.fontSizePx = fields.fontSizePx;
  if (fields.lineStyle && fields.lineStyle !== "cloud") paint.lineStyle = fields.lineStyle;
  if (fields.fillColor !== undefined && fields.fillColor !== "none") {
    paint.fillColor = fields.fillColor;
    paint.fillOpacity = fields.fillOpacity;
  }
  if (fields.end !== undefined) paint.head = fields.end as Ending;
  if (fields.start !== undefined) paint.startHead = fields.start as Ending;
  if (fields.borderColor !== undefined) paint.borderColor = fields.borderColor;
  if (fields.textStyle) paint.textStyle = fields.textStyle;
  return { tool, paint };
}

/** The selected mark with a strip or sheet change applied, or null when nothing changed or the change is not allowed. */
export function paintedStroke(stroke: MarkStroke, paint: ToolPaint): MarkStroke | null {
  const fields = markFields(stroke);
  return editedStroke(stroke, {
    ...fields,
    color: paint.color,
    ...(fields.width !== undefined && { width: paint.widthPx }),
    ...(fields.opacity !== undefined && paint.opacity !== undefined && { opacity: paint.opacity }),
    ...(fields.fontSizePx !== undefined && paint.fontSizePx !== undefined && { fontSizePx: paint.fontSizePx }),
    ...(fields.lineStyle !== undefined && fields.lineStyle !== "cloud" && { lineStyle: paint.lineStyle ?? "solid" }),
    ...(fields.fillColor !== undefined && {
      fillColor: paint.fillColor ?? "none",
      fillOpacity: paint.fillColor ? paint.fillOpacity ?? 1 : fields.fillOpacity,
    }),
    ...(fields.end !== undefined && paint.head !== undefined && { end: paint.head }),
    ...(fields.start !== undefined && { start: paint.startHead ?? "none" }),
    ...(fields.borderColor !== undefined && paint.borderColor !== undefined && { borderColor: paint.borderColor }),
    ...(stroke.text && { textStyle: paint.textStyle }),
  });
}

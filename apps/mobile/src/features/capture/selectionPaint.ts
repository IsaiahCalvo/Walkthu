import { editedStroke, markFields } from "./MarkEditFields";
import type { MarkStroke, PlanMark } from "./marks";
import type { PaintTool, ToolPaint } from "./toolPaint";

/**
 * Survey's strip with a mark selected ("the strip is that mark's",
 * MobilePdfViewerChrome): the selected mark's colour, size and opacity, in
 * the same controls a drawing tool shows. `tool` picks which of them show:
 * text has a font size only, a callout a font size and its border width.
 */
export function selectionPaint(mark: Pick<PlanMark, "kind" | "stroke">): { tool: PaintTool; paint: ToolPaint } | null {
  const fields = markFields(mark.stroke);
  if (!fields.color) return null;
  const text = mark.stroke.text?.kind;
  const tool: PaintTool = text === "callout" && fields.width === undefined ? "text"
    : text ?? (mark.kind === "highlighter" ? "highlighter" : "pen");
  return {
    tool,
    paint: {
      color: fields.color,
      widthPx: fields.width ?? 0,
      ...(fields.opacity !== undefined && { opacity: fields.opacity }),
      ...(fields.fontSizePx !== undefined && { fontSizePx: fields.fontSizePx }),
    },
  };
}

/** The selected mark with a strip change applied, or null when nothing changed or the change is not allowed. */
export function paintedStroke(stroke: MarkStroke, paint: ToolPaint): MarkStroke | null {
  const fields = markFields(stroke);
  return editedStroke(stroke, {
    ...fields,
    color: paint.color,
    ...(fields.width !== undefined && { width: paint.widthPx }),
    ...(fields.opacity !== undefined && paint.opacity !== undefined && { opacity: paint.opacity }),
    ...(fields.fontSizePx !== undefined && paint.fontSizePx !== undefined && { fontSizePx: paint.fontSizePx }),
  });
}

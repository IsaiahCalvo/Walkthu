import { editedStroke, markFields } from "./markFields";
import type { MarkStroke, PlanMark } from "./marks";
import { textFrameWidthPx, type Ending, type PaintTool, type ToolPaint } from "./toolPaint";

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
export function selectionPaint(
  mark: Pick<PlanMark, "kind" | "stroke">,
  options: { textFrame?: boolean } = {},
): { tool: PaintTool; paint: ToolPaint } | null {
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
  if (options.textFrame && tool === "text" && mark.stroke.text?.kind === "text") Object.assign(paint, textBoxFrame(mark.stroke));
  return { tool, paint };
}

/**
 * A text box's frame on the plan engine, in the strip's terms (the same keys
 * bridgeStylesOf writes for the Text tool): `borderColor`, its width and line
 * style when it has a border, and `fillColor` when it has a fill.
 */
function textBoxFrame(stroke: MarkStroke): Partial<ToolPaint> {
  const format = stroke.text?.format;
  const frame: Partial<ToolPaint> = {};
  if (format?.borderColor) {
    frame.borderColor = format.borderColor;
    frame.widthPx = typeof format.borderWidth === "number" && format.borderWidth > 0 ? format.borderWidth : 1;
    const style = format.lineStyle;
    if (style && style !== "solid" && style !== "cloud") frame.lineStyle = style;
  }
  if (format?.fillColor && format.fillColor !== "transparent") frame.fillColor = format.fillColor;
  return frame;
}

/** A plain text box with its frame set from the strip's paint, or null when the frame is unchanged. */
function reframedTextBox(stroke: MarkStroke, paint: ToolPaint): MarkStroke | null {
  if (stroke.text?.kind !== "text") return null;
  const before = textBoxFrame(stroke);
  const format: Record<string, unknown> = { ...stroke.text.format };
  delete format.borderColor;
  delete format.borderWidth;
  delete format.lineStyle;
  delete format.fillColor;
  delete format.fillOpacity;
  if (paint.borderColor) {
    format.borderColor = paint.borderColor;
    format.borderWidth = textFrameWidthPx(paint);
    if (paint.lineStyle && paint.lineStyle !== "solid") format.lineStyle = paint.lineStyle;
  }
  if (paint.fillColor) format.fillColor = paint.fillColor;
  const after = textBoxFrame({ ...stroke, text: { ...stroke.text, format: format as NonNullable<MarkStroke["text"]>["format"] } });
  if (JSON.stringify(before) === JSON.stringify(after)) return null;
  const text = { ...stroke.text };
  if (Object.keys(format).length) text.format = format as NonNullable<MarkStroke["text"]>["format"];
  else delete text.format;
  return { ...stroke, text };
}

/** The selected mark with a strip or sheet change applied, or null when nothing changed or the change is not allowed. */
export function paintedStroke(stroke: MarkStroke, paint: ToolPaint, options: { textFrame?: boolean } = {}): MarkStroke | null {
  if (options.textFrame && stroke.text?.kind === "text") {
    const worded = paintedWords(stroke, paint);
    const framed = reframedTextBox(worded ?? stroke, paint);
    return framed ?? worded;
  }
  return paintedWords(stroke, paint);
}

function paintedWords(stroke: MarkStroke, paint: ToolPaint): MarkStroke | null {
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

/**
 * What one strip or sheet change set: the keys of `next` that differ from the
 * paint the control was showing. A key set to undefined was cleared (a fill
 * set to None). Applying only these to the newest version of the mark keeps
 * an earlier change that has not landed yet from being undone by this one.
 */
export function paintChange(shown: ToolPaint, next: ToolPaint): Partial<ToolPaint> {
  const keys = new Set([...Object.keys(shown), ...Object.keys(next)] as (keyof ToolPaint)[]);
  const change: Partial<ToolPaint> = {};
  for (const key of keys) {
    if (JSON.stringify(shown[key]) !== JSON.stringify(next[key])) {
      (change as Record<string, unknown>)[key] = next[key];
    }
  }
  return change;
}

/** The newest version of a mark with one change applied, or null when it changes nothing. */
export function repaintedStroke(
  mark: Pick<PlanMark, "kind" | "stroke">,
  change: Partial<ToolPaint>,
  options: { textFrame?: boolean } = {},
): MarkStroke | null {
  if (!Object.keys(change).length) return null;
  const now = selectionPaint(mark, options);
  if (!now) return null;
  return paintedStroke(mark.stroke, { ...now.paint, ...change }, options);
}

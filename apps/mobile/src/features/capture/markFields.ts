import { calloutFrame, type MarkStroke } from "./marks";
import { fillable, patterns, points } from "./toolPaint";
import { sameTextStyle, textStyleOf, withTextStyle } from "./textStyle";

// The pure half of a mark's settings: what a mark holds (markFields) and the
// stroke a change makes (editedStroke). The phone edits these live, from the
// strip and the "<Tool>" settings sheet, as Survey does.

export function markFields(stroke: MarkStroke) {
  const frame = calloutFrame(stroke);
  const plain = stroke.text?.kind === "text";
  const line = !stroke.measure && stroke.shape && !fillable(stroke.shape) ? stroke.shape : undefined;
  const shape = !stroke.measure && fillable(stroke.shape) ? stroke.shape : undefined;
  const format = frame ? stroke.text?.format : undefined;
  return {
    text: stroke.text?.value,
    fontSizePx: stroke.text?.fontSizePx,
    /** The words' font, B I U S and alignment (text box and callout). */
    textStyle: stroke.text ? textStyleOf(stroke.text.format) : undefined,
    color: stroke.color,
    start: line ? line.startArrowheadStyle ?? "none" : undefined,
    end: line ? line.arrowheadStyle ?? "none" : undefined,
    // A callout's frame is filled white at 92% until a fill is chosen (calloutFrame).
    fillColor: shape ? shape.fillColor ?? "none" : frame ? format?.fillColor ?? "#ffffff" : undefined,
    fillOpacity: shape ? shape.fillOpacity ?? 1 : frame ? format?.fillOpacity ?? (format?.fillColor ? 1 : 0.92) : undefined,
    borderColor: frame ? format?.borderColor ?? stroke.color : undefined,
    lineStyle: plain ? undefined : frame ? (frame.border ? stroke.text?.format?.lineStyle ?? "solid" : undefined) : stroke.lineStyle ?? "solid",
    width: plain ? undefined : frame ? frame.border?.width : stroke.widthPx,
    opacity: plain ? undefined : frame ? frame.border?.opacity : stroke.opacity,
  };
}
type Fields = ReturnType<typeof markFields>;
const pt = (width: number) => `${points(width)} pt`;
const percent = (opacity: number) => `${Math.round(opacity * 10000) / 100}%`;

export function styleSummary(stroke: MarkStroke) {
  if (stroke.text?.kind === "text") return pt(stroke.text.fontSizePx) + " text";
  const { width, opacity, lineStyle } = markFields(stroke);
  const pattern = patterns.find(([key]) => key === lineStyle)?.[1];
  return width === undefined || opacity === undefined ? "No border" :
    `${pt(width)}${stroke.text?.kind === "callout" ? " border" : ""} · ${percent(opacity)} opacity${pattern && lineStyle !== "solid" ? " · " + pattern : ""}`;
}

export function editedStroke(stroke: MarkStroke, fields: Fields): MarkStroke | null {
  const before = markFields(stroke);
  const resized = fields.fontSizePx !== before.fontSizePx;
  if (resized && (!stroke.text || !fields.fontSizePx || fields.fontSizePx < 6 || fields.fontSizePx > 200)) return null;
  const color = fields.color !== before.color;
  const ends = fields.start !== before.start || fields.end !== before.end;
  const fill = fields.fillColor !== before.fillColor || fields.fillOpacity !== before.fillOpacity;
  const width = fields.width !== before.width;
  const opacity = fields.opacity !== before.opacity;
  const style = fields.lineStyle !== before.lineStyle;
  const border = fields.borderColor !== before.borderColor;
  const restyled = !!stroke.text && !sameTextStyle(fields.textStyle, before.textStyle);
  if (style && (!before.lineStyle || !patterns.some(([value]) => value === fields.lineStyle))) return null;
  const value = fields.text === before.text ? before.text : fields.text?.trim();
  if (stroke.text && (!value || value.length > 4000)) return null;
  if (!ends && !resized && !color && !fill && !width && !opacity && !style && !border && !restyled && value === before.text) return null;
  const next = { ...stroke, color: fields.color };
  if (ends && stroke.shape && !fillable(stroke.shape) && !stroke.measure) {
    const line = { ...stroke.shape };
    if (fields.start !== before.start) {
      if (fields.start === "none") delete line.startArrowheadStyle;
      else line.startArrowheadStyle = fields.start;
    }
    if (fields.end !== before.end) {
      if (fields.end === "none" && line.kind !== "arrow") delete line.arrowheadStyle;
      else line.arrowheadStyle = fields.end;
    }
    next.shape = line;
  }
  if (fill && fillable(stroke.shape) && !stroke.measure) {
    const shape = { ...stroke.shape, fillColor: fields.fillColor, fillOpacity: fields.fillOpacity };
    if (fields.fillColor === "none") { delete shape.fillColor; delete shape.fillOpacity; }
    next.shape = shape;
  }
  if (stroke.text && value) {
    const text = { ...stroke.text, value, fontSizePx: fields.fontSizePx! };
    const frame = stroke.text.kind === "callout";
    if (width || opacity || style || (frame && (fill || border))) text.format = {
      ...text.format,
      ...(width && { borderWidth: fields.width }),
      ...(opacity && { borderOpacity: fields.opacity }),
      ...(frame && fill && { fillColor: fields.fillColor === "none" ? "transparent" : fields.fillColor, fillOpacity: fields.fillOpacity }),
      ...(frame && border && { borderColor: fields.borderColor }),
    };
    if (style && text.format) {
      if (fields.lineStyle === "solid") delete text.format.lineStyle;
      else text.format.lineStyle = fields.lineStyle;
      if (!Object.keys(text.format).length) delete text.format;
    }
    if (restyled) {
      const format = withTextStyle(text.format, fields.textStyle);
      if (format) text.format = format;
      else delete text.format;
    }
    next.text = text;
  } else {
    if (style) {
      if (fields.lineStyle === "solid") delete next.lineStyle;
      else next.lineStyle = fields.lineStyle;
    }
    if (width) next.widthPx = fields.width!;
    if (opacity) next.opacity = fields.opacity!;
  }
  return next;
}

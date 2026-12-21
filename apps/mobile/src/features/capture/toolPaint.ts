import { annotationDefaults } from "@walkthrough/shared";
import type { DrawTool, MarkStroke } from "./marks";
import type { LineShape } from "./markLines";
import { sameTextStyle, withTextStyle, type TextStyle } from "./textStyle";

export type PaintTool = Exclude<DrawTool, "eraser">;
export type Ending = NonNullable<LineShape["arrowheadStyle"]>;
export type ToolPaint = { color: string; widthPx: number; opacity?: number; fontSizePx?: number;
  lineStyle?: Exclude<MarkStroke["lineStyle"], "cloud">; fillColor?: string; fillOpacity?: number;
  /** The head at a line's end, and at its start (line, arrow, polyline). */
  head?: Ending; startHead?: Ending;
  /** A callout's frame colour when it is not its words' colour. */
  borderColor?: string;
  /** A text box's or callout's words: font, B I U S, alignment (the web's stroke.text.format keys). */
  textStyle?: TextStyle;
};

/** Survey's six heads (ARROWHEAD_MENU_ORDER), each named with one word. */
export const HEADS: readonly (readonly [Ending, string])[] = [
  ["none", "None"], ["solidTriangle", "Filled"], ["vShape", "Open"], ["openCircle", "Circle"],
  ["square", "Square"], ["horizontalLine", "Bar"],
];
/** Walkthru's arrow tool draws an open head (makeStroke). */
export const DEFAULT_ARROW_HEAD: Ending = "vShape";
export type ArrowEnds = "end" | "both" | "none";
/** Survey's Arrow ends: no head, a head at the end, or the same head at both ends. */
export function arrowEnds(paint: Pick<ToolPaint, "head" | "startHead">): ArrowEnds {
  const head = paint.head ?? DEFAULT_ARROW_HEAD;
  return head === "none" ? "none" : paint.startHead && paint.startHead !== "none" ? "both" : "end";
}
export function withArrowEnds(paint: ToolPaint, ends: ArrowEnds): ToolPaint {
  const current = paint.head ?? DEFAULT_ARROW_HEAD;
  // Leaving None brings back a visible head rather than keeping none.
  const head = ends === "none" ? "none" : current === "none" ? DEFAULT_ARROW_HEAD : current;
  const next = { ...paint, head };
  if (ends === "both") next.startHead = head;
  else delete next.startHead;
  return next;
}
/** The tools whose line takes a style (Survey's BORDER_STYLE_TOOLS). */
export function takesLineStyle(tool: PaintTool) {
  return tool === "rectangle" || tool === "ellipse" || tool === "polygon" || tool === "polyline" ||
    tool === "line" || tool === "arrow" || tool === "callout";
}
/** Two colours (a fill and a border), so one combined swatch on the strip (Survey's FILL_TOOLS). */
export function twoColours(tool: PaintTool) {
  return tool === "rectangle" || tool === "ellipse" || tool === "polygon" || tool === "cloud" || tool === "callout";
}
export type ToolPaints = Partial<Record<PaintTool, ToolPaint>>;
/**
 * A text box's frame on the plan engine (Survey's board 5): `borderColor`
 * and `fillColor` are the box's, `color` stays the words'. With no border
 * the width is the web's 1px default (textBoxFrame).
 */
export function textFrameWidthPx(paint: ToolPaint) {
  return paint.widthPx > 0 ? paint.widthPx : 1;
}

export const points = (px: number) => Number((px * 72 / 96).toFixed(2));
export const pixels = (pt: number) => Number((pt * 96 / 72).toFixed(3));
export const patterns = [
  ["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["longDash", "Long dash"], ["dashDot", "Dash-dot"],
] as const;
export function fillable(shape: MarkStroke["shape"]): shape is Extract<NonNullable<MarkStroke["shape"]>, { kind: "rect" | "ellipse" | "polygon" }> {
  return !!shape && (shape.kind === "rect" || shape.kind === "ellipse" || shape.kind === "polygon");
}
// Survey's phone text sizes (MOBILE_FONT_SIZE_PRESETS).
export const fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72];
export const opacitySteps = [0.05, 0.1, 0.25, 0.5, 0.75, 1];
export const swatches = {
  Red: "#ef4444", Blue: "#3b82f6", Green: "#22c55e", Yellow: "#ffff00", Black: "#000000", White: "#ffffff",
  Crimson: "#c42747", Amber: "#f59e0b", "Signal red": "#ff0000", Azure: "#3388ff", Emerald: "#00b878",
};
export const highlightSwatches = {
  Yellow: "#ffff00", Green: "#86efac", Blue: "#93c5fd", Pink: "#f9a8d4", Orange: "#fdba74", Gold: "#fde047",
};

// Round-trip legacy widths (1, 2, 4, 8 and 12 px) without switching units in Edit.
export function widthSteps(tool: PaintTool) {
  if (tool === "highlighter") return [5, 6, 9, 10, 15, 20, 25, 30];
  // Callout and text box frames require a saved border of at least one CSS
  // pixel (the server's annotation_text_format_valid), so they start at 0.75pt.
  return [...(tool === "callout" || tool === "text" ? [] : [0.5]), 0.75, 1, 1.5, 2, 2.5, 3, 5, 6, 8];
}

export function paintFor(tool: PaintTool, paints: ToolPaints): ToolPaint {
  const defaults = tool === "text" ? { color: annotationDefaults.text.color, widthPx: 0 }
    : tool === "pen" || tool === "highlighter" || tool === "cloud" ? annotationDefaults[tool] : annotationDefaults.shape;
  return { ...defaults, ...((tool === "text" || tool === "callout") && { fontSizePx: annotationDefaults.text.fontSizePx }), ...paints[tool] };
}

// Pins may come back from storage with a different key order, or with
// an explicit Solid/None where the default omitted that property.
export function samePaint(a: ToolPaint, b: ToolPaint) {
  return a.color.toLowerCase() === b.color.toLowerCase() && a.widthPx === b.widthPx &&
    a.fontSizePx === b.fontSizePx && (a.lineStyle ?? "solid") === (b.lineStyle ?? "solid") &&
    (a.opacity ?? 1) === (b.opacity ?? 1) && a.fillColor?.toLowerCase() === b.fillColor?.toLowerCase() &&
    (!a.fillColor || (a.fillOpacity ?? 1) === (b.fillOpacity ?? 1)) &&
    (a.head ?? null) === (b.head ?? null) && (a.startHead ?? "none") === (b.startHead ?? "none") &&
    a.borderColor?.toLowerCase() === b.borderColor?.toLowerCase() && sameTextStyle(a.textStyle, b.textStyle);
}

export function paintStroke(stroke: MarkStroke, paint?: ToolPaint): MarkStroke {
  if (stroke.text) {
    const text = { ...stroke.text, fontSizePx: paint?.fontSizePx ?? annotationDefaults.text.fontSizePx };
    const styled = withTextStyle(text.format, paint?.textStyle);
    if (styled) text.format = styled;
    else delete text.format;
    const { color, widthPx } = paint ?? stroke;
    if (text.kind === "callout") {
      const format = { ...text.format, borderWidth: widthPx };
      if (paint?.borderColor && paint.borderColor !== color) format.borderColor = paint.borderColor;
      if (paint?.opacity !== undefined && paint.opacity !== 1) format.borderOpacity = paint.opacity;
      if (paint?.fillColor) {
        format.fillColor = paint.fillColor;
        format.fillOpacity = paint.fillOpacity ?? 1;
      }
      if (paint?.lineStyle && paint.lineStyle !== "solid") format.lineStyle = paint.lineStyle;
      return { ...stroke, color, widthPx, text: { ...text, format } };
    }
    return { ...stroke, color, text };
  }
  if (!paint) return stroke;
  const result = { ...stroke, color: paint.color, widthPx: paint.widthPx, opacity: paint.opacity ?? stroke.opacity };
  if (paint.lineStyle && paint.lineStyle !== "solid" && stroke.lineStyle !== "cloud") result.lineStyle = paint.lineStyle;
  if (fillable(stroke.shape) && paint.fillColor) {
    result.shape = { ...stroke.shape, fillColor: paint.fillColor, fillOpacity: paint.fillOpacity ?? 1 };
  }
  const shape = stroke.shape;
  if (shape && (shape.kind === "line" || shape.kind === "arrow" || shape.kind === "polyline") && (paint.head || paint.startHead)) {
    const line = { ...shape };
    if (paint.head && (paint.head !== "none" || line.kind === "arrow")) line.arrowheadStyle = paint.head;
    else if (paint.head === "none") delete line.arrowheadStyle;
    if (paint.startHead && paint.startHead !== "none") line.startArrowheadStyle = paint.startHead;
    result.shape = line;
  }
  return result;
}

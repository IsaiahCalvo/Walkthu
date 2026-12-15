import { annotationDefaults } from "@walkthrough/shared";
import type { DrawTool, MarkStroke } from "./marks";

export type PaintTool = Exclude<DrawTool, "eraser">;
export type ToolPaint = { color: string; widthPx: number; opacity?: number; fontSizePx?: number;
  lineStyle?: Exclude<MarkStroke["lineStyle"], "cloud">; fillColor?: string; fillOpacity?: number;
};
export type ToolPaints = Partial<Record<PaintTool, ToolPaint>>;

export const points = (px: number) => Number((px * 72 / 96).toFixed(2));
export const pixels = (pt: number) => Number((pt * 96 / 72).toFixed(3));
export const patterns = [
  ["solid", "Solid"], ["dashed", "Dash"], ["dotted", "Dot"], ["longDash", "Long dash"], ["dashDot", "Dash-dot"],
] as const;
export function fillable(shape: MarkStroke["shape"]): shape is Extract<NonNullable<MarkStroke["shape"]>, { kind: "rect" | "ellipse" | "polygon" }> {
  return !!shape && (shape.kind === "rect" || shape.kind === "ellipse" || shape.kind === "polygon");
}
export const fontSizes = [8, 10, 12, 14, 16, 18, 20, 24, 32, 48];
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
  // Callout frames require a saved border of at least one CSS pixel.
  return [...(tool === "callout" ? [] : [0.5]), 0.75, 1, 1.5, 2, 2.5, 3, 5, 6, 8];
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
    (!a.fillColor || (a.fillOpacity ?? 1) === (b.fillOpacity ?? 1));
}

export function paintStroke(stroke: MarkStroke, paint?: ToolPaint): MarkStroke {
  if (stroke.text) {
    const text = { ...stroke.text, fontSizePx: paint?.fontSizePx ?? annotationDefaults.text.fontSizePx };
    const { color, widthPx } = paint ?? stroke;
    if (text.kind === "callout") {
      return { ...stroke, color, widthPx, text: { ...text, format: { ...text.format, borderWidth: widthPx } } };
    }
    return { ...stroke, color, text };
  }
  if (!paint) return stroke;
  const result = { ...stroke, color: paint.color, widthPx: paint.widthPx, opacity: paint.opacity ?? stroke.opacity };
  if (paint.lineStyle && paint.lineStyle !== "solid" && stroke.lineStyle !== "cloud") result.lineStyle = paint.lineStyle;
  if (fillable(stroke.shape) && paint.fillColor) {
    result.shape = { ...stroke.shape, fillColor: paint.fillColor, fillOpacity: paint.fillOpacity ?? 1 };
  }
  return result;
}

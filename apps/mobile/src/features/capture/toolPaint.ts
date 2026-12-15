import { annotationDefaults } from "@walkthrough/shared";
import type { DrawTool, MarkStroke } from "./marks";

export type PaintTool = Exclude<DrawTool, "eraser">;
export type ToolPaint = { color: string; widthPx: number };
export type ToolPaints = Partial<Record<PaintTool, ToolPaint>>;

export function paintFor(tool: PaintTool, paints: ToolPaints): ToolPaint {
  const defaults = tool === "text" ? { color: annotationDefaults.text.color, widthPx: 0 }
    : tool === "pen" || tool === "highlighter" || tool === "cloud" ? annotationDefaults[tool] : annotationDefaults.shape;
  const { color, widthPx } = paints[tool] ?? defaults;
  return { color, widthPx };
}

export const points = (px: number) => Number((px * 72 / 96).toFixed(2));

export function paintStroke(stroke: MarkStroke, paint?: ToolPaint): MarkStroke {
  if (stroke.text?.kind === "callout") {
    const { color, widthPx } = paint ?? stroke;
    return { ...stroke, color, widthPx, text: { ...stroke.text, format: { ...stroke.text.format, borderWidth: widthPx } } };
  }
  if (!paint) return stroke;
  return { ...stroke, color: paint.color, widthPx: stroke.text?.kind === "text" ? stroke.widthPx : paint.widthPx };
}

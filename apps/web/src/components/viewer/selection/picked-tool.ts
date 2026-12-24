import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { measureToolForKind } from "../stroke-layer/measure-tool";
import type { QuickBarMark } from "./selection-quick-bar";

type PickedMark = { kind: "pen" | "highlighter"; stroke: AnnotationStroke };

/** The tool whose row a mark takes, or null for a picture, Counter pin or text highlight. */
function toolOfMark({ kind, stroke }: PickedMark): string | null {
  if (stroke.image || stroke.counter || stroke.textMarkup) return null;
  // Survey shows the Text tools for a stamp.
  if (stroke.text) return stroke.text.kind === "callout" ? "callout" : "text";
  const shape = stroke.shape?.kind;
  if (stroke.measure) return measureToolForKind(stroke.measure.kind);
  return shape ? `shape-${shape}` : kind;
}

/** Survey counts a polygon with rectangles, a polyline with lines and highlighter ink with the pen. */
const SAME_KIND: Record<string, string> = {
  "shape-polygon": "shape-rect",
  "shape-polyline": "shape-line",
  highlighter: "pen",
  "measure-area": "measure",
  "measure-perimeter": "measure",
  "measure-length": "measure",
  "measure-angle": "measure",
  "measure-polylength": "measure",
  "measure-wall-area": "measure",
  "measure-volume": "measure",
};

/**
 * The tool whose row the top bar shows for several picked marks (Survey's
 * summarizeSelectionRestyle, mixedKinds): their own when they are all of one
 * kind, or null, and then the bar keeps Select's Box, Lasso and Text.
 */
export function sharedPickTool(marks: readonly PickedMark[], pdfPaint: readonly QuickBarMark[] = []): string | null {
  const tools = [
    ...marks.filter(({ stroke }) => !stroke.locked).flatMap((mark) => toolOfMark(mark) ?? []),
    // The PDF's own marks; one on the page's words has no tool of its own.
    ...pdfPaint.filter((mark) => !mark.locked).map((mark) => (mark.colourOnly ? "text-markup" : mark.tool)),
  ];
  const kinds = new Set(tools.map((tool) => SAME_KIND[tool] ?? tool));
  return kinds.size === 1 && tools[0] !== "text-markup" ? tools[0]! : null;
}

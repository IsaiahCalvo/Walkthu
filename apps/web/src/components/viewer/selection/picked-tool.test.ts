import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { sharedPickTool } from "./picked-tool";
import { quickBarMark } from "./quick-bar-pick";

const mark = (over: Partial<AnnotationStroke> = {}, kind: "pen" | "highlighter" = "pen") => ({
  kind,
  stroke: { points: [], color: "#ff0000", opacity: 1, widthPx: 2, ...over } as AnnotationStroke,
});
const shape = (kind: "rect" | "ellipse" | "line" | "polygon") => mark({ shape: { kind } });

describe("the tools the top bar shows for several picked marks", () => {
  it("shows the marks' own tools when they are all of one kind", () => {
    expect(sharedPickTool([shape("rect"), shape("rect")])).toBe("shape-rect");
    expect(sharedPickTool([shape("polygon"), shape("rect")])).toBe("shape-polygon");
    expect(sharedPickTool([mark(), mark({}, "highlighter")])).toBe("pen");
  });

  it("keeps Box, Lasso and Text for marks of more than one kind, as in Survey", () => {
    expect(sharedPickTool([shape("rect"), shape("ellipse")])).toBeNull();
    expect(sharedPickTool([shape("rect"), mark()])).toBeNull();
  });

  it("leaves out locked marks", () => {
    expect(sharedPickTool([shape("rect"), mark({ locked: true })])).toBe("shape-rect");
    expect(sharedPickTool([mark({ locked: true }), mark({ locked: true })])).toBeNull();
  });

  it("counts the PDF's own marks, and one on the page's words has no tool", () => {
    const pdfBox = quickBarMark(shape("rect"))!;
    const pdfWords = { ...quickBarMark(mark())!, colourOnly: true };
    expect(sharedPickTool([shape("rect")], [pdfBox])).toBe("shape-rect");
    expect(sharedPickTool([mark()], [pdfBox])).toBeNull();
    expect(sharedPickTool([mark()], [pdfWords])).toBeNull();
    expect(sharedPickTool([], [pdfWords, pdfWords])).toBeNull();
  });
});

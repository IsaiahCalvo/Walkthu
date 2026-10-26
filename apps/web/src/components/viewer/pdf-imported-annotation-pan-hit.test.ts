import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { importedAnnotationContainsPoint } from "./pdf-imported-annotation-pan-hit";
import { movedImportedAnnotation, resizedImportedAnnotation, rotatedImportedAnnotation } from "./pdf-imported-annotation-overlay-model";

const mark: PdfImportedAnnotation = {
  id: "imported-ink", subtype: "Ink", label: "Imported ink", contents: "", left: 100, top: 50, width: 100, height: 50, rotation: 0,
  sourceBox: { left: 100, top: 50, width: 100, height: 50 }, geometryPaths: [[{ x: 0, y: 25 }, { x: 40, y: 25 }], [{ x: 60, y: 25 }, { x: 100, y: 25 }]], originalRect: [100, 50, 200, 100], metadata: { borderWidth: 4 },
};

describe("real imported PDF mark geometry for Pan", () => {
  it("hits source strokes and leaves disjoint path gaps selectable", () => {
    expect(importedAnnotationContainsPoint(mark, { x: 125, y: 75 }, 1)).toBe(true);
    expect(importedAnnotationContainsPoint(mark, { x: 150, y: 75 }, 1)).toBe(false);
    expect(importedAnnotationContainsPoint(mark, { x: 125, y: 90 }, 1)).toBe(false);
  });
  it("follows existing move, resize and rotate edits instead of the original PDF box", () => {
    const moved = movedImportedAnnotation(mark, 100, 100, 1000, 500);
    const resized = resizedImportedAnnotation("resize-se", moved, 100, 50, 1000, 500);
    const center = { x: resized.left + resized.width / 2, y: resized.top + resized.height / 2 };
    const turned = rotatedImportedAnnotation(resized, 0, { x: center.x, y: center.y + 100 }, 1000, 500);
    expect(turned.rotation).toBe(90);
    expect(importedAnnotationContainsPoint(turned, { x: center.x, y: center.y - 50 }, 1)).toBe(true);
    expect(importedAnnotationContainsPoint(turned, center, 1)).toBe(false);
    expect(importedAnnotationContainsPoint(turned, { x: 125, y: 75 }, 1)).toBe(false);
  });
  it("keeps word highlights and hidden marks from taking their PDF text", () => {
    expect(importedAnnotationContainsPoint({ ...mark, hidden: true }, { x: 125, y: 75 }, 1)).toBe(false);
    for (const subtype of ["Highlight", "Underline", "StrikeOut", "Squiggly"]) {
      expect(importedAnnotationContainsPoint({ ...mark, subtype }, { x: 125, y: 75 }, 1)).toBe(false);
    }
  });
  it("uses rotated bounds for box-only marks and an ellipse for circles", () => {
    const box = { ...mark, subtype: "FreeText", geometryPaths: undefined, rotation: 90 };
    expect(importedAnnotationContainsPoint(box, { x: 150, y: 40 }, 1)).toBe(true);
    expect(importedAnnotationContainsPoint(box, { x: 105, y: 55 }, 1)).toBe(false);
    const circle = { ...mark, subtype: "Circle", geometryPaths: undefined, metadata:{fillColor:"#ffffff"} };
    expect(importedAnnotationContainsPoint(circle, { x: 100, y: 50 }, 1)).toBe(false);
    expect(importedAnnotationContainsPoint(circle, { x: 150, y: 75 }, 1)).toBe(true);
  });
  it.each(["Square","Circle"])("leaves the empty centre of an unfilled %s as page space",subtype=>{
    const shape={...mark,subtype,geometryPaths:undefined};
    expect(importedAnnotationContainsPoint(shape,{x:150,y:75},1)).toBe(false);
    expect(importedAnnotationContainsPoint(shape,{x:150,y:50},1)).toBe(true);
  });
});

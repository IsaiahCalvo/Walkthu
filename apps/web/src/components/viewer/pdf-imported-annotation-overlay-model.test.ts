import { describe, expect, it } from "vitest";
import {
  canRepaintImportedAnnotation,
  importedAnnotationEditSupport,
  scaledImportedAnnotationBox,
} from "./pdf-imported-annotation-overlay-model";

// Move/resize/rotate math for imported annotations now lives in the shared
// selection engine — covered by selection-transform-math.test.ts and
// pdf-imported-annotation-edits.test.ts.

describe("PDF imported annotation overlay model", () => {
  it("identifies text-editable imported annotation subtypes", () => {
    expect(importedAnnotationEditSupport("FreeText").canEditText).toBe(true);
    expect(importedAnnotationEditSupport("STAMP").canEditText).toBe(true);
    expect(importedAnnotationEditSupport("Ink").canEditText).toBe(false);
  });

  it("scales display boxes without allowing negative origins or tiny boxes", () => {
    expect(
      scaledImportedAnnotationBox(
        { left: -3, top: -2, width: 1, height: 1 },
        2,
      ),
    ).toEqual({ left: 0, top: 0, width: 4, height: 4 });
  });

  it("marks path-backed and faithful box subtypes as repaintable", () => {
    expect(
      canRepaintImportedAnnotation({
        subtype: "Ink",
        contents: "",
        inkPaths: [[{ x: 0, y: 0 }, { x: 5, y: 5 }]],
      }),
    ).toBe(true);
    expect(
      canRepaintImportedAnnotation({
        subtype: "Line",
        contents: "",
        geometryPaths: [[{ x: 0, y: 0 }, { x: 5, y: 5 }]],
      }),
    ).toBe(true);
    for (const subtype of ["Highlight", "Square", "Circle"]) {
      expect(canRepaintImportedAnnotation({ subtype, contents: "" })).toBe(
        true,
      );
    }
    expect(
      canRepaintImportedAnnotation({ subtype: "FreeText", contents: "Note" }),
    ).toBe(true);
  });

  it("marks appearance-stream subtypes without paths as non-repaintable", () => {
    for (const subtype of ["Stamp", "Squiggly", "StrikeOut", "Underline"]) {
      expect(canRepaintImportedAnnotation({ subtype, contents: "x" })).toBe(
        false,
      );
    }
    // A styled FreeText with no text contents would repaint as a bare rect.
    expect(
      canRepaintImportedAnnotation({ subtype: "FreeText", contents: "" }),
    ).toBe(false);
    // A Line whose path capture failed must not pretend to be repaintable.
    expect(
      canRepaintImportedAnnotation({
        subtype: "Line",
        contents: "",
        geometryPaths: [],
      }),
    ).toBe(false);
  });
});

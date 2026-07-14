import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  canRepaintImportedAnnotation,
  importedAnnotationAngleForPoint,
  importedAnnotationEditSupport,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
} from "./pdf-imported-annotation-overlay-model";

function annotation(
  overrides: Partial<PdfImportedAnnotation> = {},
): PdfImportedAnnotation {
  return {
    id: "annotation-1",
    subtype: "FreeText",
    label: "Panel note",
    contents: "Panel note",
    left: 10,
    top: 12,
    width: 30,
    height: 20,
    rotation: 0,
    sourceBox: { left: 10, top: 12, width: 30, height: 20 },
    editRevision: 0,
    originalRect: [10, 12, 40, 32],
    metadata: {},
    ...overrides,
  };
}

describe("PDF imported annotation overlay model", () => {
  it("identifies text-editable imported annotation subtypes", () => {
    expect(importedAnnotationEditSupport("FreeText").canEditText).toBe(true);
    expect(importedAnnotationEditSupport("STAMP").canEditText).toBe(true);
    expect(importedAnnotationEditSupport("Ink").canEditText).toBe(false);
  });

  it("fails every transform closed until the base renderer can suppress source appearances", () => {
    expect(
      canRepaintImportedAnnotation(
        annotation({
          subtype: "Ink",
          metadata: { hasAppearance: false },
          geometryPaths: [
            [
              { x: 0, y: 0 },
              { x: 10, y: 10 },
            ],
          ],
        }),
      ),
    ).toBe(false);
    expect(
      canRepaintImportedAnnotation(
        annotation({
          subtype: "FreeText",
          contents: "Visible note",
          metadata: { hasAppearance: false },
        }),
      ),
    ).toBe(false);
    expect(
      canRepaintImportedAnnotation(
        annotation({
          subtype: "Ink",
          metadata: { hasAppearance: true },
          geometryPaths: [
            [
              { x: 0, y: 0 },
              { x: 10, y: 10 },
            ],
          ],
        }),
      ),
    ).toBe(false);
    expect(canRepaintImportedAnnotation(annotation({ subtype: "Stamp" }))).toBe(
      false,
    );
  });

  it("scales display boxes without allowing negative origins or tiny boxes", () => {
    expect(
      scaledImportedAnnotationBox(
        annotation({ left: -3, top: -2, width: 1, height: 1 }),
        2,
      ),
    ).toEqual({ left: 0, top: 0, width: 4, height: 4 });
  });

  it("clamps move drags to the page bounds", () => {
    expect(
      movedImportedAnnotation(annotation(), -30, 200, 100, 60),
    ).toMatchObject({
      left: 0,
      top: 40,
      width: 30,
      height: 20,
    });
  });

  it("resizes from west and north edges while preserving minimum size", () => {
    expect(
      resizedImportedAnnotation("resize-nw", annotation(), 80, 40, 100, 80),
    ).toMatchObject({
      left: 34,
      top: 26,
      width: 6,
      height: 6,
    });
  });

  it("resizes east and south edges to page bounds", () => {
    expect(
      resizedImportedAnnotation(
        "resize-se",
        annotation({ left: 70, top: 50, width: 20, height: 20 }),
        40,
        40,
        100,
        80,
      ),
    ).toMatchObject({
      left: 70,
      top: 50,
      width: 30,
      height: 30,
    });
  });

  it("resizes rotated handles in the annotation's local axes", () => {
    expect(
      resizedImportedAnnotation(
        "resize-e",
        annotation({
          left: 40,
          top: 40,
          width: 20,
          height: 10,
          rotation: 90,
        }),
        0,
        10,
        100,
        100,
      ),
    ).toMatchObject({
      left: 35,
      top: 45,
      width: 30,
      height: 10,
      rotation: 90,
    });
  });

  it("computes rotation from the annotation center and rounds to tenths", () => {
    const start = annotation({
      left: 0,
      top: 0,
      width: 10,
      height: 10,
      rotation: 15,
    });
    const startAngle = importedAnnotationAngleForPoint({ x: 10, y: 5 }, start);

    expect(
      rotatedImportedAnnotation(start, startAngle, { x: 5, y: 10 }),
    ).toMatchObject({
      rotation: 105,
    });
  });

  it("keeps rotated corners inside the finite page geometry", () => {
    const rotated = rotatedImportedAnnotation(
      annotation({ left: 70, top: 70, width: 30, height: 30 }),
      0,
      { x: 100, y: 100 },
      100,
      100,
    );

    expect(Number.isFinite(rotated.left)).toBe(true);
    expect(Number.isFinite(rotated.top)).toBe(true);
    expect(rotated.left).toBeLessThan(70);
    expect(rotated.top).toBeLessThan(70);
  });

  it("sanitizes non-finite drag input instead of leaking invalid geometry", () => {
    expect(
      movedImportedAnnotation(annotation(), Number.NaN, Infinity, 100, 80),
    ).toMatchObject({ left: 10, top: 12, width: 30, height: 20 });
  });
});

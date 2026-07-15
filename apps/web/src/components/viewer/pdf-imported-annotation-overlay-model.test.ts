import { describe, expect, it } from "vitest";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  clampImportedAnnotationToPage,
  importedAnnotationAngleForPoint,
  importedAnnotationEditSupport,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotationCorners,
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

  it("preserves the requested center when rotated geometry scales to fit", () => {
    const fitted = clampImportedAnnotationToPage(
      annotation({
        left: 10,
        top: 60,
        width: 80,
        height: 80,
        rotation: 45,
      }),
      100,
      200,
    );

    expect(fitted.width).toBeCloseTo(70.710678, 6);
    expect(fitted.height).toBeCloseTo(70.710678, 6);
    expect(fitted.left + fitted.width / 2).toBeCloseTo(50, 6);
    expect(fitted.top + fitted.height / 2).toBeCloseTo(100, 6);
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

  it("inverse-rotates page deltas before resizing a 90-degree handle", () => {
    expect(
      resizedImportedAnnotation(
        "resize-e",
        annotation({
          left: 20,
          top: 20,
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
      left: 15,
      top: 25,
      width: 30,
      height: 10,
      rotation: 90,
    });
  });

  it("resizes an arbitrarily rotated handle in annotation-local axes", () => {
    const rotation = 37;
    const radians = (rotation * Math.PI) / 180;
    const resized = resizedImportedAnnotation(
      "resize-se",
      annotation({
        left: 60,
        top: 60,
        width: 20,
        height: 20,
        rotation,
      }),
      10 * Math.cos(radians) - 5 * Math.sin(radians),
      10 * Math.sin(radians) + 5 * Math.cos(radians),
      120,
      120,
    );

    expect(resized.width).toBeCloseTo(30, 6);
    expect(resized.height).toBeCloseTo(25, 6);
    for (const point of rotatedImportedAnnotationCorners(resized)) {
      expect(point.x).toBeGreaterThanOrEqual(-0.000001);
      expect(point.x).toBeLessThanOrEqual(120.000001);
      expect(point.y).toBeGreaterThanOrEqual(-0.000001);
      expect(point.y).toBeLessThanOrEqual(120.000001);
    }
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

  it("keeps every rotated corner finite and inside the page", () => {
    const start = annotation({
      left: 70,
      top: 70,
      width: 30,
      height: 30,
      rotation: 0,
    });
    const startAngle = importedAnnotationAngleForPoint({ x: 100, y: 85 }, start);
    const rotated = rotatedImportedAnnotation(
      start,
      startAngle,
      { x: 85, y: 100 },
      100,
      100,
    );

    for (const point of rotatedImportedAnnotationCorners(rotated)) {
      expect(Number.isFinite(point.x)).toBe(true);
      expect(Number.isFinite(point.y)).toBe(true);
      expect(point.x).toBeGreaterThanOrEqual(-0.000001);
      expect(point.x).toBeLessThanOrEqual(100.000001);
      expect(point.y).toBeGreaterThanOrEqual(-0.000001);
      expect(point.y).toBeLessThanOrEqual(100.000001);
    }
  });

  it("keeps moved and resized rotated geometry finite and inside the page", () => {
    const start = annotation({
      left: 60,
      top: 60,
      width: 30,
      height: 20,
      rotation: 45,
    });
    const changed = [
      movedImportedAnnotation(start, Number.POSITIVE_INFINITY, -90, 100, 100),
      resizedImportedAnnotation(
        "resize-se",
        start,
        Number.NaN,
        80,
        100,
        100,
      ),
    ];

    for (const annotation of changed) {
      for (const point of rotatedImportedAnnotationCorners(annotation)) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
        expect(point.x).toBeGreaterThanOrEqual(-0.000001);
        expect(point.x).toBeLessThanOrEqual(100.000001);
        expect(point.y).toBeGreaterThanOrEqual(-0.000001);
        expect(point.y).toBeLessThanOrEqual(100.000001);
      }
    }
  });
});

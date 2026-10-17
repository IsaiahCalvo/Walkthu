import { describe, expect, it } from "vitest";
import {
  fitTextBoxHeight,
  textBoxFromDrag,
  textBoxFromStroke,
  textBoxPoints,
} from "./text-box-geometry";

describe("text box placement and editing geometry", () => {
  it("keeps the clicked origin while fitting the default box inside the page", () => {
    const point = { xPct: 0.8, yPct: 0.6 };
    const box = textBoxFromDrag(point, point, 1000, 500, 16);
    expect(box).toEqual({ x: 800, y: 300, width: 200, height: 33, angle: 0 });
    expect(textBoxPoints(box, 1000, 500)[0]).toEqual(point);
  });
  it("uses the dragged box, including a drag toward the top left", () => {
    expect(
      textBoxFromDrag(
        { xPct: 0.6, yPct: 0.6 },
        { xPct: 0.2, yPct: 0.2 },
        1000,
        500,
        16,
      ),
    ).toMatchObject({ x: 200, y: 100 });
    const box = textBoxFromDrag(
      { xPct: 0.2, yPct: 0.2 },
      { xPct: 0.6, yPct: 0.6 },
      1000,
      500,
      16,
    );
    expect(box.width).toBeCloseTo(400);
    expect(box.height).toBeCloseTo(200);
  });
  it("reopens a rotated box at its original origin and orientation", () => {
    const box = { x: 300, y: 100, width: 160, height: 60, angle: 35 };
    const points = textBoxPoints(box, 1000, 500);
    const reopened = textBoxFromStroke(
      {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#000000",
        opacity: 1,
        widthPx: 1,
        text: { kind: "text", value: "Office", fontSizePx: 16 },
      },
      1000,
      500,
    )!;
    for (const key of ["x", "y", "width", "height", "angle"] as const)
      expect(reopened[key]).toBeCloseTo(box[key]);
  });
  it("grows wrapped text without extending beyond the page, including rotated boxes", () => {
    expect(
      fitTextBoxHeight(
        { x: 100, y: 450, width: 200, height: 33, angle: 0 },
        200,
        1000,
        500,
      ),
    ).toBeCloseTo(50);
    expect(
      fitTextBoxHeight(
        { x: 100, y: 100, width: 200, height: 24, angle: 90 },
        300,
        1000,
        500,
      ),
    ).toBeCloseTo(100);
  });
});

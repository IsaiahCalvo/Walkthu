import { describe, expect, it } from "vitest";
import { getHandlePositions, pointsBBox, unionBBox } from "./selection-bbox";

describe("pointsBBox", () => {
  it("wraps every point list with padding", () => {
    const bbox = pointsBBox(
      [
        [
          { x: 10, y: 20 },
          { x: 50, y: 60 },
        ],
        [
          { x: 5, y: 30 },
          { x: 40, y: 90 },
        ],
      ],
      2,
    );
    expect(bbox).toEqual({ left: 3, top: 18, width: 49, height: 74 });
  });

  it("skips non-finite points and returns null for empty input", () => {
    expect(
      pointsBBox([[{ x: Number.NaN, y: 1 }]], 0),
    ).toBeNull();
    expect(pointsBBox([], 0)).toBeNull();
    expect(
      pointsBBox(
        [
          [
            { x: Number.NaN, y: 5 },
            { x: 4, y: 6 },
          ],
        ],
        0,
      ),
    ).toEqual({ left: 4, top: 6, width: 0, height: 0 });
  });
});

describe("unionBBox", () => {
  it("returns the union of member bboxes (the multi-select frame)", () => {
    expect(
      unionBBox([
        { left: 0, top: 0, width: 10, height: 10 },
        { left: 20, top: 5, width: 10, height: 20 },
      ]),
    ).toEqual({ left: 0, top: 0, width: 30, height: 25 });
  });

  it("returns null for no members", () => {
    expect(unionBBox([])).toBeNull();
  });
});

describe("getHandlePositions", () => {
  it("places 8 resize handles with padding and mtr above top-center", () => {
    const positions = getHandlePositions(
      { left: 100, top: 200, width: 60, height: 40 },
      6,
    );
    expect(positions.tl).toEqual({ x: 94, y: 194 });
    expect(positions.br).toEqual({ x: 166, y: 246 });
    expect(positions.mt).toEqual({ x: 130, y: 194 });
    expect(positions.ml).toEqual({ x: 94, y: 220 });
    expect(positions.mtr).toEqual({ x: 130, y: 154 });
  });
});

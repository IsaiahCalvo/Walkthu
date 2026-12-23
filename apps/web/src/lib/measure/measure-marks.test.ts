import { describe, expect, it } from "vitest";
import { dimensionLine, isDimensionLine, runTotalOffset, sideCaptions } from "./measure-marks";
import { scaleFromPreset } from "./measure-scale";

const quarter = scaleFromPreset("1/4")!;

describe("a Length drawn as Survey draws it", () => {
  it("is a dimension line when straight, a run when it turns", () => {
    expect(isDimensionLine("length", [1, 2])).toBe(true);
    expect(isDimensionLine("length", [1, 2, 3])).toBe(false);
    expect(isDimensionLine("perimeter", [1, 2])).toBe(false);
  });

  it("breaks the line round its words and joins it to both measured points", () => {
    const line = dimensionLine([{ x: 100, y: 100 }, { x: 388, y: 100 }], 1, quarter)!;
    expect(line.text).toBe(`16' 0"`);
    expect(line.geo.segments).toHaveLength(2);
    expect(line.geo.extensions).toHaveLength(2);
    expect(line.geo.chevrons).toHaveLength(2);
    expect(line.geo.caption.x).toBeCloseTo(244);
    expect(line.geo.caption.angle).toBeCloseTo(0);
  });

  it("has no drawing for a line of no length", () => {
    expect(dimensionLine([{ x: 5, y: 5 }, { x: 5, y: 5 }], 1, quarter)).toBeNull();
  });

  it("writes every side's length the right way up", () => {
    const sides = sideCaptions([{ x: 388, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 244 }, { x: 100, y: 244 }], quarter);
    expect(sides.map((side) => side.text)).toEqual([`16' 0"`, `8' 0"`]);
    expect(sides[0]!.angle).toBeCloseTo(0);
    expect(Math.abs(sides[1]!.angle)).toBeCloseTo(90);
  });

  it("sets a run's total clear of the last side", () => {
    const { dx, dy } = runTotalOffset({ angle: 0, extra: 4 }, { width: 40, height: 14 }, 6);
    expect(dx).toBeCloseTo(0);
    expect(dy).toBeCloseTo(-17);
  });
});

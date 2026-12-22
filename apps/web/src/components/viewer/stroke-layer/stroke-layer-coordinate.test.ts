import { describe, expect, it } from "vitest";
import {
  clientPointInSvg,
  screenToLocalScale,
} from "../selection/stroke-transform-interaction";

describe("stroke layer page coordinate mapping", () => {
  it("uses inverse screen CTM across zoom and 90-degree page rotation", () => {
    const inverse = {
      transformPoint: (point: { x: number; y: number }) => ({
        x: (point.y - 100) / 2,
        y: (200 - point.x) / 2,
      }),
    };
    const matrix = {
      a: 0,
      b: 2,
      c: -2,
      d: 0,
      inverse: () => inverse,
    };
    const svg = {
      getScreenCTM: () => matrix,
      createSVGPoint: () => ({
        x: 0,
        y: 0,
        matrixTransform(value: typeof inverse) {
          return value.transformPoint(this);
        },
      }),
    } as unknown as SVGSVGElement;

    expect(clientPointInSvg(svg, 150, 120)).toEqual({ x: 10, y: 25 });
    expect(screenToLocalScale(svg)).toBeCloseTo(0.5);
  });
});

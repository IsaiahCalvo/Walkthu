import { describe, expect, it } from "vitest";
import {
  clientPointInSvg,
  screenToLocalScale,
} from "../selection/stroke-transform-interaction";
import { isPartialErasePageWithinBudget } from "./use-eraser-drag";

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

describe("partial erase page budget", () => {
  it("fails closed before scanning geometry on far-away many-stroke pages", () => {
    const annotations = Array.from({ length: 257 }, () => ({
      stroke: {
        points: [{ xPct: 0, yPct: 0 }],
        color: "#000000",
        opacity: 1,
        widthPx: 2,
      },
    }));
    expect(isPartialErasePageWithinBudget(annotations)).toBe(false);
  });

  it("allows a bounded ordinary page", () => {
    expect(
      isPartialErasePageWithinBudget([
        {
          stroke: {
            points: [{ xPct: 0, yPct: 0 }],
            color: "#000000",
            opacity: 1,
            widthPx: 2,
          },
        },
      ]),
    ).toBe(true);
  });
});

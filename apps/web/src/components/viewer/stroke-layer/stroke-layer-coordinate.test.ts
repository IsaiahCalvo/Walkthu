import { describe, expect, it } from "vitest";
import {
  clientPointInSvg,
  screenToLocalScale,
} from "../selection/stroke-transform-interaction";
import { isPartialErasePageWithinBudget } from "./use-eraser-drag";
import { svgScreenTransform } from "../svg-screen-transform";

describe("stroke layer page coordinate mapping", () => {
  it("keeps Safari CSS-zoomed drawing and erasing under the pointer", () => {
    const svg = {
      clientWidth: 1000, clientHeight: 800,
      getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: -120, f: 100 }),
      getBoundingClientRect: () => ({ left: -120, top: 100, width: 750, height: 600 }),
    } as unknown as SVGSVGElement;
    expect(clientPointInSvg(svg, 180, 400)).toEqual({ x: 400, y: 400 });
    expect(screenToLocalScale(svg)).toBeCloseTo(4 / 3);
    const matrix = svgScreenTransform(svg)!;
    expect(matrix.a * 400 + matrix.e).toBe(180);
    expect(matrix.d * 400 + matrix.f).toBe(400);
  });

  it("retains page rotation when Safari omits CSS zoom from its matrix", () => {
    const svg = {
      clientWidth: 1000, clientHeight: 800,
      getScreenCTM: () => ({ a: 0, b: 2, c: -2, d: 0, e: 1700, f: 50 }),
      getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 1000 }),
    } as unknown as SVGSVGElement;
    expect(clientPointInSvg(svg, 600, 250)).toEqual({ x: 200, y: 300 });
    expect(screenToLocalScale(svg)).toBe(1);
  });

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

import { describe, expect, it } from "vitest";
import { dashCap, dashStyleOf, describedDash, isClosedShape, lineDash, lineDashPx } from "./line-dash";

const styles = ["dashed", "dotted", "longDash", "dashDot"] as const;

describe("line dashes (KAL-995)", () => {
  it("takes Survey's runs, in points, on a line up to 2 pt wide", () => {
    for (const width of [0.5, 1, 2]) {
      expect(lineDash("dashed", width)).toEqual([6, 4]);
      expect(lineDash("dotted", width)).toEqual([0, 4.32]);
      expect(lineDash("longDash", width)).toEqual([13, 6]);
      expect(lineDash("dashDot", width)).toEqual([11, 4, 2, 4]);
    }
  });

  it("grows the runs with a wider line, so its gaps stay wider than the line", () => {
    expect(lineDash("dashed", 8)).toEqual([24, 16]);
    expect(lineDash("dotted", 8)).toEqual([0, 17.28]);
    expect(lineDash("longDash", 8)).toEqual([52, 24]);
    expect(lineDash("dashDot", 8)).toEqual([44, 16, 8, 16]);
  });

  it("draws a mark in page pixels at the size its PDF has in points", () => {
    for (const style of styles) for (const pt of [1, 2, 3, 8]) {
      const px = lineDashPx(style, (pt * 4) / 3);
      lineDash(style, pt).forEach((run, i) => expect(px[i]).toBeCloseTo((run * 4) / 3, 6));
    }
  });

  it("tells other PDF apps of dots as short dashes, which their flat ends can show", () => {
    expect(describedDash("dotted", 2)).toEqual([2, 4]);
    expect(describedDash("dotted", 8)).toEqual([8, 16]);
    expect(describedDash("dashed", 8)).toEqual(lineDash("dashed", 8));
    expect(describedDash("solid", 8)).toEqual([]);
  });

  it("gives a solid or cloud line none", () => {
    for (const style of ["solid", "cloud", undefined]) expect(lineDash(style, 8)).toEqual([]);
  });

  it("ends dashes flat round a closed shape, round on a line", () => {
    expect(["rect", "ellipse", "polygon"].map((kind) => dashCap("dashed", isClosedShape(kind)))).toEqual(["butt", "butt", "butt"]);
    expect(["line", "arrow", "polyline", undefined].map((kind) => dashCap("dashed", isClosedShape(kind))))
      .toEqual(["round", "round", "round", "round"]);
    expect(dashCap("dotted", true)).toBe("round");
    expect(dashCap(undefined, true)).toBe("round");
    expect(dashCap("cloud", true)).toBe("round");
  });

  it("reads every style back at any width, an older Walkthru export too", () => {
    for (const style of styles) for (const pt of [1, 2, 3.3, 8]) expect(dashStyleOf(lineDash(style, pt))).toBe(style);
    expect(dashStyleOf([6 * 6.5, 6 * 3])).toBe("longDash");
    expect(dashStyleOf([3])).toBe("dashed");
  });
});

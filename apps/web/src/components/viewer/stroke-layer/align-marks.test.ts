import { describe, expect, it } from "vitest";
import { isNoopPlan, planAlign, planDistribute, unionBox } from "./align-marks";

const a = { left: 0.1, top: 0.1, width: 0.1, height: 0.1 };
const b = { left: 0.4, top: 0.3, width: 0.2, height: 0.1 };
const c = { left: 0.8, top: 0.2, width: 0.1, height: 0.3 };

describe("align marks", () => {
  it("finds the box around them all", () => {
    const u = unionBox([a, b, c])!;
    expect(u.left).toBeCloseTo(0.1);
    expect(u.top).toBeCloseTo(0.1);
    expect(u.left + u.width).toBeCloseTo(0.9);
    expect(u.top + u.height).toBeCloseTo(0.5);
  });

  it("lines marks up on an edge or a centre line", () => {
    const left = planAlign([a, b, c], "left");
    expect(left.map((m) => m.dx)).toEqual([0, expect.closeTo(-0.3), expect.closeTo(-0.7)]);
    const bottom = planAlign([a, b, c], "bottom");
    expect(bottom.map((m) => m.dy)).toEqual([
      expect.closeTo(0.3),
      expect.closeTo(0.1),
      expect.closeTo(0),
    ]);
    const center = planAlign([a, b], "center");
    expect(center[0]!.dx + 0.15).toBeCloseTo(center[1]!.dx + 0.5);
  });

  it("needs two marks to align and three to space", () => {
    expect(isNoopPlan(planAlign([a], "left"))).toBe(true);
    expect(isNoopPlan(planDistribute([a, b], "horizontal"))).toBe(true);
  });

  it("spaces the middle marks evenly and keeps the ends", () => {
    const shifted = { ...b, left: 0.45 };
    const moves = planDistribute([c, a, shifted], "horizontal");
    expect(moves[0]).toEqual({ dx: 0, dy: 0 });
    expect(moves[1]).toEqual({ dx: 0, dy: 0 });
    // Gap: (0.8 - 0.4) / 2 = 0.2 -> the middle mark starts at 0.4.
    expect(moves[2]!.dx).toBeCloseTo(-0.05);
  });
});

describe("KAL-966: Survey's own align rules", () => {
  it("still moves a mark a small share of the page (Survey's default no-op size is in points)", () => {
    const a = { left: 0.1, top: 0.1, width: 0.1, height: 0.1 };
    const b = { left: 0.105, top: 0.3, width: 0.1, height: 0.1 };
    expect(isNoopPlan(planAlign([a, b], "left"))).toBe(false);
  });
});

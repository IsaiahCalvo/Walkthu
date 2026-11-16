import { afterEach, describe, expect, it } from "vitest";
import {
  RULER_WIDTH,
  getRulerPlace,
  projectOntoEdge,
  readoutAngle,
  rulerEdgeNear,
  setRulerOn,
  setRulerPlace,
  settleAngle,
  startingPlace,
  toggleRuler,
  isRulerOn,
} from "./ruler";

afterEach(() => {
  setRulerOn(false);
  setRulerPlace(null);
});

describe("ruler", () => {
  it("settles near 15 degree steps only", () => {
    expect(settleAngle(14)).toBe(15);
    expect(settleAngle(-1)).toBe(0);
    expect(settleAngle(22)).toBe(22);
    expect(settleAngle(359)).toBe(0);
    expect(settleAngle(-179)).toBe(180);
  });

  it("reads like a protractor", () => {
    expect(readoutAngle(0)).toBe(0);
    expect(readoutAngle(-30)).toBe(150);
    expect(readoutAngle(180)).toBe(0);
    expect(readoutAngle(200)).toBe(20);
  });

  it("gives its place only while it is on", () => {
    setRulerPlace({ cx: 0, cy: 0, angle: 0, length: 100 });
    expect(getRulerPlace()).toBeNull();
    toggleRuler();
    expect(isRulerOn()).toBe(true);
    expect(getRulerPlace()).toEqual({ cx: 0, cy: 0, angle: 0, length: 100 });
  });

  it("locks a stroke started just outside a long edge", () => {
    const r = { cx: 500, cy: 300, angle: 0, length: 400 };
    const top = 300 - RULER_WIDTH / 2;
    const edge = rulerEdgeNear(r, 450, top - 10);
    expect(edge).not.toBeNull();
    expect(projectOntoEdge(edge!, 470, top - 25)).toEqual({ x: 470, y: top });
    // Too far away, or far past the end.
    expect(rulerEdgeNear(r, 450, top - 60)).toBeNull();
    expect(rulerEdgeNear(r, 900, top - 10)).toBeNull();
    // Inside the ruler body is not an edge press.
    expect(rulerEdgeNear(r, 500, 300)).toBeNull();
  });

  it("starts across the middle of the viewer", () => {
    expect(startingPlace({ left: 100, top: 50, width: 1000, height: 600 })).toEqual({
      cx: 600,
      cy: 350,
      angle: 0,
      length: 700,
    });
  });
});

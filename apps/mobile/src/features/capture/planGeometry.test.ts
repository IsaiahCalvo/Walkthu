import { describe, expect, it } from "vitest";
import { dropSpot, fitPage } from "./planGeometry";

describe("fitPage", () => {
  it("fits a wide plan to the width of a tall phone", () => {
    expect(fitPage({ width: 340, height: 600 }, 1.5, 10)).toEqual({ width: 320, height: 213 });
  });
  it("fits a tall page to the height of a wide box", () => {
    expect(fitPage({ width: 800, height: 400 }, 0.75)).toEqual({ width: 300, height: 400 });
  });
});

describe("dropSpot", () => {
  const page = { width: 200, height: 100 };

  it("moves a node by the finger's travel across the page", () => {
    expect(dropSpot({ x: 50, y: 50 }, page, { dx: 20, dy: -10 })).toEqual({ xPct: 0.6, yPct: 0.4 });
  });

  it("divides the travel by the pinch zoom", () => {
    expect(dropSpot({ x: 50, y: 50 }, page, { dx: 40, dy: 20 }, 2)).toEqual({ xPct: 0.6, yPct: 0.6 });
  });

  it("keeps a drop past an edge on the page", () => {
    expect(dropSpot({ x: 90, y: 10 }, page, { dx: 500, dy: -500 })).toEqual({ xPct: 1, yPct: 0 });
  });
});

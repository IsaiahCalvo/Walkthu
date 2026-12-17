import { describe, expect, it } from "vitest";
import { dropSpot, focusRect, fitInUse, fitPage, markerDetail, setPlanZoom } from "./planGeometry";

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

describe("focusRect", () => {
  const box = { width: 300, height: 600 };
  const page = { width: 280, height: 210 };

  it("puts the Node across the middle and 30% down, at the zoom asked", () => {
    const rect = focusRect({ x: 50, y: 50 }, page, box, 2);
    expect(rect.width).toBe(150);
    expect(rect.height).toBe(300);
    // Node at the page centre, which is the box centre (150, 300).
    expect(rect.x + rect.width / 2).toBe(150);
    expect(rect.y + rect.height * 0.3).toBe(300);
  });

  it("counts the margin round the centred page", () => {
    const rect = focusRect({ x: 0, y: 0 }, page, box, 2);
    expect(rect.x + rect.width / 2).toBe(10);
    expect(rect.y + rect.height * 0.3).toBe(195);
  });

  it("never zooms out past the whole page", () => {
    expect(focusRect({ x: 50, y: 50 }, page, box, 0.5).width).toBe(300);
  });
});

describe("markerDetail", () => {
  it("draws Nodes finer as the plan zooms in, up to 4x", () => {
    expect([0.5, 1, 1.49, 1.5, 2.9, 3, 20, Number.NaN].map(markerDetail)).toEqual([1, 1, 1, 2, 2, 4, 4, 1]);
  });
});

describe("fitInUse", () => {
  const page = { width: 300, height: 400 }, box = { width: 390, height: 500 };
  it("keeps the chosen fit while the view still shows it, and drops it after a pinch", () => {
    const width = setPlanZoom("width", { scale: 1, x: 0, y: 0 }, page, box);
    expect(fitInUse(width, page, box, "width")).toBe("width");
    expect(fitInUse({ ...width, scale: width.scale * 1.4 }, page, box, "width")).toBeNull();
  });
  it("finds the page fit after a page change brought the view back to it", () => {
    expect(fitInUse(setPlanZoom("page", { scale: 3, x: 0, y: 0 }, page, box), page, box, null)).toBe("page");
  });
});

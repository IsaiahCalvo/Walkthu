import { describe, expect, it } from "vitest";
import { fakePageText } from "../text-highlight/text-highlight-fixture";
import { pageWordBoxes, placeMeasureLabel } from "./measure-label-place";

const page = { w: 1_000, h: 1_000 };
const label = { text: "20' 0\"", xPct: 0.5, yPct: 0.5, angle: 0 };
const place = (over: Partial<Parameters<typeof placeMeasureLabel>[0]> = {}) =>
  placeMeasureLabel({ label, kind: "length", unitsPerPx: 1, page, room: 400, words: [], ...over });

describe("placeMeasureLabel (#771)", () => {
  it("sits just above the line, at one screen size at any zoom", () => {
    const near = place();
    expect(near.cx).toBe(500);
    expect(near.cy + near.height / 2).toBe(492);
    expect(place({ unitsPerPx: 2 }).height).toBe(near.height * 2);
  });

  it("goes under the line when a room name is above it", () => {
    const words = [{ x: 0.4, y: 0.47, width: 0.2, height: 0.02 }];
    expect(place({ words }).cy).toBe(517);
  });

  it("slides along the line when both sides of the middle have words", () => {
    const words = [
      { x: 0.46, y: 0.47, width: 0.08, height: 0.02 },
      { x: 0.46, y: 0.51, width: 0.08, height: 0.02 },
    ];
    const spot = place({ words });
    expect(Math.abs(spot.cx - 500)).toBeGreaterThan(40);
    expect(Math.abs(spot.cx - 500) + spot.width / 2).toBeLessThanOrEqual(200);
  });

  it("an area leaves its middle when a room name is there, and stays when nothing is free", () => {
    const words = [{ x: 0.4, y: 0.49, width: 0.2, height: 0.02 }];
    const spot = place({ kind: "area", room: 300, words });
    expect(Math.abs(spot.cy - 500)).toBeGreaterThanOrEqual(19);
    expect(place({ kind: "area", room: 300, words: [{ x: 0, y: 0, width: 1, height: 1 }] })).toMatchObject({ cx: 500, cy: 500 });
  });

  it("stays on the page beside an edge", () => {
    const spot = place({ label: { ...label, yPct: 0.001 } });
    expect(spot.cy - spot.height / 2).toBeGreaterThanOrEqual(0);
  });

  it("reads the plan's words as fractions of the page", () => {
    const boxes = pageWordBoxes(fakePageText());
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(1);
    }
  });
});

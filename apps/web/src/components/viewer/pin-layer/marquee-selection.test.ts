import { describe, expect, it } from "vitest";
import {
  MARQUEE_WINDOW_STROKE,
  getMarqueeDirection,
  getMarqueeRect,
  resolveMarqueeHits,
  screenBoundsToLocalBounds,
  screenPointToLocalPoint,
  type MarqueeSelectable,
} from "./marquee-selection";

const items: MarqueeSelectable[] = [
  { id: "inside", bounds: { left: 20, top: 20, right: 40, bottom: 40 } },
  { id: "touching", bounds: { left: 55, top: 30, right: 80, bottom: 50 } },
  { id: "outside", bounds: { left: 90, top: 90, right: 110, bottom: 110 } },
];

describe("marquee selection", () => {
  it("uses Survey's 1px blue window stroke", () => {
    expect(MARQUEE_WINDOW_STROKE).toBe("#3b82f6");
  });

  it("left-to-right uses window mode", () => {
    expect(getMarqueeDirection({ startX: 10, endX: 70 })).toBe("window");
  });

  it("right-to-left uses crossing mode", () => {
    expect(getMarqueeDirection({ startX: 70, endX: 10 })).toBe("crossing");
  });

  it("normalizes the rectangle regardless of drag direction", () => {
    expect(getMarqueeRect({ startX: 70, startY: 60, endX: 10, endY: 15 })).toEqual({
      left: 10,
      top: 15,
      right: 70,
      bottom: 60,
      width: 60,
      height: 45,
    });
  });

  it("window mode selects only items fully inside the box", () => {
    const selected = resolveMarqueeHits({
      marqueeRect: { left: 10, top: 10, right: 60, bottom: 60, width: 50, height: 50 },
      direction: "window",
      items,
    });

    expect(selected).toEqual(["inside"]);
  });

  it("crossing mode selects any item the box touches", () => {
    const selected = resolveMarqueeHits({
      marqueeRect: { left: 10, top: 10, right: 60, bottom: 60, width: 50, height: 50 },
      direction: "crossing",
      items,
    });

    expect(selected).toEqual(["inside", "touching"]);
  });

  it("crossing mode ignores empty space inside a stroke bounding box", () => {
    const selected = resolveMarqueeHits({
      marqueeRect: { left: 45, top: 45, right: 55, bottom: 55, width: 10, height: 10 },
      direction: "crossing",
      items: [
        {
          id: "hollow-stroke",
          bounds: { left: 10, top: 10, right: 90, bottom: 90 },
          geometry: {
            kind: "polyline",
            points: [
              { x: 10, y: 10 },
              { x: 90, y: 10 },
              { x: 90, y: 90 },
              { x: 10, y: 90 },
              { x: 10, y: 10 },
            ],
            strokeWidth: 4,
          },
        },
      ],
    });

    expect(selected).toEqual([]);
  });

  it("converts screen coordinates into the unzoomed page space", () => {
    const overlayRect = { left: 100, top: 50, width: 500, height: 400 };

    expect(
      screenPointToLocalPoint({
        clientX: 350,
        clientY: 250,
        overlayRect,
        localWidth: 1000,
        localHeight: 800,
      }),
    ).toEqual({ x: 500, y: 400 });

    expect(
      screenBoundsToLocalBounds({
        bounds: { left: 200, top: 100, right: 300, bottom: 150 },
        overlayRect,
        localWidth: 1000,
        localHeight: 800,
      }),
    ).toEqual({ left: 200, top: 100, right: 400, bottom: 200 });

    expect(
      screenPointToLocalPoint({
        clientX: 300,
        clientY: 250,
        overlayRect: { left: 100, top: 50, width: 2000, height: 1600 },
        localWidth: 1000,
        localHeight: 800,
      }),
    ).toEqual({ x: 100, y: 100 });
  });

  it("maps points and boxes on a turned page into the page's own box", () => {
    // A 200×100 local page turned 90° shows as a 100×200 screen box at (10, 20).
    const overlayRect = { left: 10, top: 20, width: 100, height: 200, rotation: 90 as const };
    expect(
      screenPointToLocalPoint({ clientX: 110, clientY: 20, overlayRect, localWidth: 200, localHeight: 100 }),
    ).toEqual({ x: 0, y: 0 });
    expect(
      screenBoundsToLocalBounds({
        bounds: { left: 60, top: 20, right: 110, bottom: 120 },
        overlayRect,
        localWidth: 200,
        localHeight: 100,
      }),
    ).toEqual({ left: 0, top: 0, right: 100, bottom: 50 });
  });
});

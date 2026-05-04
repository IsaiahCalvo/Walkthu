import { describe, expect, it } from "vitest";
import {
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
});

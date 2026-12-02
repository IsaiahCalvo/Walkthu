// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { computePopupBoundaryPadding, getPopupObstacleRects } from "./use-popup-floating-position";

function box(left: number, top: number, width: number, height: number) {
  return () =>
    ({ x: left, y: top, left, top, right: left + width, bottom: top + height, width, height, toJSON: () => ({}) }) as DOMRect;
}

describe("Node card keeps clear of the phone workspace button (#587)", () => {
  it("keeps the card's top edge below the button so Close stays tappable", () => {
    const root = document.createElement("div");
    const toggle = document.createElement("button");
    toggle.dataset.testid = "phone-right-rail-toggle";
    // 390px wide phone: 44px button at right-2 top-2 of a viewer at y=96.
    toggle.getBoundingClientRect = box(338, 104, 44, 44);
    root.appendChild(toggle);

    const obstacles = getPopupObstacleRects(root);
    expect(obstacles).toHaveLength(1);
    expect(obstacles[0].side).toBe("top");

    const padding = computePopupBoundaryPadding({
      viewport: { left: 0, top: 96, right: 390, bottom: 625, width: 390, height: 529 },
      floating: { width: 300, height: 220 },
      obstacles,
    });
    expect(96 + padding.top).toBeGreaterThan(148);
  });

  it("ignores the button where it is hidden (wider screens)", () => {
    const root = document.createElement("div");
    const toggle = document.createElement("button");
    toggle.dataset.testid = "phone-right-rail-toggle";
    toggle.getBoundingClientRect = box(0, 0, 0, 0);
    root.appendChild(toggle);
    expect(getPopupObstacleRects(root)).toHaveLength(0);
  });
});

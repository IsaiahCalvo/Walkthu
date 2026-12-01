// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { computePopupBoundaryPadding, getPopupObstacleRects } from "./use-popup-floating-position";

describe("Node card keeps clear of the tool options row (#526)", () => {
  it("counts the options row lying over the plan as a top obstacle", () => {
    const root = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.testid = "viewer-tool-subrow";
    row.getBoundingClientRect = () =>
      ({ x: 0, y: 92, left: 0, top: 92, right: 500, bottom: 140, width: 500, height: 48, toJSON: () => ({}) }) as DOMRect;
    root.appendChild(row);

    const obstacles = getPopupObstacleRects(root);
    expect(obstacles).toHaveLength(1);
    expect(obstacles[0].side).toBe("top");

    const padding = computePopupBoundaryPadding({
      viewport: { left: 0, top: 92, right: 500, bottom: 640, width: 500, height: 548 },
      floating: { width: 220, height: 160 },
      obstacles,
    });
    // The card's top edge sits below the row's bottom edge.
    expect(92 + padding.top).toBeGreaterThan(140);
  });
});

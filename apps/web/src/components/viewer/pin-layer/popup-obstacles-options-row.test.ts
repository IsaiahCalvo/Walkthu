// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { computePopupBoundaryPadding, getPopupObstacleRects } from "./use-popup-floating-position";

afterEach(() => vi.restoreAllMocks());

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

  it("counts the row where it comes to rest while it still slides in (KAL-1018)", () => {
    const root = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.testid = "viewer-tool-subrow";
    row.getBoundingClientRect = () =>
      ({ x: 0, y: 75, left: 0, top: 75, right: 500, bottom: 123, width: 500, height: 48, toJSON: () => ({}) }) as DOMRect;
    root.appendChild(row);
    const slide = vi.spyOn(window, "getComputedStyle");
    for (const translate of ["0px -17px", "0px -35.4167%"]) {
      slide.mockReturnValue({ translate } as CSSStyleDeclaration);
      const [obstacle] = getPopupObstacleRects(root);
      expect(obstacle.top).toBeCloseTo(92, 2);
      expect(obstacle.bottom).toBeCloseTo(140, 2);
    }
  });
});

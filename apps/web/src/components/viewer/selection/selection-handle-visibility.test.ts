import { describe, expect, it } from "vitest";
import { HANDLE_RADIUS } from "./handle-style";
import {
  ALL_RESIZE_HANDLES,
  CORNER_RESIZE_HANDLES,
  getAdaptiveSelectionHandleSpec,
  getSelectionHandleVisualMetrics,
} from "./selection-handle-visibility";

describe("getSelectionHandleVisualMetrics", () => {
  it("scales every metric by sqrt(inverseScale)", () => {
    const m = getSelectionHandleVisualMetrics(4);
    expect(m.scale).toBe(2);
    expect(m.cornerR).toBe(HANDLE_RADIUS * 2);
    expect(m.hPillW).toBe(56);
    expect(m.vPillH).toBe(56);
    expect(m.rotationR).toBe(20);
  });

  it("defends against invalid inverseScale", () => {
    const m = getSelectionHandleVisualMetrics(Number.NaN);
    expect(m.scale).toBe(1);
    expect(m.cornerR).toBe(HANDLE_RADIUS);
  });
});

describe("getAdaptiveSelectionHandleSpec", () => {
  it("shows all 8 handles on a large box", () => {
    const spec = getAdaptiveSelectionHandleSpec({
      bboxWidth: 300,
      bboxHeight: 200,
      inverseScale: 1,
    });
    expect(spec.tier).toBe("all");
    expect(spec.resizeHandles).toEqual(ALL_RESIZE_HANDLES);
  });

  it("drops to corners when the pills no longer fit", () => {
    const spec = getAdaptiveSelectionHandleSpec({
      bboxWidth: 30,
      bboxHeight: 30,
      inverseScale: 1,
    });
    expect(spec.tier).toBe("corners");
    expect(spec.resizeHandles).toEqual(CORNER_RESIZE_HANDLES);
  });

  it("drops to a single br handle on a tiny box", () => {
    const spec = getAdaptiveSelectionHandleSpec({
      bboxWidth: 4,
      bboxHeight: 4,
      inverseScale: 1,
    });
    expect(spec.tier).toBe("single");
    expect(spec.resizeHandles).toEqual(["br"]);
  });

  it("keeps the rotation offset clear of the top handles", () => {
    const spec = getAdaptiveSelectionHandleSpec({
      bboxWidth: 300,
      bboxHeight: 200,
      inverseScale: 1,
    });
    expect(spec.rotationOffset).toBeGreaterThanOrEqual(36);
  });
});

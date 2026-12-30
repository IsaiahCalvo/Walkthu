import { describe, expect, it } from "vitest";
import { fitHeldStroke, heldShapePreview, HOLD_TO_SHAPE_MS, HOLD_TO_SHAPE_STILL_PX } from "./hold-to-shape";
import { adjustHeldShape } from "@/vendor/survey-viewer/src/utils/heldShapeAdjust.js";

const stroke = (...points: [number, number][]) => points.flatMap(([x, y], index) => {
  const next = points[index + 1];
  return next
    ? Array.from({ length: 10 }, (_, i) => ({
        x: x + (next[0] - x) * i / 10,
        y: y + (next[1] - y) * i / 10,
      }))
    : [{ x, y }];
});

describe("hold to shape", () => {
  it("uses a 450 ms hold within 6 screen pixels", () => {
    expect(HOLD_TO_SHAPE_MS).toBe(450);
    expect(HOLD_TO_SHAPE_STILL_PX).toBe(6);
  });

  it.each([
    ["line", stroke([10, 10], [30, 21], [65, 39], [90, 50])],
    ["arrow", stroke([10, 50], [100, 50], [82, 38], [100, 50], [82, 63])],
    ["rect", stroke([5, 5], [95, 6], [96, 52], [5, 51], [5, 5])],
    ["triangle", stroke([35, 41], [60, 12], [79, 77], [10, 70], [35, 41])],
    ["ellipse", Array.from({ length: 51 }, (_, i) => ({
      x: 70 + 50 * Math.cos(i * Math.PI / 25),
      y: 70 + 30 * Math.sin(i * Math.PI / 25),
    }))],
    ["polygon", stroke([60, 5], [110, 34], [110, 91], [60, 120], [10, 91], [10, 34], [60, 5])],
  ] as const)("recognizes %s and builds its preview", (kind, points) => {
    const fit = fitHeldStroke(points);
    expect(fit?.kind).toBe(kind);
    expect(heldShapePreview(fit!)?.length).toBeGreaterThanOrEqual(2);
  });

  it("reads a tilted box with its turn, and judges size on screen, not on the page", () => {
    const box = stroke([20, 60], [120, 20], [142, 75], [42, 115], [20, 60]);
    const fit = fitHeldStroke(box);
    expect(fit?.kind).toBe("rect");
    expect(fit?.angle).toBeGreaterThan(150);
    const zoomedIn = box.map((p) => ({ x: p.x / 10, y: p.y / 10 }));
    expect(fitHeldStroke(zoomedIn)).toBeNull();
    expect(fitHeldStroke(zoomedIn, { scale: 10 })?.kind).toBe("rect");
  });

  it("keeps a dot, a backtracking line, and a scribble as freehand ink", () => {
    expect(fitHeldStroke(stroke([0, 0], [1, 1]))).toBeNull();
    expect(fitHeldStroke(stroke([0, 0], [90, 0], [0, 0], [90, 0]))).toBeNull();
    expect(fitHeldStroke(stroke([0, 0], [80, 80], [10, 53], [40, 7], [18, 88], [90, 20], [0, 0]))).toBeNull();
  });
});

describe("held shape after the snap (Survey heldShapeAdjust.js)", () => {
  it("draws a rect turned about its centre once the pen swings it", () => {
    const fit = { kind: "rect" as const, start: { x: 0, y: 0 }, end: { x: 100, y: 50 } };
    const turned = adjustHeldShape(fit, { x: 100, y: 25 }, { x: 50, y: 75 });
    expect(turned.angle).toBe(90);
    const outline = heldShapePreview(turned)!;
    expect(outline[0]!.x).toBeCloseTo(75);
    expect(outline[0]!.y).toBeCloseTo(-25);
  });
});

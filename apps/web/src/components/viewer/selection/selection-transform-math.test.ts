import { describe, expect, it } from "vitest";
import {
  applyTransformToPoint,
  clampInverseScale,
  computeResizeTransform,
  constrainMoveDelta,
  getCursorForHandle,
  MAX_VISUAL_INVERSE_SCALE,
  normalizeAngleFromRadians,
  normalizeDegrees,
  rotatePointAround,
  snapAngleToIncrement,
  snapAngleToNearest45,
  svgTransformAttribute,
  transformedBBox,
  type BBox,
} from "./selection-transform-math";

const bbox: BBox = { left: 100, top: 200, width: 60, height: 40 };

describe("normalizeAngleFromRadians", () => {
  it("maps atan2 east (0 rad) to 90° (Fabric 12-o'clock convention)", () => {
    expect(normalizeAngleFromRadians(0)).toBe(90);
  });

  it("maps atan2 north (-π/2) to 0°", () => {
    expect(normalizeAngleFromRadians(-Math.PI / 2)).toBe(0);
  });
});

describe("normalizeDegrees", () => {
  it("wraps negatives and >360 into [0, 360)", () => {
    expect(normalizeDegrees(-10)).toBe(350);
    expect(normalizeDegrees(370)).toBe(10);
    expect(normalizeDegrees(360)).toBe(0);
  });
});

describe("clampInverseScale", () => {
  it("passes through at rest and on zoom-in", () => {
    expect(clampInverseScale(1)).toBe(1);
    expect(clampInverseScale(0.4)).toBe(0.4);
  });

  it("caps extreme zoom-out and defends invalid input", () => {
    expect(clampInverseScale(9)).toBe(MAX_VISUAL_INVERSE_SCALE);
    expect(clampInverseScale(Number.NaN)).toBe(1);
    expect(clampInverseScale(-2)).toBe(1);
  });
});

describe("getCursorForHandle", () => {
  it("returns crosshair for the rotation handle", () => {
    expect(getCursorForHandle("mtr", 0)).toBe("crosshair");
  });

  it("rotates the cursor ring with the annotation angle", () => {
    expect(getCursorForHandle("tl", 0)).toBe("nwse-resize");
    expect(getCursorForHandle("tl", 90)).toBe("nesw-resize");
    expect(getCursorForHandle("mt", 0)).toBe("ns-resize");
    expect(getCursorForHandle("mt", 90)).toBe("ew-resize");
  });
});

describe("angle snapping", () => {
  it("soft-snaps only within the threshold", () => {
    expect(snapAngleToNearest45(44)).toBe(45);
    expect(snapAngleToNearest45(40)).toBe(40);
    expect(snapAngleToNearest45(358)).toBe(0);
  });

  it("hard-snaps to the given increment", () => {
    expect(snapAngleToIncrement(50, 45)).toBe(45);
    expect(snapAngleToIncrement(22, 15)).toBe(15);
    expect(snapAngleToIncrement(353, 45)).toBe(0);
  });
});

describe("constrainMoveDelta", () => {
  it("clamps the delta so the bbox stays on the page", () => {
    expect(constrainMoveDelta(bbox, -500, -500, 1000, 800)).toEqual({
      dx: -100,
      dy: -200,
    });
    expect(constrainMoveDelta(bbox, 5000, 5000, 1000, 800)).toEqual({
      dx: 1000 - 160,
      dy: 800 - 240,
    });
  });

  it("passes small deltas through unchanged", () => {
    expect(constrainMoveDelta(bbox, 5, -3, 1000, 800)).toEqual({ dx: 5, dy: -3 });
  });
});

describe("computeResizeTransform", () => {
  it("anchors the opposite corner on a br drag", () => {
    const t = computeResizeTransform({
      bbox,
      angleDeg: 0,
      handleId: "br",
      worldDx: 30,
      worldDy: 20,
      aspectLock: false,
    });
    expect(t.scaleX).toBeCloseTo(90 / 60);
    expect(t.scaleY).toBeCloseTo(60 / 40);
    expect(t.anchorX).toBe(100);
    expect(t.anchorY).toBe(200);
    // The anchored corner does not move.
    expect(applyTransformToPoint({ x: 100, y: 200 }, t)).toEqual({
      x: 100,
      y: 200,
    });
    // The dragged corner lands where the pointer went.
    const dragged = applyTransformToPoint({ x: 160, y: 240 }, t);
    expect(dragged.x).toBeCloseTo(190);
    expect(dragged.y).toBeCloseTo(260);
  });

  it("edge handles scale one axis only", () => {
    const t = computeResizeTransform({
      bbox,
      angleDeg: 0,
      handleId: "mr",
      worldDx: 15,
      worldDy: 999,
      aspectLock: false,
    });
    expect(t.scaleX).toBeCloseTo(75 / 60);
    expect(t.scaleY).toBe(1);
  });

  it("locks aspect on corner drags with Shift", () => {
    const t = computeResizeTransform({
      bbox,
      angleDeg: 0,
      handleId: "br",
      worldDx: 60, // 2x on width — dominant
      worldDy: 4,
      aspectLock: true,
    });
    expect(t.scaleX).toBeCloseTo(2);
    expect(t.scaleY).toBeCloseTo(2);
  });

  it("clamps below the minimum size instead of flipping", () => {
    const t = computeResizeTransform({
      bbox,
      angleDeg: 0,
      handleId: "br",
      worldDx: -500,
      worldDy: -500,
      aspectLock: false,
    });
    expect(t.scaleX).toBeCloseTo(8 / 60);
    expect(t.scaleY).toBeCloseTo(8 / 40);
  });

  it("respects rotation: the pointer delta maps into the local frame", () => {
    // Square rotated 90°: dragging the (local) right edge handle in world
    // space now means dragging DOWN on screen.
    const square: BBox = { left: 0, top: 0, width: 100, height: 100 };
    const t = computeResizeTransform({
      bbox: square,
      angleDeg: 90,
      handleId: "mr",
      worldDx: 0,
      worldDy: 50, // straight down in world space
      aspectLock: false,
    });
    // World-down = local +x at 90° rotation, so width grows.
    expect(t.scaleX).toBeCloseTo(1.5);
    expect(t.scaleY).toBe(1);
    // The anchored local-left-edge midpoint (world position at 90°) is fixed.
    const anchorWorld = rotatePointAround({ x: 0, y: 50 }, 90, 50, 50);
    const moved = applyTransformToPoint(anchorWorld, t);
    expect(moved.x).toBeCloseTo(anchorWorld.x);
    expect(moved.y).toBeCloseTo(anchorWorld.y);
  });
});

describe("applyTransformToPoint", () => {
  it("applies move", () => {
    expect(
      applyTransformToPoint({ x: 1, y: 2 }, { kind: "move", dx: 3, dy: -1 }),
    ).toEqual({ x: 4, y: 1 });
  });

  it("applies rotation around the pivot", () => {
    const p = applyTransformToPoint(
      { x: 10, y: 0 },
      { kind: "rotate", angleDeg: 90, cx: 0, cy: 0 },
    );
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });
});

describe("svgTransformAttribute", () => {
  it("serializes each transform kind", () => {
    expect(svgTransformAttribute({ kind: "move", dx: 3, dy: 4 })).toBe(
      "translate(3 4)",
    );
    expect(
      svgTransformAttribute({ kind: "rotate", angleDeg: 45, cx: 1, cy: 2 }),
    ).toBe("rotate(45 1 2)");
    expect(
      svgTransformAttribute({
        kind: "resize",
        scaleX: 2,
        scaleY: 3,
        anchorX: 10,
        anchorY: 20,
        angleDeg: 0,
        centerX: 0,
        centerY: 0,
      }),
    ).toBe("translate(10 20) scale(2 3) translate(-10 -20)");
  });
});

describe("transformedBBox", () => {
  it("shifts on move and scales around the anchor on resize", () => {
    expect(transformedBBox(bbox, { kind: "move", dx: 10, dy: -5 })).toEqual({
      left: 110,
      top: 195,
      width: 60,
      height: 40,
    });
    const resized = transformedBBox(bbox, {
      kind: "resize",
      scaleX: 2,
      scaleY: 0.5,
      anchorX: 100,
      anchorY: 200,
      angleDeg: 0,
      centerX: 130,
      centerY: 220,
    });
    expect(resized).toEqual({ left: 100, top: 200, width: 120, height: 20 });
  });

  it("returns the bbox unchanged for rotate (angle handled by the overlay)", () => {
    expect(
      transformedBBox(bbox, { kind: "rotate", angleDeg: 30, cx: 0, cy: 0 }),
    ).toEqual(bbox);
  });
});

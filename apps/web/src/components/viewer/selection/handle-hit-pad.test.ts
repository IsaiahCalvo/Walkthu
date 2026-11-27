import { describe, expect, it } from "vitest";
import {
  addVertexHandleStyle,
  cornerHandleStyle,
  edgeHandleStyle,
  pointHandleStyle,
  rotateHandleStyle,
  secondaryHandleStyle,
} from "./selection-handle-look";

type Style = Record<string, unknown>;
// Total grab area across one axis, CSS px: the drawn grabber plus the pad on both sides.
const across = (style: Style, axis: "x" | "y", kind: "" | "coarse-" | "pen-") =>
  parseFloat(String(style[axis === "x" ? "width" : "height"])) +
  2 * parseFloat(String(style[`--handle-hit-pad-${kind}${axis}`]));

describe("handle hit pads, as Survey handleHitPad.js", () => {
  const origin = { x: 0, y: 0 };

  it("gives a pen 32px across a corner or point dot, between the mouse and finger pads", () => {
    for (const style of [cornerHandleStyle(origin, 1), pointHandleStyle(origin, 1)] as Style[]) {
      expect(across(style, "x", "")).toBeCloseTo(20.5);
      expect(across(style, "x", "pen-")).toBeCloseTo(32);
      expect(across(style, "y", "pen-")).toBeCloseTo(32);
      expect(across(style, "x", "coarse-")).toBeCloseTo(44.5);
    }
  });

  it("gives a pen 32px across the small dots too", () => {
    for (const style of [
      secondaryHandleStyle(origin, 1),
      addVertexHandleStyle(origin, 1),
      rotateHandleStyle(origin, 1),
    ] as Style[]) {
      expect(across(style, "x", "pen-")).toBeCloseTo(32);
      expect(across(style, "y", "pen-")).toBeCloseTo(32);
    }
  });

  it("gives a pen at least 32px each way on an edge pill, keeping the mouse pad on its long side", () => {
    const flat = edgeHandleStyle(origin, "h", 1) as Style;
    expect(across(flat, "x", "pen-")).toBeCloseTo(across(flat, "x", ""));
    expect(across(flat, "y", "pen-")).toBeCloseTo(32);
    const tall = edgeHandleStyle(origin, "v", 1) as Style;
    expect(across(tall, "x", "pen-")).toBeCloseTo(32);
    expect(across(tall, "y", "pen-")).toBeCloseTo(across(tall, "y", ""));
  });

  it("stays the same size on screen at any zoom", () => {
    const zoomed = cornerHandleStyle(origin, 2) as Style;
    expect(across(zoomed, "x", "pen-")).toBeCloseTo(64);
  });
});

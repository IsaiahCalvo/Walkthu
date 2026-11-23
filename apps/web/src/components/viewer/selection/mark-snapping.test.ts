import { describe, expect, it } from "vitest";
import {
  findSnapOffset,
  isSnapToggleKey,
  moveFeatures,
  moveGuides,
  snapMove,
  snapResize,
  unionSnapBox,
} from "./mark-snapping";

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
const key = (over: Partial<Parameters<typeof isSnapToggleKey>[0]>) => ({
  key: "S",
  code: "KeyS",
  shiftKey: true,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...over,
});

describe("mark snapping (Survey's numbers)", () => {
  it("pulls a moved box's edge onto another mark's edge within the threshold", () => {
    const target = box(200, 50, 100, 100);
    // The moved box's left edge would sit 4 px right of the target's left edge.
    const snapped = snapMove(box(0, 300, 50, 50), 204, 0, [target], 6);
    expect(snapped).toEqual({ dx: 200, dy: 0 });
  });

  it("lets a box go when nothing is close enough", () => {
    expect(snapMove(box(0, 300, 50, 50), 190, 0, [box(260, 50, 100, 100)], 6)).toEqual({ dx: 190, dy: 0 });
  });

  it("lines up centres with centres only", () => {
    const features = moveFeatures(box(0, 0, 40, 40));
    // Target centre x = 23: only our centre (20) is within 6 px of it.
    const offset = findSnapOffset(features, [box(13, 100, 20, 20)], 6);
    expect(offset.snappedX).toBe(true);
    expect(offset.dx).toBe(3);
  });

  it("draws one guide for an edge that lines up, spanning both marks", () => {
    const guides = moveGuides(box(0, 300, 50, 50), 200, 0, [box(200, 50, 100, 100)]);
    expect(guides?.lines).toContainEqual({ axis: "x", value: 200, min: 50, max: 350 });
    expect(guides?.points.length).toBeGreaterThan(0);
  });

  it("snaps a dragged corner's edges and keeps proportions when asked", () => {
    const free = snapResize(
      box(0, 0, 100, 100),
      { anchorX: 0, anchorY: 0, scaleX: 1.97, scaleY: 1.5 },
      { x: "right", y: "bottom" },
      false,
      [box(200, 400, 10, 10)],
      6,
    );
    expect(free.scaleX).toBeCloseTo(2);
    expect(free.scaleY).toBe(1.5);
    const kept = snapResize(
      box(0, 0, 100, 100),
      { anchorX: 0, anchorY: 0, scaleX: 1.97, scaleY: 1.97 },
      { x: "right", y: "bottom" },
      true,
      [box(200, 400, 10, 10)],
      6,
    );
    expect(kept.scaleX).toBeCloseTo(2);
    expect(kept.scaleY).toBeCloseTo(2);
  });

  it("joins boxes for a pick of several marks", () => {
    expect(unionSnapBox([box(0, 0, 10, 10), null, box(20, 5, 10, 30)])).toEqual(box(0, 0, 30, 35));
  });

  it("toggles on Shift+S only", () => {
    expect(isSnapToggleKey(key({}))).toBe(true);
    expect(isSnapToggleKey(key({ shiftKey: false, key: "s" }))).toBe(false);
    expect(isSnapToggleKey(key({ ctrlKey: true }))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { clearPosition } from "./clear-menu-placement";

const canvas = { left: 100, top: 80, right: 700, bottom: 480 };
const size = { width: 160, height: 36 };

describe("selection menu placement", () => {
  it("moves beside a tall selection when both ends reach the canvas edges", () => {
    const mark = { left: 230, top: 80, right: 470, bottom: 480 };
    const placed = clearPosition(canvas, size, { left: 280, top: 90 }, [mark]);
    expect(placed).toEqual({ left: 474, top: 90, height: 36 });
  });

  it("keeps the requested position when it clears the knee and tip", () => {
    const mark = { left: 200, top: 150, right: 450, bottom: 320 };
    const below = { left: 245, top: 338 };
    expect(clearPosition(canvas, size, below, [mark])).toEqual({ ...below, height: 36 });
  });

  it("scrolls a tall panel in the gap between the mark and the toolbar", () => {
    const mark = { left: 100, top: 80, right: 700, bottom: 240 };
    const bar = { left: 100, top: 340, right: 700, bottom: 480 };
    const desired = { left: 180, top: 175 };
    const card = { width: 196, height: 184 };
    expect(clearPosition(canvas, card, desired, [bar, mark])).toBeNull();
    expect(clearPosition(canvas, card, desired, [bar, mark], true)).toEqual({
      left: 180, top: 244, height: 92,
    });
  });

  it("does not put a control over a mark that fills the available space", () => {
    expect(clearPosition(canvas, size, { left: 380, top: 120 }, [canvas], true)).toBeNull();
  });
});

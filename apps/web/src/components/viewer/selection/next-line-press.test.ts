import { describe, expect, it } from "vitest";
import { pressOnLayer, startsNextLine } from "./next-line-press";

describe("a press on the end of the picked line (Survey #1130)", () => {
  it("draws the next line for a finger or a pen, under Line and Arrow", () => {
    for (const tool of ["shape-line", "shape-arrow"]) {
      for (const pointer of ["touch", "pen"]) {
        expect(startsNextLine(tool, pointer, 0)).toBe(true);
        expect(startsNextLine(tool, pointer, 1)).toBe(true);
      }
    }
  });

  it("leaves the end to a mouse, the bend to everyone, and both to the other tools", () => {
    expect(startsNextLine("shape-line", "mouse", 1)).toBe(false);
    expect(startsNextLine("shape-line", "touch", 2)).toBe(false);
    expect(startsNextLine("select", "touch", 1)).toBe(false);
    expect(startsNextLine("shape-rect", "pen", 0)).toBe(false);
  });

  it("hands the layer the same press, taken on the layer", () => {
    const button = new EventTarget();
    const layer = new EventTarget();
    const press = { currentTarget: button, pointerId: 7, clientX: 12 };
    const handed = pressOnLayer(press, layer);
    expect(handed.currentTarget).toBe(layer);
    expect(handed.pointerId).toBe(7);
    expect(handed.clientX).toBe(12);
    expect(press.currentTarget).toBe(button);
  });
});

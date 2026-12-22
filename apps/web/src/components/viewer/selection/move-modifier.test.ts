import { describe, expect, it } from "vitest";
import { isCtrlLassoPress } from "./move-modifier";

describe("isCtrlLassoPress", () => {
  const mouse = { pointerType: "mouse", button: 0 };

  it("lassos a Ctrl mouse drag under Box Select on Windows", () => {
    expect(isCtrlLassoPress({ ...mouse, ctrlKey: true }, "rectangle", false)).toBe(true);
  });

  it("lassos a Command mouse drag under Box Select on a Mac", () => {
    expect(isCtrlLassoPress({ ...mouse, metaKey: true }, "rectangle", true)).toBe(true);
    expect(isCtrlLassoPress({ ...mouse, ctrlKey: true }, "rectangle", true)).toBe(false);
  });

  it("keeps a plain drag, Ctrl+Alt, touch, pen and other buttons a box", () => {
    expect(isCtrlLassoPress(mouse, "rectangle", false)).toBe(false);
    expect(isCtrlLassoPress({ ...mouse, ctrlKey: true, altKey: true }, "rectangle", false)).toBe(false);
    expect(isCtrlLassoPress({ pointerType: "touch", button: 0, ctrlKey: true }, "rectangle", false)).toBe(false);
    expect(isCtrlLassoPress({ pointerType: "pen", button: 0, ctrlKey: true }, "rectangle", false)).toBe(false);
    expect(isCtrlLassoPress({ pointerType: "mouse", button: 2, ctrlKey: true }, "rectangle", false)).toBe(false);
  });

  it("treats a mouse event with no pointerType as a mouse", () => {
    expect(isCtrlLassoPress({ button: 0, ctrlKey: true }, "rectangle", false)).toBe(true);
  });

  it("does nothing outside Box Select", () => {
    expect(isCtrlLassoPress({ ...mouse, ctrlKey: true }, "lasso", false)).toBe(false);
    expect(isCtrlLassoPress({ ...mouse, ctrlKey: true }, "text", false)).toBe(false);
  });
});

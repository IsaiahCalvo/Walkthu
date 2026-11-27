import { describe, expect, it } from "vitest";
import {
  HANDLE_HIT_PAD_COARSE_PX,
  HANDLE_HIT_PAD_FINE_PX,
  HANDLE_HIT_PAD_PEN_PX,
  getHandleHitPadPx,
  handleHitPadSidePx,
  resolveHitPointerKind,
} from "./selection-handle-hit-pad";

describe("selection handle hit pads (Survey handleHitPad.js)", () => {
  it("maps mouse / pen / touch to Survey's pad sizes", () => {
    expect(getHandleHitPadPx("mouse")).toBe(HANDLE_HIT_PAD_FINE_PX);
    expect(getHandleHitPadPx("pen")).toBe(HANDLE_HIT_PAD_PEN_PX);
    expect(getHandleHitPadPx("touch")).toBe(HANDLE_HIT_PAD_COARSE_PX);
    expect(getHandleHitPadPx(false)).toBe(HANDLE_HIT_PAD_FINE_PX);
    expect(getHandleHitPadPx(true)).toBe(HANDLE_HIT_PAD_COARSE_PX);
  });

  it("keeps a mouse pad at least the visible grabber plus a 4px margin", () => {
    expect(handleHitPadSidePx(11, "mouse")).toBe(HANDLE_HIT_PAD_FINE_PX);
    expect(handleHitPadSidePx(20, "mouse")).toBe(28);
    expect(handleHitPadSidePx(11, "pen")).toBe(HANDLE_HIT_PAD_PEN_PX);
    expect(handleHitPadSidePx(11, "touch")).toBe(HANDLE_HIT_PAD_COARSE_PX);
  });

  it("treats unknown kinds as a mouse", () => {
    expect(resolveHitPointerKind("eraser")).toBe("mouse");
    expect(resolveHitPointerKind(undefined)).toBe("mouse");
  });
});

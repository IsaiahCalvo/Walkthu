import { describe, expect, it } from "vitest";
import {
  getPopupScaleFactors,
  getPopupTransformOrigin,
  MIN_POPUP_SCALE,
} from "./use-popup-floating-position";

describe("popup floating position helpers", () => {
  it("shrinks the popup with the drawing, but never below a readable size, and never past full", () => {
    expect(getPopupScaleFactors(0)).toEqual({
      pinVisualScale: 0.01,
      popupScale: MIN_POPUP_SCALE,
    });
    expect(getPopupScaleFactors(0.5)).toEqual({
      pinVisualScale: 0.5,
      popupScale: MIN_POPUP_SCALE,
    });
    expect(getPopupScaleFactors(0.9).popupScale).toBe(0.9);
    expect(getPopupScaleFactors(4)).toEqual({
      pinVisualScale: 4,
      popupScale: 1,
    });
  });

  it("keeps the popup full size on a phone, whatever the zoom", () => {
    expect(getPopupScaleFactors(0.25, true)).toEqual({
      pinVisualScale: 0.25,
      popupScale: 1,
    });
    expect(getPopupScaleFactors(4, true).popupScale).toBe(1);
  });

  it("anchors scale from the side nearest the pin", () => {
    expect(getPopupTransformOrigin("top")).toBe("50% 100%");
    expect(getPopupTransformOrigin("top-start")).toBe("50% 100%");
    expect(getPopupTransformOrigin("bottom")).toBe("50% 0%");
    expect(getPopupTransformOrigin("left-end")).toBe("100% 50%");
    expect(getPopupTransformOrigin("right")).toBe("0% 50%");
  });
});

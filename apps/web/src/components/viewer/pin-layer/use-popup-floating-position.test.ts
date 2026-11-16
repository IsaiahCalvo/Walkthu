import { describe, expect, it } from "vitest";
import {
  getPopupScaleFactors,
  getPopupTransformOrigin,
} from "./use-popup-floating-position";

describe("popup floating position helpers", () => {
  it("keeps popup scale capped while matching pin visual scale behavior", () => {
    expect(getPopupScaleFactors(0)).toEqual({
      pinVisualScale: 0.01,
      popupScale: 0.01,
    });
    expect(getPopupScaleFactors(0.5)).toEqual({
      pinVisualScale: 0.5,
      popupScale: 0.5,
    });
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

import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  clampZoomPercent,
  getFitLabel,
  getRailFitMenuStyle,
  getSelectedFitMode,
  normalizePageNumberInput,
  normalizeZoomPercentInput,
} from "./zoom-controls-model";

describe("zoom controls model", () => {
  it("keeps fit labels and selected fit mode stable", () => {
    expect(getFitLabel("fit-width")).toBe("Fit Width");
    expect(getFitLabel("custom")).toBe("Fit Page");
    expect(getSelectedFitMode("fit-height")).toBe("fit-height");
    expect(getSelectedFitMode("custom")).toBe("fit-page");
  });

  it("normalizes zoom percent input to numeric bounds", () => {
    expect(clampZoomPercent(1)).toBe(MIN_ZOOM_PERCENT);
    expect(clampZoomPercent(9999)).toBe(MAX_ZOOM_PERCENT);
    expect(clampZoomPercent(125)).toBe(125);
    expect(normalizeZoomPercentInput("A12B")).toBe("12");
    expect(normalizeZoomPercentInput("99999")).toBe(String(MAX_ZOOM_PERCENT));
    expect(normalizeZoomPercentInput("")).toBe("");
  });

  it("keeps the page indicator input inside the available page range", () => {
    expect(normalizePageNumberInput("A12B", 20)).toBe("12");
    expect(normalizePageNumberInput("999", 20)).toBe("20");
    expect(normalizePageNumberInput("0", 20)).toBe("");
    expect(normalizePageNumberInput("", 20)).toBe("");
  });

  it("positions the rail fit menu inside viewport gutters", () => {
    const rect = {
      left: 4,
      top: 80,
      bottom: 112,
      width: 92,
    } as DOMRect;

    expect(getRailFitMenuStyle({ buttonRect: rect, railOpen: true })).toMatchObject({
      left: 8,
      top: 96,
      width: 92,
    });
    expect(getRailFitMenuStyle({ buttonRect: rect, railOpen: false })).toMatchObject({
      left: 8,
      top: 96,
      width: 144,
    });
    expect(getRailFitMenuStyle({ buttonRect: { ...rect, top: 500, bottom: 544 } as DOMRect, railOpen: false, menuHeight: 138 })).toMatchObject({
      top: 406,
      width: 144,
    });
  });
});

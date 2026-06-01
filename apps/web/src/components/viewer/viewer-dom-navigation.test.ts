import { describe, expect, it } from "vitest";
import {
  SEARCH_RESULT_MIN_SCALE,
  transformForPageJump,
  transformForSearchResult,
} from "./viewer-dom-navigation";

describe("viewer DOM navigation", () => {
  it("centers page jump targets horizontally and applies the top inset", () => {
    expect(
      transformForPageJump({
        offset: { left: 200, top: 100 },
        targetWidth: 400,
        viewportWidth: 1000,
        viewportHeight: 800,
        layerWidth: 1200,
        layerHeight: 1400,
        currentScale: 1,
      }),
    ).toEqual({ tx: 0, ty: -76, scale: 1 });
  });

  it("clamps page jumps to large-content pan bounds", () => {
    expect(
      transformForPageJump({
        offset: { left: 900, top: 900 },
        targetWidth: 400,
        viewportWidth: 1000,
        viewportHeight: 800,
        layerWidth: 1200,
        layerHeight: 1400,
        currentScale: 2,
      }),
    ).toEqual({ tx: -1400, ty: -1776, scale: 2 });
  });

  it("zooms search hits to at least the search result scale", () => {
    const next = transformForSearchResult({
      offset: { left: 100, top: 200 },
      bounds: { centerX: 50, centerY: 75 },
      viewportWidth: 1000,
      viewportHeight: 800,
      layerWidth: 1200,
      layerHeight: 1400,
      currentScale: 1,
    });

    expect(next.scale).toBe(SEARCH_RESULT_MIN_SCALE);
    expect(next).toEqual({ tx: 0, ty: -12.5, scale: SEARCH_RESULT_MIN_SCALE });
  });
});

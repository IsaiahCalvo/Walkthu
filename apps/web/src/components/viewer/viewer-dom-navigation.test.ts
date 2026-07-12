// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  getElementOffsetWithinLayer,
  getNavigationLayerSize,
  SEARCH_RESULT_MIN_SCALE,
  transformForPageJump,
  transformForSearchResult,
} from "./viewer-dom-navigation";

describe("viewer DOM navigation", () => {
  it("includes an explicitly centered PDF page's visual inline offset", () => {
    const layer = document.createElement("div");
    const column = document.createElement("div");
    const page = document.createElement("div");
    page.dataset.pdfPageInlineOffset = "-384";
    Object.defineProperties(column, {
      offsetLeft: { value: 200 },
      offsetTop: { value: 100 },
      offsetParent: { value: layer },
    });
    Object.defineProperties(page, {
      offsetLeft: { value: 0 },
      offsetTop: { value: 300 },
      offsetParent: { value: column },
    });
    column.append(page);
    layer.append(column);

    expect(getElementOffsetWithinLayer(page, layer)).toEqual({
      left: -184,
      top: 400,
    });
  });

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

  it("uses the live 36-page extent when jumping to visible page 20", () => {
    const layer = {
      offsetWidth: 612,
      offsetHeight: 33_360,
      scrollWidth: 612,
      scrollHeight: 33_360,
    } as HTMLElement;
    const layerSize = getNavigationLayerSize(layer, {
      w: 612,
      h: 17_452,
    });
    const targetTop = 18_168;

    const next = transformForPageJump({
      offset: { left: 0, top: targetTop },
      targetWidth: 612,
      viewportWidth: 1_000,
      viewportHeight: 628,
      layerWidth: layerSize.w,
      layerHeight: layerSize.h,
      currentScale: 1,
    });

    expect(next.ty + targetTop).toBe(24);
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

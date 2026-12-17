// KAL-953: Walkthru's zoom stops where Survey's does
// (PdfjsViewerContainer.jsx:174-179, docs/VIEWER-PAN-ZOOM-RULES.md rule 5),
// and its deep-zoom raster stays inside its budget all the way there.

import { describe, expect, it } from "vitest";
import {
  SURVEY_ABSOLUTE_MIN_SCALE,
  SURVEY_DESK_MAX_SCALE,
  SURVEY_PHONE_MAX_SCALE,
  clampToZoomLimits,
  zoomLimitsFor,
} from "./viewer-zoom-limits";
import { FIT_MARGIN_PX } from "./viewer-fit";
import { MAX_SCALE, MIN_SCALE } from "./viewer-transform";
import { planHighFidelityTiles } from "./pdf-high-fidelity-tiles";
import { MAX_BITMAP_PX, MAX_FULL_PAGE_SHARP_BITMAP_PIXELS, PDF_DPI_FACTOR } from "./pdf-render-math";

describe("zoom limits", () => {
  it("are Survey's: 1% to 4000% on the desk, 800% on a phone", () => {
    expect(SURVEY_ABSOLUTE_MIN_SCALE).toBe(0.01);
    expect(SURVEY_DESK_MAX_SCALE).toBe(40);
    expect(SURVEY_PHONE_MAX_SCALE).toBe(8);
    expect(MIN_SCALE).toBe(0.01);
    expect(MAX_SCALE).toBe(40);
    expect(zoomLimitsFor({ viewportWidth: 1200, pageWidths: [800], phone: false }).max).toBe(40);
    expect(zoomLimitsFor({ viewportWidth: 390, pageWidths: [800], phone: true }).max).toBe(8);
  });

  it("stop zooming out at a quarter of fit width, the widest sheet's", () => {
    const fitWidth = 1200 - FIT_MARGIN_PX * 2;
    const limits = zoomLimitsFor({ viewportWidth: 1200, pageWidths: [612, 2448, 816], phone: false });
    expect(limits.min).toBeCloseTo((fitWidth / 2448) * 0.25, 10);
  });

  it("never go under 1%, however wide the sheet", () => {
    const limits = zoomLimitsFor({ viewportWidth: 390, pageWidths: [200_000], phone: true });
    expect(limits.min).toBe(0.01);
  });

  it("fall back to 1% before any page is laid out", () => {
    expect(zoomLimitsFor({ viewportWidth: 0, pageWidths: [], phone: false }).min).toBe(0.01);
  });

  it("clamp a scale into the range", () => {
    expect(clampToZoomLimits(50, { min: 0.1, max: 40 })).toBe(40);
    expect(clampToZoomLimits(0.01, { min: 0.1, max: 40 })).toBe(0.1);
    expect(clampToZoomLimits(2, { min: 0.1, max: 40 })).toBe(2);
  });
});

describe("the raster budget at 4000%", () => {
  // A 36 x 24 in sheet, the largest Walkthru sees, on a 4K desk at DPR 2.
  const pageW = 36 * 72 * PDF_DPI_FACTOR;
  const pageH = 24 * 72 * PDF_DPI_FACTOR;
  const viewport = { left: 0, top: 0, right: 3840, bottom: 2160, width: 3840, height: 2160 };

  for (const scale of [1, 14, 20, 40]) {
    it(`keeps one detail tile inside its pixel budget at ${scale * 100}%`, () => {
      const pageRect = {
        left: -pageW * scale * 0.4,
        top: -pageH * scale * 0.4,
        width: pageW * scale,
        height: pageH * scale,
        right: -pageW * scale * 0.4 + pageW * scale,
        bottom: -pageH * scale * 0.4 + pageH * scale,
      };
      const plan = planHighFidelityTiles({
        pageRect,
        viewportRect: viewport,
        pageNaturalWidth: pageW,
        userScale: scale,
        settledRasterScale: 1,
        devicePixelRatio: 2,
        settledRasterDpr: 2,
      });
      if (plan.kind !== "tiles") {
        expect(scale).toBe(1);
        return;
      }
      expect(plan.tiles).toHaveLength(1);
      const [tile] = plan.tiles;
      expect(tile.bitmapWidth).toBeLessThanOrEqual(MAX_BITMAP_PX + 1);
      expect(tile.bitmapHeight).toBeLessThanOrEqual(MAX_BITMAP_PX + 1);
      expect(tile.bitmapWidth * tile.bitmapHeight).toBeLessThanOrEqual(MAX_FULL_PAGE_SHARP_BITMAP_PIXELS * 1.01);
    });
  }
});

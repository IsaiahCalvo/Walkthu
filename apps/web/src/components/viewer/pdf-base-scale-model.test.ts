import { describe, expect, it } from "vitest";
import { PDF_DPI_FACTOR } from "./pdf-render-math";
import {
  getPdfBaseScaleLayout,
  getPdfBaseScaleMetrics,
  getPdfCssSizeFromOriginalSize,
  getPdfPageColumnAlignment,
} from "./pdf-base-scale-model";

describe("PDF base scale model", () => {
  it("uses shimmer dimensions until the natural page size is known", () => {
    expect(
      getPdfBaseScaleLayout({
        naturalSize: null,
        userScale: 1.5,
        cheapPageRasterScale: 2,
        shimmerWidth: 612,
        shimmerHeight: 792,
      }),
    ).toEqual({
      outerWidth: 918,
      outerHeight: 1188,
      innerNaturalW: 612,
      innerNaturalH: 792,
      renderWidth: 1224,
      renderHeight: 1584,
      ratio: 0.75,
    });
  });

  it("sizes the render box from the natural page size when available", () => {
    expect(
      getPdfBaseScaleLayout({
        naturalSize: { width: 800, height: 1000 },
        userScale: 1.25,
        cheapPageRasterScale: 2,
        shimmerWidth: 612,
        shimmerHeight: 792,
      }),
    ).toEqual({
      outerWidth: 1000,
      outerHeight: 1250,
      innerNaturalW: 800,
      innerNaturalH: 1000,
      renderWidth: 1600,
      renderHeight: 2000,
      ratio: 0.625,
    });
  });

  it("caps safe raster scale but keeps the cheap page raster fixed", () => {
    const metrics = getPdfBaseScaleMetrics({
      baseScale: 14,
      devicePixelRatio: 2,
      originalSize: { width: 612, height: 2000 },
      naturalSize: { width: 816, height: 2666.67 },
      initialBaseScale: 2,
      pixelBudget: { basePixels: 50_000_000, sharpPixels: 24_000_000 },
    });

    expect(metrics.safeRasterScale).toBeLessThan(14);
    expect(metrics.cheapPageRasterScale).toBe(2);
    expect(metrics.effectiveVisibleDpr).toBe(2);
    expect(metrics.fullPageSharpRasterScale).toBeLessThanOrEqual(
      metrics.safeRasterScale,
    );
  });

  it("keeps a drawing sheet's page canvas inside the pixel budget", () => {
    // 36 x 24 in sheet: 3456 x 2304 CSS px.
    const sheet = { width: 3456, height: 2304 };
    const metrics = getPdfBaseScaleMetrics({
      baseScale: 2.2,
      devicePixelRatio: 2,
      originalSize: { width: 2592, height: 1728 },
      naturalSize: sheet,
      initialBaseScale: 2,
      pixelBudget: { basePixels: 4_000_000, sharpPixels: 8_000_000 },
    });
    const basePixels =
      sheet.width * sheet.height * (metrics.cheapPageRasterScale * 2) ** 2;
    expect(basePixels).toBeLessThanOrEqual(4_000_001);
    const sharpPixels =
      sheet.width * sheet.height * (metrics.fullPageSharpRasterScale * 2) ** 2;
    expect(sharpPixels).toBeLessThanOrEqual(8_000_001);
  });

  it("sizes the page canvas budget from the layout size before the page loads", () => {
    const metrics = getPdfBaseScaleMetrics({
      baseScale: 2.2,
      devicePixelRatio: 1,
      originalSize: null,
      naturalSize: null,
      layoutSize: { width: 3456, height: 2304 },
      initialBaseScale: 2,
      pixelBudget: { basePixels: 8_000_000, sharpPixels: 16_000_000 },
    });
    expect(metrics.cheapPageRasterScale).toBeCloseTo(
      Math.sqrt(8_000_000 / (3456 * 2304)),
    );
  });

  it("leaves a letter page's canvas at the preferred scale", () => {
    const metrics = getPdfBaseScaleMetrics({
      baseScale: 2.2,
      devicePixelRatio: 1,
      originalSize: { width: 612, height: 792 },
      naturalSize: { width: 816, height: 1056 },
      initialBaseScale: 2,
      pixelBudget: { basePixels: 8_000_000, sharpPixels: 16_000_000 },
    });
    expect(metrics.cheapPageRasterScale).toBe(2);
  });

  it("inflates PDF point size to CSS pixels", () => {
    expect(
      getPdfCssSizeFromOriginalSize({
        originalWidth: 612,
        originalHeight: 792,
      }),
    ).toEqual({
      width: 612 * PDF_DPI_FACTOR,
      height: 792 * PDF_DPI_FACTOR,
    });
  });

  it("centers pages around a fixed document-column origin", () => {
    expect(
      getPdfPageColumnAlignment({
        columnWidth: 1_632,
        pageWidth: 800,
      }),
    ).toEqual({ inlineOffset: 416, transform: "translateX(416px)" });

    expect(
      getPdfPageColumnAlignment({
        columnWidth: 1_632,
        pageWidth: 2_400,
      }),
    ).toEqual({ inlineOffset: -384, transform: "translateX(-384px)" });
  });
  it("keeps the retained canvas no sharper than a page fitted to the screen", () => {
    const sheet = { width: 3456, height: 2304 };
    const metrics = getPdfBaseScaleMetrics({
      baseScale: 0.8,
      devicePixelRatio: 1,
      originalSize: { width: 2592, height: 1728 },
      naturalSize: sheet,
      initialBaseScale: 2,
      pixelBudget: { basePixels: 8_000_000, sharpPixels: 16_000_000 },
      screenSize: { width: 1440, height: 900 },
    });
    expect(metrics.cheapPageRasterScale).toBeCloseTo(1440 / 3456);
    expect(metrics.fullPageSharpRasterScale).toBeCloseTo(0.8);
  });
});

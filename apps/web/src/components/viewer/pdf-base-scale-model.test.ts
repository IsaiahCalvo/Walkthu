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
    });

    expect(metrics.safeRasterScale).toBeLessThan(14);
    expect(metrics.cheapPageRasterScale).toBe(2);
    expect(metrics.effectiveVisibleDpr).toBe(2);
    expect(metrics.fullPageSharpRasterScale).toBeLessThanOrEqual(
      metrics.safeRasterScale,
    );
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
});

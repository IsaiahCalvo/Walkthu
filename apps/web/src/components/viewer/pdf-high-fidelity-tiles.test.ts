import { describe, expect, it } from "vitest";
import {
  HIGH_FIDELITY_TILE_OVERSAMPLE,
  planHighFidelityTiles,
} from "./pdf-high-fidelity-tiles";

function rect({
  left,
  top,
  width,
  height,
}: {
  left: number;
  top: number;
  width: number;
  height: number;
}) {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

describe("PDF high-fidelity tile planning", () => {
  it("does not plan tiles when the full-page raster is already sufficient", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 0, top: 0, width: 1200, height: 1600 }),
      viewportRect: rect({ left: 0, top: 0, width: 800, height: 600 }),
      pageNaturalWidth: 600,
      userScale: 2,
      settledRasterScale: 2,
    });

    expect(plan).toEqual({
      kind: "full-page-sufficient",
      displayedScale: 2,
      baseQualityRatio: 1,
    });
  });

  it("does not plan tiles for an offscreen page", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 1000, top: 0, width: 1200, height: 1600 }),
      viewportRect: rect({ left: 0, top: 0, width: 800, height: 600 }),
      pageNaturalWidth: 600,
      userScale: 2,
      settledRasterScale: 1,
    });

    expect(plan.kind).toBe("offscreen");
  });

  it("clamps the buffered visible region to the page and creates a stable key", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 100, top: 50, width: 1200, height: 1600 }),
      viewportRect: rect({ left: 0, top: 0, width: 800, height: 600 }),
      pageNaturalWidth: 600,
      userScale: 2,
      settledRasterScale: 1,
      bufferPx: 160,
    });

    expect(plan.kind).toBe("tiles");
    if (plan.kind !== "tiles") return;

    expect(plan.regionKey).toBe("0:0:860:710:200");
    expect(plan.regionWidthPx).toBe(860);
    expect(plan.regionHeightPx).toBe(710);
    expect(plan.tiles).toHaveLength(1);
    expect(plan.tiles[0]?.leftPx).toBe(0);
    expect(plan.tiles[0]?.topPx).toBe(0);
    expect(plan.tiles[0]?.rightPx).toBe(860);
    expect(plan.tiles[0]?.bottomPx).toBe(710);
  });

  it("converts visible pixels to natural tile dimensions and bitmap size", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 0, top: 0, width: 1200, height: 1600 }),
      viewportRect: rect({ left: 200, top: 100, width: 400, height: 300 }),
      pageNaturalWidth: 600,
      userScale: 2,
      settledRasterScale: 1,
      bufferPx: 100,
    });

    expect(plan.kind).toBe("tiles");
    if (plan.kind !== "tiles") return;

    const tile = plan.tiles[0];
    expect(plan.displayedScale).toBe(2);
    expect(plan.tileRasterScale).toBe(2 * HIGH_FIDELITY_TILE_OVERSAMPLE);
    expect(plan.qualityRatio).toBe(HIGH_FIDELITY_TILE_OVERSAMPLE);
    expect(tile?.naturalLeft).toBe(50);
    expect(tile?.naturalTop).toBe(0);
    expect(tile?.naturalWidth).toBe(300);
    expect(tile?.naturalHeight).toBe(250);
    expect(tile?.bitmapWidth).toBe(900);
    expect(tile?.bitmapHeight).toBe(750);
  });

  it("renders tiles at native HiDPI density on 2x displays", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 0, top: 0, width: 2400, height: 3200 }),
      viewportRect: rect({ left: 200, top: 100, width: 400, height: 300 }),
      pageNaturalWidth: 600,
      userScale: 4,
      settledRasterScale: 2,
      devicePixelRatio: 2,
      settledRasterDpr: 2,
      bufferPx: 100,
    });

    expect(plan.kind).toBe("tiles");
    if (plan.kind !== "tiles") return;

    const tile = plan.tiles[0];
    expect(plan.displayedScale).toBe(4);
    expect(plan.tileRasterScale).toBe(8);
    expect(plan.qualityRatio).toBe(1);
    expect(tile?.bitmapWidth).toBe(1200);
    expect(tile?.bitmapHeight).toBe(1000);
  });

  it("still plans sharp tiles on 2x screens when settled full-page raster dropped to dpr=1", () => {
    const plan = planHighFidelityTiles({
      pageRect: rect({ left: 0, top: 0, width: 1200, height: 1600 }),
      viewportRect: rect({ left: 0, top: 0, width: 800, height: 600 }),
      pageNaturalWidth: 600,
      userScale: 2,
      settledRasterScale: 2.5,
      devicePixelRatio: 2,
      settledRasterDpr: 1,
    });

    expect(plan.kind).toBe("tiles");
    if (plan.kind !== "tiles") return;

    expect(plan.tileRasterScale).toBe(4);
    expect(plan.qualityRatio).toBe(1);
  });
});

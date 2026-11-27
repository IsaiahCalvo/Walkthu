import {
  MAX_BITMAP_PX,
  MAX_FULL_PAGE_SHARP_BITMAP_PIXELS,
  MAX_PDF_DEVICE_PIXEL_RATIO,
} from "./pdf-render-math";

const SCALE_EPSILON = 0.01;

export const HIGH_FIDELITY_TILE_BUFFER_PX = 160;
export const HIGH_FIDELITY_TILE_OVERSAMPLE = 1.5;

type RectLike = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type HighFidelityTileSpec = {
  key: string;
  leftPx: number;
  topPx: number;
  rightPx: number;
  bottomPx: number;
  priority: number;
  naturalLeft: number;
  naturalTop: number;
  naturalWidth: number;
  naturalHeight: number;
  screenLeft: number;
  screenTop: number;
  screenWidth: number;
  screenHeight: number;
  rasterScale: number;
  bitmapWidth: number;
  bitmapHeight: number;
};

export type HighFidelityTilePlan =
  | {
      kind: "full-page-sufficient";
      displayedScale: number;
      baseQualityRatio: number;
    }
  | {
      kind: "offscreen";
      displayedScale: number;
    }
  | {
      kind: "tiles";
      displayedScale: number;
      regionKey: string;
      tiles: HighFidelityTileSpec[];
      tileRasterScale: number;
      qualityRatio: number;
      regionWidthPx: number;
      regionHeightPx: number;
    };

export function planHighFidelityTiles({
  pageRect,
  viewportRect,
  pageNaturalWidth,
  userScale,
  settledRasterScale,
  devicePixelRatio = 1,
  settledRasterDpr = 1,
  bufferPx = HIGH_FIDELITY_TILE_BUFFER_PX,
  oversample = HIGH_FIDELITY_TILE_OVERSAMPLE,
}: {
  pageRect: RectLike;
  viewportRect: RectLike;
  pageNaturalWidth: number;
  userScale: number;
  settledRasterScale: number;
  devicePixelRatio?: number;
  settledRasterDpr?: number;
  bufferPx?: number;
  oversample?: number;
}): HighFidelityTilePlan {
  const displayedScale =
    pageNaturalWidth > 0 ? pageRect.width / pageNaturalWidth : userScale;
  const targetDpr = Math.max(
    1,
    Math.min(
      Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1,
      MAX_PDF_DEVICE_PIXEL_RATIO,
    ),
  );
  const effectiveSettledDpr = Math.max(
    1,
    Number.isFinite(settledRasterDpr) ? settledRasterDpr : 1,
  );
  const targetPixelScale = displayedScale * targetDpr;
  const settledPixelScale = settledRasterScale * effectiveSettledDpr;
  const baseQualityRatio =
    targetPixelScale > 0 ? settledPixelScale / targetPixelScale : 1;

  if (targetPixelScale <= settledPixelScale + SCALE_EPSILON) {
    return {
      kind: "full-page-sufficient",
      displayedScale,
      baseQualityRatio,
    };
  }

  if (
    pageRect.right <= viewportRect.left ||
    pageRect.left >= viewportRect.right ||
    pageRect.bottom <= viewportRect.top ||
    pageRect.top >= viewportRect.bottom
  ) {
    return { kind: "offscreen", displayedScale };
  }

  const visibleLeftPx = Math.max(
    0,
    viewportRect.left - pageRect.left - bufferPx,
  );
  const visibleTopPx = Math.max(
    0,
    viewportRect.top - pageRect.top - bufferPx,
  );
  const visibleRightPx = Math.min(
    pageRect.width,
    viewportRect.right - pageRect.left + bufferPx,
  );
  const visibleBottomPx = Math.min(
    pageRect.height,
    viewportRect.bottom - pageRect.top + bufferPx,
  );

  const viewportCenterX =
    Math.max(viewportRect.left, pageRect.left) +
    Math.max(
      0,
      Math.min(viewportRect.right, pageRect.right) -
        Math.max(viewportRect.left, pageRect.left),
    ) /
      2 -
    pageRect.left;
  const viewportCenterY =
    Math.max(viewportRect.top, pageRect.top) +
    Math.max(
      0,
      Math.min(viewportRect.bottom, pageRect.bottom) -
        Math.max(viewportRect.top, pageRect.top),
    ) /
      2 -
    pageRect.top;

  const regionWidthPx = Math.max(1, visibleRightPx - visibleLeftPx);
  const regionHeightPx = Math.max(1, visibleBottomPx - visibleTopPx);
  const desiredOversample = Math.max(oversample, targetDpr);
  const maxDimensionOversample = Math.min(
    MAX_BITMAP_PX / regionWidthPx,
    MAX_BITMAP_PX / regionHeightPx,
  );
  const maxAreaOversample = Math.sqrt(
    MAX_FULL_PAGE_SHARP_BITMAP_PIXELS / (regionWidthPx * regionHeightPx),
  );
  const safeOversample = Math.min(
    desiredOversample,
    maxDimensionOversample,
    maxAreaOversample,
  );
  const tileRasterScale = displayedScale * safeOversample;
  const qualityRatio =
    targetPixelScale > 0 ? tileRasterScale / targetPixelScale : 1;
  const key = tileRegionKey({
    visibleLeftPx,
    visibleTopPx,
    visibleRightPx,
    visibleBottomPx,
    displayedScale,
    targetDpr,
  });
  const tile = createTileSpec({
    key,
    visibleLeftPx,
    visibleTopPx,
    visibleRightPx,
    visibleBottomPx,
    viewportCenterX,
    viewportCenterY,
    displayedScale,
    tileRasterScale,
  });

  return {
    kind: "tiles",
    displayedScale,
    regionKey: key,
    tiles: [tile],
    tileRasterScale,
    qualityRatio,
    regionWidthPx: visibleRightPx - visibleLeftPx,
    regionHeightPx: visibleBottomPx - visibleTopPx,
  };
}

function tileRegionKey({
  visibleLeftPx,
  visibleTopPx,
  visibleRightPx,
  visibleBottomPx,
  displayedScale,
  targetDpr,
}: {
  visibleLeftPx: number;
  visibleTopPx: number;
  visibleRightPx: number;
  visibleBottomPx: number;
  displayedScale: number;
  targetDpr: number;
}): string {
  const parts = [
    Math.round(visibleLeftPx),
    Math.round(visibleTopPx),
    Math.round(visibleRightPx),
    Math.round(visibleBottomPx),
    Math.round(displayedScale * 100),
  ];
  if (targetDpr > 1) {
    parts.push(Math.round(targetDpr * 100));
  }
  return parts.join(":");
}

function createTileSpec({
  key,
  visibleLeftPx,
  visibleTopPx,
  visibleRightPx,
  visibleBottomPx,
  viewportCenterX,
  viewportCenterY,
  displayedScale,
  tileRasterScale,
}: {
  key: string;
  visibleLeftPx: number;
  visibleTopPx: number;
  visibleRightPx: number;
  visibleBottomPx: number;
  viewportCenterX: number;
  viewportCenterY: number;
  displayedScale: number;
  tileRasterScale: number;
}): HighFidelityTileSpec {
  const naturalLeft = visibleLeftPx / displayedScale;
  const naturalTop = visibleTopPx / displayedScale;
  const naturalWidth = Math.max(
    1,
    (visibleRightPx - visibleLeftPx) / displayedScale,
  );
  const naturalHeight = Math.max(
    1,
    (visibleBottomPx - visibleTopPx) / displayedScale,
  );

  return {
    key,
    leftPx: visibleLeftPx,
    topPx: visibleTopPx,
    rightPx: visibleRightPx,
    bottomPx: visibleBottomPx,
    priority: Math.hypot(
      (visibleLeftPx + visibleRightPx) / 2 - viewportCenterX,
      (visibleTopPx + visibleBottomPx) / 2 - viewportCenterY,
    ),
    naturalLeft,
    naturalTop,
    naturalWidth,
    naturalHeight,
    screenLeft: naturalLeft,
    screenTop: naturalTop,
    screenWidth: naturalWidth,
    screenHeight: naturalHeight,
    rasterScale: tileRasterScale,
    bitmapWidth: Math.ceil(naturalWidth * tileRasterScale),
    bitmapHeight: Math.ceil(naturalHeight * tileRasterScale),
  };
}

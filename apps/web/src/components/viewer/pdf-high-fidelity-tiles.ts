import {inversePageViewPoint,type PageViewTransform} from "@/lib/page-view-transform";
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
  pageNaturalHeight,
  view,
  userScale,
  settledRasterScale,
  bufferPx = HIGH_FIDELITY_TILE_BUFFER_PX,
  oversample = HIGH_FIDELITY_TILE_OVERSAMPLE,
}: {
  pageRect: RectLike;
  viewportRect: RectLike;
  pageNaturalWidth: number;
  pageNaturalHeight?:number;
  view?:PageViewTransform;
  userScale: number;
  settledRasterScale: number;
  bufferPx?: number;
  oversample?: number;
}): HighFidelityTilePlan {
  if(view&&(view.rotation||view.mirrorH||view.mirrorV)&&pageNaturalHeight&&pageRect.width>0&&pageRect.height>0){
    const sideways=view.rotation===90||view.rotation===270;
    const scale=pageRect.width/(sideways?pageNaturalHeight:pageNaturalWidth);
    const width=pageNaturalWidth*scale,height=pageNaturalHeight*scale;
    const points=[{x:viewportRect.left,y:viewportRect.top},{x:viewportRect.right,y:viewportRect.top},{x:viewportRect.right,y:viewportRect.bottom},{x:viewportRect.left,y:viewportRect.bottom}].map(point=>inversePageViewPoint({x:(point.x-pageRect.left)/pageRect.width,y:(point.y-pageRect.top)/pageRect.height},view));
    const left=Math.min(...points.map(p=>p.x))*width,right=Math.max(...points.map(p=>p.x))*width,top=Math.min(...points.map(p=>p.y))*height,bottom=Math.max(...points.map(p=>p.y))*height;
    return planHighFidelityTiles({pageRect:{left:0,top:0,right:width,bottom:height,width,height},viewportRect:{left,right,top,bottom,width:right-left,height:bottom-top},pageNaturalWidth,userScale,settledRasterScale,bufferPx,oversample});
  }
  const displayedScale =
    pageNaturalWidth > 0 ? pageRect.width / pageNaturalWidth : userScale;
  const baseQualityRatio =
    displayedScale > 0 ? settledRasterScale / displayedScale : 1;

  if (displayedScale <= settledRasterScale + SCALE_EPSILON) {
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

  const tileRasterScale = displayedScale * oversample;
  const qualityRatio = displayedScale > 0 ? tileRasterScale / displayedScale : 1;
  const key = tileRegionKey({
    visibleLeftPx,
    visibleTopPx,
    visibleRightPx,
    visibleBottomPx,
    displayedScale,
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
}: {
  visibleLeftPx: number;
  visibleTopPx: number;
  visibleRightPx: number;
  visibleBottomPx: number;
  displayedScale: number;
}): string {
  return [
    Math.round(visibleLeftPx),
    Math.round(visibleTopPx),
    Math.round(visibleRightPx),
    Math.round(visibleBottomPx),
    Math.round(displayedScale * 100),
  ].join(":");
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

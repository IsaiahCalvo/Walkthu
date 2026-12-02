import {
  MAX_SCALE,
  MIN_SCALE,
  clamp,
  clampTransform,
  phoneTopInset,
  type ViewerTransform,
} from "./viewer-transform";

export const VIEWER_JUMP_TOP_INSET = 24;
export const SEARCH_RESULT_MIN_SCALE = 1.5;

export type ElementOffset = {
  left: number;
  top: number;
};

export type SearchResultBounds = {
  centerX: number;
  centerY: number;
};

export type NavigationLayerSize = {
  w: number;
  h: number;
};

export function getNavigationLayerSize(
  layer: HTMLElement,
  remembered: NavigationLayerSize,
): NavigationLayerSize {
  const liveWidth = Math.max(layer.offsetWidth, layer.scrollWidth);
  const liveHeight = Math.max(layer.offsetHeight, layer.scrollHeight);
  return {
    w: liveWidth > 0 ? liveWidth : remembered.w,
    h: liveHeight > 0 ? liveHeight : remembered.h,
  };
}

export function getElementOffsetWithinLayer(
  target: HTMLElement,
  layer: HTMLElement,
): ElementOffset {
  let top = 0;
  let left = 0;
  let node: HTMLElement | null = target;
  while (node && node !== layer) {
    top += node.offsetTop;
    const visualInlineOffset = Number.parseFloat(
      node.dataset.pdfPageInlineOffset ?? "0",
    );
    left +=
      node.offsetLeft +
      (Number.isFinite(visualInlineOffset) ? visualInlineOffset : 0);
    node = node.offsetParent as HTMLElement | null;
  }
  return { left, top };
}

export function transformForPageJump({
  offset,
  targetWidth,
  viewportWidth,
  viewportHeight,
  layerWidth,
  layerHeight,
  currentScale,
  topInset = VIEWER_JUMP_TOP_INSET,
}: {
  offset: ElementOffset;
  targetWidth: number;
  viewportWidth: number;
  viewportHeight: number;
  layerWidth: number;
  layerHeight: number;
  currentScale: number;
  topInset?: number;
}): ViewerTransform {
  return clampTransform(
    {
      tx:
        viewportWidth / 2 -
        (offset.left + targetWidth / 2) * currentScale,
      ty: topInset - offset.top * currentScale,
      scale: currentScale,
    },
    viewportWidth,
    viewportHeight,
    layerWidth,
    layerHeight,
    0,
    phoneTopInset(viewportWidth),
  );
}

export function transformForSearchResult({
  offset,
  bounds,
  viewportWidth,
  viewportHeight,
  layerWidth,
  layerHeight,
  currentScale,
}: {
  offset: ElementOffset;
  bounds: SearchResultBounds;
  viewportWidth: number;
  viewportHeight: number;
  layerWidth: number;
  layerHeight: number;
  currentScale: number;
}): ViewerTransform {
  const nextScale = clamp(
    Math.max(currentScale, SEARCH_RESULT_MIN_SCALE),
    MIN_SCALE,
    MAX_SCALE,
  );
  const matchCenterX = offset.left + bounds.centerX;
  const matchCenterY = offset.top + bounds.centerY;
  return clampTransform(
    {
      tx: viewportWidth / 2 - matchCenterX * nextScale,
      ty: viewportHeight / 2 - matchCenterY * nextScale,
      scale: nextScale,
    },
    viewportWidth,
    viewportHeight,
    layerWidth,
    layerHeight,
    0,
    phoneTopInset(viewportWidth),
  );
}

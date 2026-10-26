import {
  clampTransform,
  type ViewerTransform,
} from "./viewer-transform";

import { resolveReadableSearchScale, SEARCH_READABLE_TEXT_PX, SEARCH_READABLE_TEXT_PX_PHONE } from "./survey/utils/searchMatchNavigation";
import { canvasLengthToPoints, fromSurveyZoom, toSurveyZoom } from "./viewer-zoom-units";

export const VIEWER_JUMP_TOP_INSET = 24;

export type NavigationInsets = {left:number;right:number;top?:number;bottom?:number};

export type ElementOffset = {
  left: number;
  top: number;
};

export type SearchResultBounds = {
  centerX: number;
  centerY: number;
  width?: number;
  height?: number;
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
  );
}

export function transformForSearchResult({
  offset, bounds, viewportWidth, viewportHeight, currentScale,
  lineHeight, insets = {left:0,right:0}, phone = false,
}: {
  offset: ElementOffset;
  bounds: SearchResultBounds;
  viewportWidth: number;
  viewportHeight: number;
  layerWidth: number;
  layerHeight: number;
  currentScale: number;
  lineHeight?: number | null;
  insets?: NavigationInsets;
  phone?: boolean;
}): ViewerTransform {
  const visibleWidth = Math.max(80, viewportWidth - insets.left - insets.right);
  const visibleHeight = Math.max(80, viewportHeight - (insets.top ?? 0) - (insets.bottom ?? 0));
  const current = toSurveyZoom(currentScale);
  const target = resolveReadableSearchScale({
    currentScale: current,
    lineHeight: lineHeight || canvasLengthToPoints(bounds.height ?? 0),
    matchWidth: canvasLengthToPoints(bounds.width ?? 0),
    visibleWidth,
    targetTextPx: phone ? SEARCH_READABLE_TEXT_PX_PHONE : SEARCH_READABLE_TEXT_PX,
  });
  // Source ignores a zoom smaller than 2%; the host commits its transform
  // synchronously, so no PDF rerender wait is needed before centering.
  const scale = target > current * 1.02 ? fromSurveyZoom(target) : currentScale;
  // Clamp against the measured document column in the caller; its first
  // page box does not contain the negative x of wider centered pages.
  return {
    tx: insets.left + visibleWidth / 2 - (offset.left + bounds.centerX) * scale,
    ty: (insets.top ?? 0) + visibleHeight / 2 - (offset.top + bounds.centerY) * scale,
    scale,
  };
}

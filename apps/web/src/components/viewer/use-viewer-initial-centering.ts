"use client";

import {
  useLayoutEffect,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { clampTransform, type ViewerTransform } from "./viewer-transform";
import {initializeViewerTopRoom} from "./viewer-top-room";
import {viewerSideInsets,viewerTopInset} from "./viewer-side-room";
import { fitPageTransform, measureViewerPages } from "./viewer-fit";

type ViewerSize = {
  w: number;
  h: number;
};

type UseViewerInitialCenteringArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  isActive?:boolean;
  cameraHeldRef?:RefObject<boolean>;
  initialFitDoneRef?: RefObject<boolean>;
  zoomLayerRef: RefObject<HTMLDivElement | null>;
  userMovedRef: MutableRefObject<boolean>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  viewportSizeRef: MutableRefObject<ViewerSize>;
  transformRef: MutableRefObject<ViewerTransform>;
  setTransform: Dispatch<SetStateAction<ViewerTransform>>;
  applyLiveTransform: (next: ViewerTransform) => void;
};

const VIEWER_TOP_INSET = 24;

export function useViewerInitialCentering({
  isActive=true,
  cameraHeldRef,
  initialFitDoneRef,
  viewportRef,
  zoomLayerRef,
  userMovedRef,
  layerNaturalRef,
  viewportSizeRef,
  transformRef,
  setTransform,
  applyLiveTransform,
}: UseViewerInitialCenteringArgs) {
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const layer = zoomLayerRef.current;
    if (!viewport || !layer) return;

    const measure = () => {
      const layerW = layer.offsetWidth;
      const layerH = layer.offsetHeight;
      const viewportW = viewport.clientWidth;
      const viewportH = viewport.clientHeight;
      layerNaturalRef.current = { w: layerW, h: layerH };
      viewportSizeRef.current = { w: viewportW, h: viewportH };
      return { layerW, layerH, viewportW, viewportH };
    };

    let previousTop = viewport.getBoundingClientRect().top;
    let measured = false;
    const applyAutomaticTransform = (next: ViewerTransform) => {
      const wasMoved = userMovedRef.current;
      applyLiveTransform(next);
      userMovedRef.current = wasMoved;
      transformRef.current = next;
      setTransform(next);
    };
    const recenter = () => {
      if(!isActive||cameraHeldRef?.current)return;
      const { layerW, layerH, viewportW, viewportH } = measure();
      if(layerW>0&&layerH>0&&viewportW>0&&viewportH>0){
        initializeViewerTopRoom(viewport,viewerTopInset(viewport),layerH*transformRef.current.scale,transformRef.current.ty);
      }
      const top = viewport.getBoundingClientRect().top;
      const topDelta = top - previousTop;
      previousTop = top;
      // Formatting rows can open between the two presses of a double-click.
      // Keep the page under the pointer instead of moving its hit targets.
      if (measured && Math.abs(topDelta) > 0.5) {
        const next = {
          ...transformRef.current,
          ty: transformRef.current.ty - topDelta,
        };
        applyAutomaticTransform(next);
        return;
      }
      measured = true;
      if (layerW === 0 || viewportW === 0) return;
      const page = measureViewerPages(viewport, transformRef.current)[0];
      if (userMovedRef.current || initialFitDoneRef?.current) {
        if (page) viewport.dataset.viewerPositioned = "true";
        return;
      }
      const next = page
        ? fitPageTransform("fit-page", page, viewportW, viewportH,{...viewerSideInsets(viewport),top:viewerTopInset(viewport)})
        : clampTransform(
            {
              tx: Math.max(0, (viewportW - layerW) / 2),
              ty: VIEWER_TOP_INSET,
              scale: 1,
            },
            viewportW,
            viewportH,
            layerW,
            layerH,
          );
      // ResizeObserver runs before paint; do not wait for React to commit the fit.
      applyAutomaticTransform(next);
      if (page) viewport.dataset.viewerPositioned = "true";
    };

    recenter();

    const observer = new ResizeObserver(recenter);
    observer.observe(layer);
    observer.observe(viewport);
    const chrome = viewport
      .closest('[data-testid="walkthrough-viewer"]')
      ?.querySelector('[data-testid="viewer-tool-subrow-slot"]');
    const chromeObserver = new MutationObserver(recenter);
    if (chrome)
      chromeObserver.observe(chrome, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      chromeObserver.disconnect();
    };
  }, [
    isActive,
    cameraHeldRef,
    initialFitDoneRef,
    layerNaturalRef,
    applyLiveTransform,
    setTransform,
    transformRef,
    userMovedRef,
    viewportRef,
    viewportSizeRef,
    zoomLayerRef,
  ]);
}

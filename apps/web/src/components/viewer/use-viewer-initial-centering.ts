"use client";

import {
  useLayoutEffect,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { clampTransform, type ViewerTransform } from "./viewer-transform";
import { fitPageTransform, measureViewerPages } from "./viewer-fit";

type ViewerSize = {
  w: number;
  h: number;
};

type UseViewerInitialCenteringArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  zoomLayerRef: RefObject<HTMLDivElement | null>;
  userMovedRef: MutableRefObject<boolean>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  viewportSizeRef: MutableRefObject<ViewerSize>;
  transformRef: MutableRefObject<ViewerTransform>;
  setTransform: Dispatch<SetStateAction<ViewerTransform>>;
};

const VIEWER_TOP_INSET = 24;

export function useViewerInitialCentering({
  viewportRef,
  zoomLayerRef,
  userMovedRef,
  layerNaturalRef,
  viewportSizeRef,
  transformRef,
  setTransform,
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

    const recenter = () => {
      const { layerW, layerH, viewportW, viewportH } = measure();
      if (userMovedRef.current) return;
      if (layerW === 0 || viewportW === 0) return;
      const page = measureViewerPages(viewport, transformRef.current)[0];
      const next = page ? fitPageTransform("fit-page", page, viewportW, viewportH) : clampTransform(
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
      transformRef.current = next;
      setTransform(next);
    };

    recenter();

    const observer = new ResizeObserver(recenter);
    observer.observe(layer);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [
    layerNaturalRef,
    setTransform,
    transformRef,
    userMovedRef,
    viewportRef,
    viewportSizeRef,
    zoomLayerRef,
  ]);
}

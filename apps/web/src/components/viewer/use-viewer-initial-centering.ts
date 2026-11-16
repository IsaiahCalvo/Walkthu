"use client";

import {
  useLayoutEffect,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { clampTransform, type ViewerTransform } from "./viewer-transform";
import { findFitPageRect, fitTransformForPage } from "./viewer-fit";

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

    // Open on the first page fitted to the viewer, as Survey does, so a
    // 36 x 24 in sheet opens whole rather than as a corner at 100%.
    // Refit when pages get their real sizes or the viewer gets wider or
    // narrower, but not when only its height changes: a tool's sub-row
    // opening must not move the page under the pointer.
    let fittedFor: { layerW: number; layerH: number; viewportW: number } | null = null;
    let settledFor: string | null = null;
    const recenter = () => {
      const { layerW, layerH, viewportW, viewportH } = measure();
      if (layerW === 0 || viewportW === 0) return;
      if (userMovedRef.current) {
        // A view the user set (or one restored from the last visit) keeps its
        // zoom and height, but must still sit inside this viewer's width: the
        // side panel may have been open when it was saved and closed now.
        if (settledFor === `${layerW}:${viewportW}`) return;
        settledFor = `${layerW}:${viewportW}`;
        const prev = transformRef.current;
        const tx = clampTransform(prev, viewportW, viewportH, layerW, layerH).tx;
        if (tx === prev.tx) return;
        const next = { ...prev, tx };
        transformRef.current = next;
        setTransform(next);
        return;
      }
      if (
        fittedFor &&
        fittedFor.layerW === layerW &&
        fittedFor.layerH === layerH &&
        fittedFor.viewportW === viewportW
      ) {
        return;
      }
      fittedFor = { layerW, layerH, viewportW };
      const firstPageKey =
        layer.querySelector<HTMLElement>("[data-page-key]")?.dataset.pageKey ?? null;
      const pageRect = firstPageKey
        ? findFitPageRect(viewport, layer, transformRef.current.scale, firstPageKey)
        : null;
      const fitted = pageRect
        ? fitTransformForPage(
            "fit-page",
            { w: viewportW, h: viewportH },
            { w: layerW, h: layerH },
            pageRect,
          )
        : null;
      const next =
        fitted ??
        clampTransform(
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
      const prev = transformRef.current;
      if (prev.tx === next.tx && prev.ty === next.ty && prev.scale === next.scale) return;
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

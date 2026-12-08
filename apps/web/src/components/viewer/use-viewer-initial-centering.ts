"use client";

import {
  useLayoutEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import { clampTransform, phoneTopInset, type ViewerTransform } from "./viewer-transform";
import {
  FIT_MARGIN_PX,
  findFitPageRect,
  fitTransformForPage,
  showPageAtScale,
} from "./viewer-fit";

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
  onFittingPdfChange?: (fitting: boolean) => void;
};

const VIEWER_TOP_INSET = 24;
/** How long after a layout switch late page resizes keep the same page shown. */
const ANCHOR_MS = 1500;

export function useViewerInitialCentering({
  viewportRef,
  zoomLayerRef,
  userMovedRef,
  layerNaturalRef,
  viewportSizeRef,
  transformRef,
  setTransform,
  onFittingPdfChange,
}: UseViewerInitialCenteringArgs) {
  const onFittingPdfChangeRef = useRef(onFittingPdfChange);
  onFittingPdfChangeRef.current = onFittingPdfChange;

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
    // opening only moves the page down by the row's height (#947), it never
    // rescales it under the pointer.
    let fittedFor: { layerW: number; layerH: number; viewportW: number } | null = null;
    let settledFor: string | null = null;
    // Grid, Double, Cover and Across move every page. Track the layout so a
    // switch can bring the page the user was on back into view.
    const pageLayout = () => {
      const wrap = layer.querySelector<HTMLElement>("[data-page-spread]");
      return wrap
        ? `${wrap.dataset.pageSpread}:${wrap.dataset.pageScroll ?? ""}:${wrap.style.gridTemplateColumns}`
        : "";
    };
    let layoutFor = pageLayout();
    let anchor: { key: string | null; until: number; placed: ViewerTransform } | null = null;
    const position = (next: ViewerTransform) => {
      // ResizeObserver runs before paint. React may commit a queued state update a frame later.
      layer.style.transform = `translate(${next.tx}px, ${next.ty}px) scale(${next.scale})`;
      transformRef.current = next;
      setTransform(next);
      dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
    };

    const recenter = () => {
      const { layerW, layerH, viewportW, viewportH } = measure();
      if (layerW === 0 || viewportW === 0) return;
      const layout = pageLayout();
      const layoutChanged = layout !== layoutFor;
      layoutFor = layout;
      const sameView = (a: ViewerTransform, b: ViewerTransform) =>
        a.tx === b.tx && a.ty === b.ty && a.scale === b.scale;
      if (userMovedRef.current && layoutChanged) {
        // The old height now points at nothing (Across is one short row), so
        // keep the zoom and show the page the user was on. The attribute
        // still names it: the page observer reports after this runs.
        anchor = {
          key: viewport.dataset.activePageKey ?? null,
          until: performance.now() + ANCHOR_MS,
          placed: transformRef.current,
        };
      }
      if (
        userMovedRef.current &&
        anchor &&
        performance.now() < anchor.until &&
        sameView(transformRef.current, anchor.placed)
      ) {
        // Pages can take their new sizes a frame or two after the switch.
        // Until the user moves, keep showing the same page.
        settledFor = `${layerW}:${viewportW}`;
        const prev = transformRef.current;
        const row = findFitPageRect(viewport, layer, prev.scale, anchor.key);
        // A row of Grid or Double pages wider than the viewer: show the page.
        const pageRect =
          row && row.w * prev.scale > viewportW - FIT_MARGIN_PX * 2
            ? findFitPageRect(viewport, layer, prev.scale, anchor.key, false)
            : row;
        const next = pageRect
          ? showPageAtScale(
              { w: viewportW, h: viewportH },
              { w: layerW, h: layerH },
              pageRect,
              prev.scale,
              FIT_MARGIN_PX,
              phoneTopInset(viewportW),
            )
          : clampTransform(prev, viewportW, viewportH, layerW, layerH, 0, phoneTopInset(viewportW));
        anchor.placed = next;
        if (sameView(next, prev)) return;
        position(next);
        return;
      }
      anchor = null;
      if (userMovedRef.current) {
        // A view the user set (or one restored from the last visit) keeps its
        // zoom and height, but must still sit inside this viewer's width: the
        // side panel may have been open when it was saved and closed now.
        if (settledFor === `${layerW}:${viewportW}`) return;
        settledFor = `${layerW}:${viewportW}`;
        const prev = transformRef.current;
        const tx = clampTransform(prev, viewportW, viewportH, layerW, layerH, 0, phoneTopInset(viewportW)).tx;
        if (tx === prev.tx) return;
        const next = { ...prev, tx };
        position(next);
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
            FIT_MARGIN_PX,
            phoneTopInset(viewportW),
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
          0,
          phoneTopInset(viewportW),
        );
      const prev = transformRef.current;
      if (prev.tx === next.tx && prev.ty === next.ty && prev.scale === next.scale) return;
      position(next);
    };

    // Do not clamp a saved view to the temporary PDF placeholder. Fit once the
    // displayed page has its real dimensions, even if the layer size did not change.
    const firstAsset = layer.querySelector<HTMLElement>("[data-format]");
    let openingPdf = firstAsset?.dataset.format === "pdf" ? firstAsset : null;
    if (openingPdf) {
      viewport.dataset.fittingPdf = "true";
      onFittingPdfChangeRef.current?.(true);
    } else {
      onFittingPdfChangeRef.current?.(false);
    }
    const updatePosition = () => {
      if (openingPdf) {
        const page = openingPdf.querySelector("[data-page-width-pt][data-page-height-pt]");
        const error = openingPdf.querySelector('[role="alert"], .react-pdf__message--error');
        if (!page && !error && openingPdf.isConnected) {
          measure();
          // Grid's column count follows the page count while pages load.
          layoutFor = pageLayout();
          return;
        }
        if (!viewport.clientWidth || !viewport.clientHeight) return;
        openingPdf = null;
        geometryObserver.disconnect();
        delete viewport.dataset.fittingPdf;
        onFittingPdfChangeRef.current?.(false);
      }
      recenter();
    };
    const geometryObserver = new MutationObserver(updatePosition);
    if (openingPdf) geometryObserver.observe(layer, {
      childList: true, subtree: true, attributes: true, attributeFilter: ["data-page-width-pt"],
    });
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(layer);
    observer.observe(viewport);
    return () => {
      observer.disconnect();
      geometryObserver.disconnect();
      delete viewport.dataset.fittingPdf;
      onFittingPdfChangeRef.current?.(false);
    };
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

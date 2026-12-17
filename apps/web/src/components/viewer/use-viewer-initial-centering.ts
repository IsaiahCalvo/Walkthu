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
import { isPhoneLayout } from "@/lib/phone-layout";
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

/** The sizes the opening fit was made for. */
export type OpeningFitSizes = {
  layerW: number;
  layerH: number;
  viewportW: number;
  viewportH: number;
};

/**
 * Whether the opening fit (the view the user has not moved yet) must be made
 * again for the sizes the viewer has now. New page sizes and a new width
 * always refit. A new height alone refits only on a phone (`followHeight`):
 * there the one-row header can take its second row, and the bottom dock and
 * the pinned bar take their bands, a moment after the first fit, and a fit
 * kept for the taller viewer left the plan's foot under the dock (#1098).
 * Survey keeps a fitted page fitted through such layout changes too. On a
 * desk a tool's options row takes its band above the plan and only moves
 * the page down by the row's height, never rescales it under the pointer
 * (#947); a phone's options row lies over the plan, so it never changes the
 * height.
 */
export function openingFitStale(
  done: OpeningFitSizes | null,
  now: OpeningFitSizes,
  followHeight: boolean,
): boolean {
  if (!done) return true;
  return (
    done.layerW !== now.layerW ||
    done.layerH !== now.layerH ||
    done.viewportW !== now.viewportW ||
    (followHeight && done.viewportH !== now.viewportH)
  );
}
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
    // narrower, and on a phone when its height changes too, until the user
    // moves the view (openingFitStale).
    let fittedFor: OpeningFitSizes | null = null;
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
      const sizes = { layerW, layerH, viewportW, viewportH };
      if (!openingFitStale(fittedFor, sizes, isPhoneLayout())) return;
      fittedFor = sizes;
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

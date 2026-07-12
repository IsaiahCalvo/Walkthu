import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import { deriveSheetEntries, type RailSearchResult } from "./floor-rail-model";
import { useActivePageObserver } from "./use-active-page-observer";
import { usePdfRendererRegistry } from "./use-pdf-renderer-registry";
import {
  getElementOffsetWithinLayer,
  getNavigationLayerSize,
  transformForPageJump,
  transformForSearchResult,
} from "./viewer-dom-navigation";
import {
  findSheetEntryByPageNumber,
  getActiveSheetEntry,
  groupSearchResultsByPage,
  updatePdfPageCounts,
  type PdfPageCounts,
} from "./viewer-sheet-navigation";
import type { ViewerTransform } from "./viewer-transform";
import type { ZoomMode } from "./zoom-controls";

type SizeRef = MutableRefObject<{ w: number; h: number }>;

type UseViewerPageNavigationOptions = {
  isActive: boolean;
  initialActivePageKey: string | null;
  isEmpty: boolean;
  floors: FloorRecord[];
  nodes: NodeRecord[];
  viewportRef: RefObject<HTMLElement | null>;
  zoomLayerRef: RefObject<HTMLElement | null>;
  transformScale: number;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: SizeRef;
  userMovedRef: MutableRefObject<boolean>;
  setTransform: Dispatch<SetStateAction<ViewerTransform>>;
  applyLiveTransform: (next: ViewerTransform) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
};

export function useViewerPageNavigation({
  isActive,
  initialActivePageKey,
  isEmpty,
  floors,
  nodes,
  viewportRef,
  zoomLayerRef,
  transformScale,
  transformRef,
  layerNaturalRef,
  userMovedRef,
  setTransform,
  applyLiveTransform,
  setZoomMode,
  notifyViewerInteraction,
}: UseViewerPageNavigationOptions) {
  const { handleRendererReady, preparePdfPage } = usePdfRendererRegistry({
    isActive,
    transformScale,
    transformRef,
  });
  const [pdfPageCounts, setPdfPageCounts] = useState<PdfPageCounts>({});
  const [searchResults, setSearchResults] = useState<RailSearchResult[]>([]);
  const [activeSearchResultId, setActiveSearchResultId] = useState<string | null>(
    null,
  );
  const searchResultsByPage = useMemo(
    () => groupSearchResultsByPage(searchResults),
    [searchResults],
  );
  const sheetEntries = useMemo(
    () => deriveSheetEntries(floors, nodes, pdfPageCounts),
    [floors, nodes, pdfPageCounts],
  );
  const { activePageKey, setActivePageKey } = useActivePageObserver({
    initialActivePageKey,
    isEmpty,
    pdfPageCounts,
    floors,
    viewportRef,
    zoomLayerRef,
  });
  const activeSheetEntry = useMemo(
    () => getActiveSheetEntry(sheetEntries, activePageKey),
    [activePageKey, sheetEntries],
  );

  useLayoutEffect(() => {
    if (Object.keys(pdfPageCounts).length === 0) return;
    const layer = zoomLayerRef.current;
    if (!layer) return;
    layerNaturalRef.current = getNavigationLayerSize(
      layer,
      layerNaturalRef.current,
    );
  }, [layerNaturalRef, pdfPageCounts, zoomLayerRef]);

  const handlePagesLoaded = useCallback((floorId: string, pageCount: number) => {
    setPdfPageCounts((prev) => updatePdfPageCounts(prev, floorId, pageCount));
  }, []);

  // The viewer has no native scroll; jumps query the mounted page wrapper or
  // asset canvas and reposition the zoom layer transform directly.
  const handleJump = useCallback(
    (floorId: string, pageIndex: number) => {
      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      if (!layer || !viewport) return;

      setActivePageKey(`${floorId}:${pageIndex}`);
      preparePdfPage(floorId, pageIndex);
      const target =
        (document.querySelector(
          `[data-page-key="${floorId}:${pageIndex}"]`,
        ) as HTMLElement | null) ??
        (document.querySelector(
          `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
        ) as HTMLElement | null);
      if (!target) return;

      const offset = getElementOffsetWithinLayer(target, layer);
      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;

      setTransform((prev) => {
        const next = transformForPageJump({
          offset,
          targetWidth: target.offsetWidth,
          viewportWidth: viewport.clientWidth,
          viewportHeight: viewport.clientHeight,
          layerWidth: layerSize.w,
          layerHeight: layerSize.h,
          currentScale: prev.scale,
        });
        transformRef.current = next;
        userMovedRef.current = true;
        return next;
      });
      notifyViewerInteraction();
    },
    [
      layerNaturalRef,
      notifyViewerInteraction,
      preparePdfPage,
      setActivePageKey,
      setTransform,
      transformRef,
      userMovedRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  const handleJumpToSearchResult = useCallback(
    (result: RailSearchResult) => {
      setActiveSearchResultId(result.id);
      setActivePageKey(result.sheetKey);
      preparePdfPage(result.floorId, result.pageIndex);
      if (!result.bounds) {
        handleJump(result.floorId, result.pageIndex);
        return;
      }

      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      const target = document.querySelector(
        `[data-page-key="${result.sheetKey}"]`,
      ) as HTMLElement | null;
      if (!layer || !viewport || !target) {
        handleJump(result.floorId, result.pageIndex);
        return;
      }

      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;

      const next = transformForSearchResult({
        offset: getElementOffsetWithinLayer(target, layer),
        bounds: result.bounds,
        viewportWidth: viewport.clientWidth,
        viewportHeight: viewport.clientHeight,
        layerWidth: layerSize.w,
        layerHeight: layerSize.h,
        currentScale: transformRef.current.scale,
      });
      applyLiveTransform(next);
      setZoomMode("custom");
    },
    [
      applyLiveTransform,
      handleJump,
      layerNaturalRef,
      preparePdfPage,
      setActivePageKey,
      setZoomMode,
      transformRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  const handlePageNumberChange = useCallback(
    (pageNumber: number) => {
      const entry = findSheetEntryByPageNumber(sheetEntries, pageNumber);
      if (entry) handleJump(entry.floorId, entry.pageIndex);
    },
    [handleJump, sheetEntries],
  );

  return {
    activePageKey,
    activeSheetEntry,
    pdfPageCounts,
    searchResults,
    activeSearchResultId,
    searchResultsByPage,
    sheetEntries,
    setSearchResults,
    setActiveSearchResultId,
    handleJump,
    handleJumpToSearchResult,
    handlePageNumberChange,
    handlePagesLoaded,
    handleRendererReady,
  };
}

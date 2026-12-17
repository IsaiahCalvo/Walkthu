import { pinJumpCenter } from "./pin-layer/pin-coords";
import { flushSync } from "react-dom";
import { usePageScroll, usePageSpread, spreadIndex, spreadStart } from "./page-spread";
import { isAddedPageIndex } from "@/lib/page-order";
import type { PageOrderReference } from "@/lib/page-order";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";
import { settlePromiseUnlessAborted } from "./abortable-promise";
import {
  deriveSheetEntries,
  resolveActiveFloorAsset,
  type RailSearchResult,
} from "./floor-rail-model";
import { useActivePageObserver } from "./use-active-page-observer";
import { PAGE_GLIDE_MS, createTransformGlider, pageGlideStart, type TransformGlider } from "./transform-glide";
import { phoneGlideOn } from "./use-viewer-zoom-controls";
import {
  usePdfRendererRegistry,
  type PdfRendererSnapshot,
} from "./use-pdf-renderer-registry";
import type { PdfPageGeometryPreparationResult } from "./use-pdf-page-geometry";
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

type PdfFloorDocument = {
  floorId: string;
  assetId: string;
  documentKey: string;
};

function activePdfFloorDocument(floor: FloorRecord): PdfFloorDocument | null {
  const asset = resolveActiveFloorAsset(floor);
  if (asset?.format !== "pdf" || !asset.signedUrl) return null;
  return {
    floorId: floor.id,
    assetId: asset.id,
    documentKey: asset.signedUrl,
  };
}

function floorDocumentSignature(floors: FloorRecord[]) {
  return JSON.stringify(
    floors.map((floor) => {
      const asset = resolveActiveFloorAsset(floor);
      return [
        floor.id,
        asset?.id ?? null,
        asset?.format ?? null,
        asset?.signedUrl ?? null,
      ];
    }),
  );
}

function hasExactCurrentGeometry(
  result: PdfPageGeometryPreparationResult | null,
  lastPageIndex: number,
) {
  return Boolean(
    result?.current &&
      result.complete &&
      result.exact &&
      result.lastPageIndex >= lastPageIndex,
  );
}

const PAGE_STEP_KEYS: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  PageDown: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
  PageUp: -1,
};

const NO_PAGE_ORDER: readonly PageOrderReference[] = [];

type UseViewerPageNavigationOptions = {
  isActive: boolean;
  initialActivePageKey: string | null;
  pageOrder?: readonly PageOrderReference[];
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
  applyLiveTransform: (next: ViewerTransform, options?: { immediate?: boolean }) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
};

export function useViewerPageNavigation({
  isActive,
  initialActivePageKey,
  pageOrder = NO_PAGE_ORDER,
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
  const pageScroll = usePageScroll();
  const spread = usePageSpread();
  const {
    handleRendererReady,
    capturePdfRenderer,
    arePdfRendererSnapshotsCurrent,
    preparePdfFloor,
    preparePdfPage,
  } = usePdfRendererRegistry({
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
    () => deriveSheetEntries(floors, nodes, pdfPageCounts, pageOrder),
    [floors, nodes, pdfPageCounts, pageOrder],
  );
  const activePdfDocuments = useMemo(() => {
    const documents = new Map<string, PdfFloorDocument>();
    for (const floor of floors) {
      const document = activePdfFloorDocument(floor);
      if (document) documents.set(floor.id, document);
    }
    return documents;
  }, [floors]);
  const { activePageKey, setActivePageKey } = useActivePageObserver({
    initialActivePageKey,
    paged: pageScroll === "paged",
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
  useEffect(() => {
    if (pageScroll !== "paged" || !activeSheetEntry) return;
    const key = `${activeSheetEntry.floorId}:${activeSheetEntry.pageIndex}`;
    if (key !== activePageKey) setActivePageKey(key);
  }, [activePageKey, activeSheetEntry, pageScroll, setActivePageKey]);
  const pageJumpAbortRef = useRef<AbortController | null>(null);
  const currentFloorDocumentSignature = floorDocumentSignature(floors);
  const floorDocumentSignatureRef = useRef(currentFloorDocumentSignature);

  useEffect(() => {
    return () => pageJumpAbortRef.current?.abort();
  }, []);

  useLayoutEffect(() => {
    if (floorDocumentSignatureRef.current !== currentFloorDocumentSignature) {
      floorDocumentSignatureRef.current = currentFloorDocumentSignature;
      pageJumpAbortRef.current?.abort();
    }
  }, [currentFloorDocumentSignature]);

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

  const beginPageJump = useCallback(() => {
    pageJumpAbortRef.current?.abort();
    const controller = new AbortController();
    pageJumpAbortRef.current = controller;
    return {
      controller,
      floorSignature: floorDocumentSignatureRef.current,
    };
  }, []);

  const isCurrentPageJump = useCallback(
    ({
      controller,
      floorSignature,
      snapshots,
    }: {
      controller: AbortController;
      floorSignature: string;
      snapshots: PdfRendererSnapshot[];
    }) =>
      !controller.signal.aborted &&
      pageJumpAbortRef.current === controller &&
      floorDocumentSignatureRef.current === floorSignature &&
      arePdfRendererSnapshotsCurrent(snapshots),
    [arePdfRendererSnapshotsCurrent],
  );

  const prepareGeometryForJump = useCallback(
    async (
      floorId: string,
      pageIndex: number,
      request: { controller: AbortController; floorSignature: string },
    ) => {
      const targetFloorIndex = floors.findIndex((floor) => floor.id === floorId);
      if (targetFloorIndex < 0) return null;

      const requirements: Array<
        | { document: PdfFloorDocument; kind: "document" }
        | {
            document: PdfFloorDocument;
            kind: "page";
            lastPageIndex: number;
          }
      > = [];
      for (let index = 0; index <= targetFloorIndex; index += 1) {
        const candidateFloorId = floors[index]?.id;
        const document = candidateFloorId
          ? activePdfDocuments.get(candidateFloorId)
          : undefined;
        if (!document) continue;
        // A blank page is not in the file, so the whole file's layout is readied.
        if (index === targetFloorIndex && !isAddedPageIndex(pageIndex)) {
          requirements.push({
            document,
            kind: "page",
            lastPageIndex: pageIndex,
          });
          continue;
        }
        requirements.push({
          document,
          kind: "document",
        });
      }

      const snapshots = requirements.map(({ document }) =>
        capturePdfRenderer(document.floorId, {
          assetId: document.assetId,
          documentKey: document.documentKey,
        }),
      );
      if (snapshots.some((snapshot) => snapshot === null)) return null;
      const capturedSnapshots = snapshots as PdfRendererSnapshot[];

      for (let index = 0; index < requirements.length; index += 1) {
        const requirement = requirements[index]!;
        const snapshot = capturedSnapshots[index]!;
        const settled = await settlePromiseUnlessAborted(
          requirement.kind === "document"
            ? preparePdfFloor(snapshot)
            : preparePdfPage(snapshot, requirement.lastPageIndex),
          request.controller.signal,
        );
        if (
          settled.aborted ||
          floorDocumentSignatureRef.current !== request.floorSignature
        ) {
          return null;
        }
        const requiredLastPageIndex =
          requirement.kind === "document"
            ? settled.value?.lastPageIndex ?? 0
            : requirement.lastPageIndex;
        if (
          !hasExactCurrentGeometry(
            settled.value,
            requiredLastPageIndex,
          )
        ) {
          return null;
        }
      }
      return capturedSnapshots;
    },
    [
      activePdfDocuments,
      capturePdfRenderer,
      floors,
      preparePdfFloor,
      preparePdfPage,
    ],
  );

  // Phone: Previous / Next, a typed page and a page picked in the Pages panel
  // glide there, as Survey's phone does (pageScrollGlide.js, 250ms ease out,
  // a long jump lands one screen short first). Anything else lands at once.
  const liveRef = useRef(applyLiveTransform);
  useEffect(() => {
    liveRef.current = applyLiveTransform;
  }, [applyLiveTransform]);
  const gliderRef = useRef<TransformGlider | null>(null);
  useEffect(() => () => gliderRef.current?.cancel(), []);

  // The viewer has no native scroll; jumps query the mounted page wrapper or
  // asset canvas and reposition the zoom layer transform directly.
  const handleJump = useCallback(
    async (floorId: string, pageIndex: number, stillRequested?: () => boolean, glide = false) => {
      if (!zoomLayerRef.current || !viewportRef.current) return;

      const request = beginPageJump();
      const snapshots = await prepareGeometryForJump(floorId, pageIndex, request);
      if (
        !snapshots ||
        (stillRequested && !stillRequested()) ||
        !isCurrentPageJump({ ...request, snapshots })
      ) return false;
      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      if (!layer || !viewport) return false;
      const target =
        (layer.querySelector(
          `[data-page-key="${floorId}:${pageIndex}"]`,
        ) as HTMLElement | null) ??
        (stillRequested ? null : layer.querySelector<HTMLElement>(
          `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
        ));
      if (!target) return false;

      const targetPdfDocument = activePdfDocuments.get(floorId);
      if (
        targetPdfDocument &&
        target.dataset.pdfAssetId !== targetPdfDocument.assetId
      ) {
        return false;
      }

      if (!isCurrentPageJump({ ...request, snapshots })) return false;

      if (pageScroll === "paged") {
        flushSync(() => setActivePageKey(`${floorId}:${pageIndex}`));
      }
      const offset = getElementOffsetWithinLayer(target, layer);
      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;
      setActivePageKey(`${floorId}:${pageIndex}`);

      if (glide && pageScroll !== "paged" && phoneGlideOn()) {
        const from = transformRef.current;
        const next = transformForPageJump({
          offset,
          targetWidth: target.offsetWidth,
          viewportWidth: viewport.clientWidth,
          viewportHeight: viewport.clientHeight,
          layerWidth: layerSize.w,
          layerHeight: layerSize.h,
          currentScale: from.scale,
        });
        gliderRef.current ??= createTransformGlider({
          read: () => transformRef.current,
          write: (frame, final) => liveRef.current(frame, final ? { immediate: true } : undefined),
        });
        gliderRef.current.glideTo(next, {
          durationMs: PAGE_GLIDE_MS,
          start: pageGlideStart(from, next, viewport.clientHeight),
        });
        notifyViewerInteraction();
        return true;
      }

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
      return true;
    },
    [
      layerNaturalRef,
      beginPageJump,
      activePdfDocuments,
      isCurrentPageJump,
      notifyViewerInteraction,
      prepareGeometryForJump,
      pageScroll,
      setActivePageKey,
      setTransform,
      transformRef,
      userMovedRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  const handleJumpToSearchResult = useCallback(
    async (result: RailSearchResult) => {
      if (!result.bounds) {
        const jumped = await handleJump(result.floorId, result.pageIndex);
        if (jumped) setActiveSearchResultId(result.id);
        return;
      }

      const request = beginPageJump();
      const snapshots = await prepareGeometryForJump(
        result.floorId,
        result.pageIndex,
        request,
      );
      if (
        !snapshots ||
        !isCurrentPageJump({ ...request, snapshots })
      ) {
        return;
      }

      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      const target = layer?.querySelector(
        `[data-page-key="${result.sheetKey}"]`,
      ) as HTMLElement | null;
      if (!layer || !viewport || !target) {
        const jumped = await handleJump(result.floorId, result.pageIndex);
        if (jumped) setActiveSearchResultId(result.id);
        return;
      }

      const targetPdfDocument = activePdfDocuments.get(result.floorId);
      if (
        targetPdfDocument &&
        target.dataset.pdfAssetId !== targetPdfDocument.assetId
      ) {
        return;
      }

      if (!isCurrentPageJump({ ...request, snapshots })) return;

      if (pageScroll === "paged") flushSync(() => setActivePageKey(result.sheetKey));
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
      setActiveSearchResultId(result.id);
      setActivePageKey(result.sheetKey);
      applyLiveTransform(next);
      setZoomMode("custom");
    },
    [
      applyLiveTransform,
      activePdfDocuments,
      beginPageJump,
      handleJump,
      pageScroll,
      isCurrentPageJump,
      layerNaturalRef,
      prepareGeometryForJump,
      setActivePageKey,
      setZoomMode,
      transformRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  // Centre on a point of a sheet (a mark picked in the Markups list), zoomed
  // in like a search hit. Falls back to a plain page jump.
  const handleJumpToPagePoint = useCallback(
    async (
      floorId: string,
      pageIndex: number,
      point: { xPct: number; yPct: number },
      kind: "markup" | "node" = "markup",
    ) => {
      const request = beginPageJump();
      const snapshots = await prepareGeometryForJump(floorId, pageIndex, request);
      if (!snapshots || !isCurrentPageJump({ ...request, snapshots })) return false;
      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      const sheetKey = `${floorId}:${pageIndex}`;
      const target = layer?.querySelector(
        `[data-page-key="${sheetKey}"]`,
      ) as HTMLElement | null;
      if (!layer || !viewport || !target || (pageScroll !== "paged" && target.offsetWidth === 0)) {
        return handleJump(floorId, pageIndex);
      }
      const targetPdfDocument = activePdfDocuments.get(floorId);
      if (
        targetPdfDocument &&
        target.dataset.pdfAssetId !== targetPdfDocument.assetId
      ) {
        return false;
      }
      if (pageScroll === "paged") flushSync(() => setActivePageKey(sheetKey));
      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;
      const next = transformForSearchResult({
        offset: getElementOffsetWithinLayer(target, layer),
        bounds: kind === "node" ? pinJumpCenter(target, point) : {
          centerX: point.xPct * target.offsetWidth,
          centerY: point.yPct * target.offsetHeight,
        },
        viewportWidth: viewport.clientWidth,
        viewportHeight: viewport.clientHeight,
        layerWidth: layerSize.w,
        layerHeight: layerSize.h,
        currentScale: transformRef.current.scale,
      });
      setActivePageKey(sheetKey);
      applyLiveTransform(next);
      setZoomMode("custom");
      return true;
    },
    [
      applyLiveTransform,
      activePdfDocuments,
      beginPageJump,
      handleJump,
      pageScroll,
      isCurrentPageJump,
      layerNaturalRef,
      prepareGeometryForJump,
      setActivePageKey,
      setZoomMode,
      transformRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  /** A page picked in the Pages panel: it glides there on a phone. */
  const handleGlideJump = useCallback(
    (floorId: string, pageIndex: number) => handleJump(floorId, pageIndex, undefined, true),
    [handleJump],
  );

  const handlePageNumberChange = useCallback(
    (pageNumber: number) => {
      const entry = findSheetEntryByPageNumber(sheetEntries, pageNumber);
      return entry ? handleJump(entry.floorId, entry.pageIndex, undefined, true) : undefined;
    },
    [handleJump, sheetEntries],
  );

  const stepPage = useCallback((delta: number) => {
    const index = (activeSheetEntry?.sheetNumber ?? 1) - 1;
    const group = spreadIndex(spread, index) + delta;
    if (group < 0) return;
    return handlePageNumberChange(spreadStart(spread, group) + 1);
  }, [activeSheetEntry, handlePageNumberChange, spread]);
  const displayedPage = activeSheetEntry?.sheetNumber ?? 1;
  const handlePageStepOrJump = useCallback((page: number, step?: boolean) => {
    if (pageScroll === "paged" && step) return stepPage(Math.sign(page - displayedPage));
    return handlePageNumberChange(page);
  }, [displayedPage, handlePageNumberChange, pageScroll, stepPage]);

  useEffect(() => {
    if (!isActive || pageScroll !== "paged") return;
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, button, [contenteditable], [role="dialog"]'))) return;
      const direction = PAGE_STEP_KEYS[event.key];
      if (!direction) return;
      event.preventDefault();
      void stepPage(direction);
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [isActive, pageScroll, stepPage]);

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
    handleGlideJump,
    handleJumpToSearchResult,
    handleJumpToPagePoint,
    handlePageNumberChange: handlePageStepOrJump,
    stepPage,
    handlePagesLoaded,
    handleRendererReady,
  };
}

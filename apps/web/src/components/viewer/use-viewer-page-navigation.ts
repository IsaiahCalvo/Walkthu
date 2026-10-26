import {isPhonePageRail} from "./floor-rail-layout";
import {clampPublicNavigation} from "./viewer-navigation-frame";
import {fitPageTransform,measureViewerPages} from "./viewer-fit";
import {VIEWER_PAGE_GAP} from "./viewer-zoom-units";
import {viewerSideInsets,viewerTopInset,viewerSearchInsets} from "./viewer-side-room";
import type { PageOrderReference } from "@/lib/page-order";
import {pageViewFromElement,pageViewPoint,pageViewSize} from "@/lib/page-view-transform";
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
import type { PageHistoryView } from "./page-history-view";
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

type UseViewerPageNavigationOptions = {
  isActive: boolean;
  explicitFitPageRef?:MutableRefObject<string|null>;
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
  applyLiveTransform: (next: ViewerTransform) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
};

export function useViewerPageNavigation({
  isActive,
  explicitFitPageRef,
  initialActivePageKey,
  pageOrder,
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
  const pageViewChangingRef = useRef(false);
  const { activePageKey, setActivePageKey } = useActivePageObserver({
    suspendedRef: pageViewChangingRef,
    pageOrder,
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
  const pageJumpAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const activeRef = useRef(isActive);
  useLayoutEffect(() => { activeRef.current = isActive; if (!isActive) pageJumpAbortRef.current?.abort(); }, [isActive]);
  const currentFloorDocumentSignature = floorDocumentSignature(floors);
  const floorDocumentSignatureRef = useRef(currentFloorDocumentSignature);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; pageJumpAbortRef.current?.abort(); };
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
      const sourcePageIndex=pageOrder?.find(page=>page.floorId===floorId&&page.pageIndex===pageIndex)?.sourcePageIndex??pageIndex;
      if (targetFloorIndex < 0) return null;

      const requirements: Array<
        | { document: PdfFloorDocument; kind: "document" }
        | {
            document: PdfFloorDocument;
            kind: "page";
            lastPageIndex: number;
          }
      > = [];
      const ordered=Boolean(pageOrder?.length);
      // Display order can put any source page ahead of the destination.
      // Complete its geometry before calculating the destination's offset.
      for (let index = 0; index < (ordered?floors.length:targetFloorIndex+1); index += 1) {
        const candidateFloorId = floors[index]?.id;
        const document = candidateFloorId
          ? activePdfDocuments.get(candidateFloorId)
          : undefined;
        if (!document) continue;
        if (!ordered&&index === targetFloorIndex) {
          requirements.push({
            document,
            kind: "page",
            lastPageIndex: sourcePageIndex,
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
      pageOrder,
    ],
  );

  // The viewer has no native scroll; jumps query the mounted page wrapper or
  // asset canvas and reposition the zoom layer transform directly.
  const jumpToPage = useCallback(
    async (floorId: string, pageIndex: number, fitToPage=false, landBelowChrome=false) => {
      if (!zoomLayerRef.current || !viewportRef.current) return;

      const request = beginPageJump();
      const snapshots = await prepareGeometryForJump(floorId, pageIndex, request);
      if (
        !snapshots ||
        !isCurrentPageJump({ ...request, snapshots })
      ) return false;
      const layer = zoomLayerRef.current;
      const viewport = viewportRef.current;
      if (!layer || !viewport) return false;
      const target =
        (layer.querySelector(
          `[data-page-key="${floorId}:${pageIndex}"]`,
        ) as HTMLElement | null) ??
        (layer.querySelector(
          `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
        ) as HTMLElement | null);
      if (!target) return false;

      const targetPdfDocument = activePdfDocuments.get(floorId);
      if (
        targetPdfDocument &&
        target.dataset.pdfAssetId !== targetPdfDocument.assetId
      ) {
        return false;
      }

      if (!isCurrentPageJump({ ...request, snapshots })) return false;

      const offset = getElementOffsetWithinLayer(target, layer);
      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;
      setActivePageKey(`${floorId}:${pageIndex}`);

      {
        const prev = transformRef.current;
        const frame = target.closest<HTMLElement>("[data-page-frame]") ?? target;
        const layoutPage = {
          key: `${floorId}:${pageIndex}`, left:offset.left, top:offset.top,
          width:frame.offsetWidth, height:frame.offsetHeight,
        };
        const insets = {...viewerSideInsets(viewport), top:viewerTopInset(viewport)};
        let next: ViewerTransform;
        if (landBelowChrome) {
          const page = measureViewerPages(viewport, prev).find(page => page.key === layoutPage.key) ?? layoutPage;
          const bandWidth = Math.max(80, viewport.clientWidth - insets.left - insets.right);
          const raw = fitToPage
            ? fitPageTransform("fit-page", page, viewport.clientWidth, viewport.clientHeight, insets)
            : {
              tx:insets.left + bandWidth / 2 - (page.left + page.width / 2) * prev.scale,
              ty:insets.top + VIEWER_PAGE_GAP * prev.scale - page.top * prev.scale,
              scale:prev.scale,
            };
          next = clampPublicNavigation(raw, viewport, prev);
        } else {
          next = fitToPage
            ? fitPageTransform("fit-page", layoutPage, viewport.clientWidth, viewport.clientHeight, insets)
            : transformForPageJump({
              offset, targetWidth:frame.offsetWidth,
              viewportWidth:viewport.clientWidth, viewportHeight:viewport.clientHeight,
              layerWidth:layerSize.w, layerHeight:layerSize.h, currentScale:prev.scale,
            });
        }
        applyLiveTransform(next);
        setTransform(next);
        userMovedRef.current = true;
      }
      if(fitToPage){if(explicitFitPageRef)explicitFitPageRef.current=`${floorId}:${pageIndex}`;setZoomMode("fit-page");}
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
      setActivePageKey,
      applyLiveTransform,
      explicitFitPageRef,
      setZoomMode,
      setTransform,
      transformRef,
      userMovedRef,
      viewportRef,
      zoomLayerRef,
    ],
  );

  // Page changes hold navigation until their view settles. Restore uses the
  // private jump directly; user page/search jumps cannot take its abort slot.
  const handleJump = useCallback(
    async (floorId: string, pageIndex: number, fitToPage = false) => {
      if (pageViewChangingRef.current) return false;
      return jumpToPage(floorId, pageIndex, fitToPage, true);
    }, [jumpToPage],
  );

  const handleJumpToSearchResult = useCallback(
    async (result: RailSearchResult) => {
      if (pageViewChangingRef.current) return;
      if (!result.bounds) {
        const jumped = await jumpToPage(result.floorId, result.pageIndex);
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
        const jumped = await jumpToPage(result.floorId, result.pageIndex);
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

      const layerSize = getNavigationLayerSize(layer, layerNaturalRef.current);
      layerNaturalRef.current = layerSize;

      const view=pageViewFromElement(target),size=pageViewSize(target.offsetWidth,target.offsetHeight,view),center=pageViewPoint({x:result.bounds.centerX/target.offsetWidth,y:result.bounds.centerY/target.offsetHeight},view);
      const matchSize = pageViewSize(result.bounds.width, result.bounds.height, view);
      const next = clampPublicNavigation(transformForSearchResult({
        offset: getElementOffsetWithinLayer(target, layer),
        bounds: {centerX:center.x*size.width,centerY:center.y*size.height, ...matchSize},
        lineHeight: result.lineHeight,
        insets: viewerSearchInsets(viewport),
        phone: isPhonePageRail(),
        viewportWidth: viewport.clientWidth,
        viewportHeight: viewport.clientHeight,
        layerWidth: layerSize.w,
        layerHeight: layerSize.h,
        currentScale: transformRef.current.scale,
      }), viewport, transformRef.current);
      setActiveSearchResultId(result.id);
      setActivePageKey(result.sheetKey);
      applyLiveTransform(next);
      setZoomMode("custom");
    },
    [
      applyLiveTransform,
      activePdfDocuments,
      beginPageJump,
      jumpToPage,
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

  const pageTarget = useCallback((key: string | null) => {
    if (!key) return null;
    return [...(zoomLayerRef.current?.querySelectorAll<HTMLElement>("[data-page-key]") ?? [])].find(target => target.dataset.pageKey === key) ?? null;
  }, [zoomLayerRef]);

  const capturePageView = useCallback((zoomMode: ZoomMode, selectedPageKeys: string[]): PageHistoryView => {
    const target = pageTarget(activePageKey), layer = zoomLayerRef.current;
    return {
      activePageKey,
      transform: { ...transformRef.current },
      zoomMode,
      selectedPageKeys: [...selectedPageKeys],
      ...(target && layer ? { pageOffset: getElementOffsetWithinLayer(target, layer) } : {}),
    };
  }, [activePageKey, pageTarget, transformRef, zoomLayerRef]);

  const beginPageViewChange = useCallback(() => {
    pageViewChangingRef.current = true;
    pageJumpAbortRef.current?.abort();
  }, []);
  const endPageViewChange = useCallback(() => { pageViewChangingRef.current = false; }, []);
  const currentNavigation = useRef({ prepareGeometryForJump, jumpToPage, sheetEntries });
  useLayoutEffect(() => { currentNavigation.current = { prepareGeometryForJump, jumpToPage, sheetEntries }; });

  const restorePageView = useCallback(async (
    view: PageHistoryView,
    order: PageOrderReference[],
    selection?: string[],
  ): Promise<PageHistoryView> => {
    // The saved order and its page wrappers must commit before geometry or
    // camera writes. Older jumps and observer records cannot own this swap.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    if (!mountedRef.current || !activeRef.current) return view;
    const entries = currentNavigation.current.sheetEntries;
    const visibleKeys = order.length
      ? order.filter(page => !page.hidden).map(page => `${page.floorId}:${page.pageIndex}`)
      : entries.map(entry => entry.key);
    const selectedPageKeys = (selection ?? view.selectedPageKeys).filter(key => visibleKeys.includes(key));
    const requested = selection?.[0] ?? view.activePageKey;
    const activeKey = requested && visibleKeys.includes(requested) ? requested : visibleKeys[0] ?? null;
    if (!activeKey) return { ...view, activePageKey: null, selectedPageKeys };
    const split = activeKey.lastIndexOf(":"), floorId = activeKey.slice(0, split), pageIndex = Number(activeKey.slice(split + 1));
    if (selection || activeKey !== view.activePageKey) {
      if (!(await currentNavigation.current.jumpToPage(floorId, pageIndex))) throw new Error("Page view is not ready.");
    } else {
      const request = beginPageJump();
      const snapshots = await currentNavigation.current.prepareGeometryForJump(floorId, pageIndex, request);
      if (!activeRef.current || !mountedRef.current) return view;
      if (!snapshots || !isCurrentPageJump({ ...request, snapshots })) throw new Error("Page geometry changed during restore.");
      const target = pageTarget(activeKey), layer = zoomLayerRef.current;
      if (!target || !layer) throw new Error("Page layout is not ready.");
      const offset = getElementOffsetWithinLayer(target, layer);
      const next = {
        ...view.transform,
        tx: view.transform.tx + ((view.pageOffset?.left ?? offset.left) - offset.left) * view.transform.scale,
        ty: view.transform.ty + ((view.pageOffset?.top ?? offset.top) - offset.top) * view.transform.scale,
      };
      layerNaturalRef.current = getNavigationLayerSize(layer, layerNaturalRef.current);
      setActivePageKey(activeKey);
      applyLiveTransform(next);
      setTransform(next);
      setZoomMode(view.zoomMode);
      if (explicitFitPageRef) explicitFitPageRef.current = view.zoomMode === "custom" ? null : activeKey;
      userMovedRef.current = true;
      notifyViewerInteraction();
    }
    const target = pageTarget(activeKey), layer = zoomLayerRef.current;
    return {
      activePageKey: activeKey, transform: { ...transformRef.current },
      zoomMode: view.zoomMode, selectedPageKeys,
      ...(target && layer ? {pageOffset: getElementOffsetWithinLayer(target, layer)} : {}),
    };
  }, [applyLiveTransform, beginPageJump, explicitFitPageRef, isCurrentPageJump, layerNaturalRef,
    notifyViewerInteraction, pageTarget, setActivePageKey, setTransform, setZoomMode, transformRef, userMovedRef, zoomLayerRef]);

  const handlePageNumberChange = useCallback(
    (pageNumber: number) => {
      const entry = findSheetEntryByPageNumber(sheetEntries, pageNumber);
      return entry ? handleJump(entry.floorId, entry.pageIndex) : undefined;
    },
    [handleJump, sheetEntries],
  );

  const handlePageNumberInputChange=useCallback((pageNumber:number)=>{
    const entry=findSheetEntryByPageNumber(sheetEntries,pageNumber);
    return entry?handleJump(entry.floorId,entry.pageIndex,true):undefined;
  },[handleJump,sheetEntries]);

  return {
    pageViewChangingRef,
    activePageKey,
    capturePageView,
    beginPageViewChange,
    restorePageView,
    endPageViewChange,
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
    handlePageNumberInputChange,
    handlePagesLoaded,
    handleRendererReady,
  };
}

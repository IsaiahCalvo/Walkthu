"use client";
import {TextMarkupNavigationProvider} from "./text-markup/text-markup-navigation";
import {toSurveyZoom} from "./viewer-zoom-units";

import {
  memo,
  useMemo,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type CSSProperties,
} from "react";
import type { PinLayerAction } from "./pin-layer/pin-state";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
  dispatchWalkthroughEvent,
  addWalkthroughEventListener,
} from "@/lib/walkthrough-events";
import { ViewerTopBar } from "./viewer-top-bar";
import { TooltipProvider } from "./survey/tabs/Tooltip";
import { FloorRail } from "./floor-rail";
import { useViewerOpeningReady } from "./viewer-opening-state";
import { DrawingSyncStatus } from "./drawing-sync-status";
import { useViewerPageOrder } from "./use-viewer-page-order";
import type { PageHistoryViewController } from "./page-history-view";
import { PageOrderDisplayProvider } from "./page-order-display";
import {planPageAction} from "./page-action-plan";
import {PageActionsProvider} from "./page-actions-context";
import {flushPageNoteSaves} from "./pin-layer/use-note-autosave";
import {useSurveySelectionPolicy} from "./survey/use-survey-selection-policy";
import {SurveyCanvasRuntime} from "./survey/canvas-runtime";
import { NodeDock } from "./node-dock";
import { ViewerToolbar } from "./viewer-toolbar";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import {useViewerCommandShortcuts} from "./use-viewer-command-shortcuts";
import {ShortcutHelp} from "./shortcut-help";
import {readOpeningChrome} from "./opening-chrome-state";
import {ViewerCanvasLoading} from "./viewer-canvas-loading";
import {ViewerPdfControls} from "./pdf-tools-button";
import { ZoomControls } from "./zoom-controls";
import { WalkthroughViewerCanvasLayer } from "./walkthrough-viewer-canvas-layer";
import { WalkthroughViewerEmptyState } from "./walkthrough-viewer-empty-state";
import { useNodeDockSelection } from "./use-node-dock-selection";
import { useViewerAudioSession } from "./use-viewer-audio-session";
import { useSurveyPanTextSelection } from "./use-survey-pan-text-selection";
import { useViewerDragPan } from "./use-viewer-drag-pan";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import { useViewerToolState } from "./use-viewer-tool-state";
import { useViewerWheelNavigation } from "./use-viewer-wheel-navigation";
import { useViewerTouchNavigation } from "./use-viewer-touch-navigation";
import { useViewerEdgeNavigation } from "./use-viewer-edge-navigation";
import { useViewerScrollSurface } from "./use-viewer-scroll-surface";
import { SurveyViewportScrollbars } from "./survey/survey-viewport-scrollbars";
import { useViewerZoomControls } from "./use-viewer-zoom-controls";
import { ViewerModeProvider, type ViewerMode } from "./viewer-mode";
import { NotesMediaProvider } from "../notes/notes-media-context";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { NotesSourceReadyProvider } from "../notes/notes-source-state";
import {
  useInitialViewerSession,
  usePersistViewerSession,
  useViewerTransformSession,
} from "./use-viewer-transform-session";

type Props = {
  initialData: WalkthroughDetails;
  isActive?: boolean;
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  nodeToolbarVisibleCount?: number;
  /**
   * SHARE-01 — viewer rendering mode. Defaults to "edit" so existing call
   * sites (the owner /walkthroughs/[id] page) don't have to opt in. The
   * /shared/<token> public route passes "readonly" along with share-link
   * metadata so the top bar can render the lock banner with expiry text.
   */
  mode?: ViewerMode;
  shareCreatedAt?: string | null;
  shareExpiresAt?: string | null;
};

const ENABLE_VIEWER_DEBUG_LOGS = false;
let viewerInteractionRafId: number | null = null;

const viewerEditorialStyle = {
  color: "var(--text-primary)",
} satisfies CSSProperties;

function notifyViewerInteraction() {
  if (viewerInteractionRafId !== null) return;
  viewerInteractionRafId = window.requestAnimationFrame(() => {
    viewerInteractionRafId = null;
    dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
  });
}

const subscribeClientReady = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

// Session zoom and tool preferences exist only in the browser. Mount the
// interactive viewer after hydration so React never hydrates server defaults
// over the restored canvas transform.
export const WalkthroughViewer = memo(function WalkthroughViewer(props: Props) {
  const ready = useSyncExternalStore(subscribeClientReady, clientReady, serverReady);
  return ready ? <WalkthroughViewerClient {...props}/> : <div className="h-full w-full bg-[var(--bg-base)]" aria-label="Loading canvas"/>;
});

const WalkthroughViewerClient = memo(function WalkthroughViewerClient({
  initialData,
  isActive = true,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeToolbarVisibleCount = 8,
  mode = "edit",
  shareCreatedAt = null,
  shareExpiresAt = null,
}: Props) {
  const initialViewerSession = useInitialViewerSession(initialData.id);
  const name = initialData.name;
  const { activeTool, setActiveTool } = useViewerToolState({
    initialTool: readOpeningChrome(initialData.id).tool ?? initialViewerSession?.activeTool ?? "select",
    readonly: mode === "readonly",
    isActive,
  });
  const {
    selectedTemplateId,
    selectedNodeTypeId,
    setSelectedTemplateId,
    setSelectedNodeTypeId,
  } = useNodeDockSelection({
    templates: initialData.templates,
    fallbackNodeTypes: initialData.nodeTypes,
  });
  const {
    activeRecordingId,
    activeRecordingPausedAt,
    activeRecordingForUi,
    hasActiveRecording,
    mergedAudioRecordings,
    latestCompletedRecording,
    setActiveRecordingId,
    handleActiveRecordingPausedChange,
    handleRecordingCompleted,
    handleDeleteRecording,
  } = useViewerAudioSession({
    walkthroughId: initialData.id,
    initialActiveRecording: initialData.activeRecording,
    initialAudioRecordings: initialData.audioRecordings,
    initialLatestCompletedRecording: initialData.latestCompletedRecording,
  });
  const notesRailRootId = `viewer-notes-rail-root-${initialData.id}`;
  const pinSidebarRootId = `viewer-pin-sidebar-root-${initialData.id}`;
  const [subRowPortalTarget, setSubRowPortalTarget] =
    useState<HTMLDivElement | null>(null);

  // PinLayer owns its reducer; the shell keeps only the dispatch bridge used by toolbar chrome.
  const pinLayerDispatchRef = useRef<Dispatch<PinLayerAction> | null>(null);

  useSurveySelectionPolicy({tool:activeTool,isActive,clear:()=>{
    pinLayerDispatchRef.current?.({type:"PIN_DESELECTED"});
    dispatchWalkthroughEvent("walkthrough.annotations.selection.changed",{walkthroughId:initialData.id,annotationIds:[]});
    dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed",{walkthroughId:initialData.id,annotationIds:[]});
  }});

  // Optional playback bridge; null when the global audio panel owns playback.
  const playbackSeekRef = useRef<((nodeId: string) => void) | null>(null);

  const {
    transform,
    setTransform,
    transformRef,
    zoomMode,
    setZoomMode,
    viewportRef,
    zoomLayerRef,
    userMovedRef,
    layerNaturalRef,
    viewportSizeRef,
    panFrameMonitorRef,
    zoomPerfRef,
    scrollPerfRef,
    applyLiveTransform,
    animateToTransform,
    zoomTargetRef,
    zoomDisplayStore,
    transformStore,
    stopZoomGlide,
    startPanFrameMonitor,
  } = useViewerTransformSession({
    initialViewerSession,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });
  const scrollerRef = useViewerScrollSurface({
    viewportRef, layerNaturalRef, transformRef, transformStore,
    applyLiveTransform, notifyViewerInteraction,
  });
  const pageViewRef = useRef<PageHistoryViewController | null>(null);
  const pageViewActiveRef = useRef(isActive);
  useLayoutEffect(() => { pageViewActiveRef.current = isActive; }, [isActive]);
  const pageSelectionRef = useRef<string[]>([]);
  const pageOrder = useViewerPageOrder({ view: pageViewRef, walkthroughId: initialData.id, initialOrder: initialData.pageOrder, initialRevision: initialData.pageOrderRevision, canEdit: mode === "edit" && isActive });
  useEffect(()=>notifyViewerInteraction(),[pageOrder.order]);
  const explicitFitPageRef=useRef<string|null>(null);
  const floorCount = initialData.floors.length;
  const isEmpty = floorCount === 0;
  const {
    activePageKey,
    pageViewChangingRef,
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
  } = useViewerPageNavigation({
    isActive,
    explicitFitPageRef,
    initialActivePageKey: initialViewerSession?.activePageKey ?? null,
    pageOrder: pageOrder.order,
    isEmpty,
    floors: initialData.floors,
    nodes: initialData.nodes,
    viewportRef,
    zoomLayerRef,
    transformScale: transform.scale,
    transformRef,
    layerNaturalRef,
    userMovedRef,
    setTransform,
    applyLiveTransform,
    setZoomMode,
    notifyViewerInteraction,
  });

  useEffect(() => addWalkthroughEventListener("walkthrough.pages.selection.changed", ({detail}) => {
    if (detail.walkthroughId === initialData.id) pageSelectionRef.current = [...detail.pageKeys];
  }), [initialData.id]);
  useLayoutEffect(() => {
    pageViewRef.current = {
      capture: () => capturePageView(zoomMode, pageSelectionRef.current.length ? pageSelectionRef.current : activePageKey ? [activePageKey] : []),
      begin: () => { stopZoomGlide(); beginPageViewChange(); },
      restore: async (view, order, selection) => {
        const restored = await restorePageView(view, order, selection);
        if (pageViewActiveRef.current) dispatchWalkthroughEvent("walkthrough.pages.selection.changed", {walkthroughId: initialData.id, pageKeys: restored.selectedPageKeys});
        return restored;
      },
      end: endPageViewChange,
    };
    return () => { pageViewRef.current = null; };
  }, [activePageKey, beginPageViewChange, capturePageView, endPageViewChange, initialData.id, isActive, restorePageView, stopZoomGlide, zoomMode]);

  const surveyZoomStore=useMemo(()=>({subscribe:zoomDisplayStore.subscribe,getScale:()=>toSurveyZoom(zoomDisplayStore.getScale())}),[zoomDisplayStore]);
  const pageKeys = useMemo(() => sheetEntries.map((entry) => entry.key), [sheetEntries]);
  const pageCountsReady = initialData.floors.every((floor) => !floor.floor_assets.some((asset) => asset.id === floor.active_asset_id && asset.format === "pdf") || Boolean(pdfPageCounts[floor.id]));
  const handlePageOrderChange = async (keys: string[]) => {
    if (!pageCountsReady || keys.length !== sheetEntries.length || new Set(keys).size !== keys.length) return false;
    const byKey = new Map(sheetEntries.map((entry) => [entry.key, entry]));
    const order = keys.flatMap((key) => {
      const entry = byKey.get(key);
      return entry?.assetId ? [pageOrder.order.find(page=>page.floorId===entry.floorId&&page.assetId===entry.assetId&&page.pageIndex===entry.pageIndex)??{ floorId: entry.floorId, assetId: entry.assetId, pageIndex: entry.pageIndex }] : [];
    });
    if (order.length !== keys.length) return false;
    userMovedRef.current=true;
    return pageOrder.saveOrder([...order,...pageOrder.order.filter(page=>page.hidden)]);
  };

  const handlePageAction = async (action:string, keys:string[],anchor?:string) => {
    if(!pageCountsReady || pageOrder.pending)return false;
    const order = sheetEntries.flatMap(entry=>entry.assetId?[pageOrder.order.find(page=>page.floorId===entry.floorId&&page.assetId===entry.assetId&&page.pageIndex===entry.pageIndex)??{floorId:entry.floorId,assetId:entry.assetId,pageIndex:entry.pageIndex}]:[]);
    if(order.length!==sheetEntries.length)return false;
    let plan;
    try{plan=planPageAction({order:[...order,...pageOrder.order.filter(page=>page.hidden)],keys,action,revision:pageOrder.revision,anchor});}catch(error){pageOrder.reportError(error instanceof Error?error.message:"Could not change these pages.");return false;}
    if(!plan)return false;
    userMovedRef.current=true;
    const sources=new Set(plan.copies.map(copy=>`${copy.floorId}:${copy.sourcePageIndex}`));
    const sourceNodes=new Set(initialData.nodes.filter(node=>sources.has(`${node.floor_id}:${node.pageIndex}`)).map(node=>node.id));
    for(const source of sources)for(const pin of document.querySelectorAll<HTMLElement>(`[data-page-key="${CSS.escape(source)}"] [data-pin-id]`))if(pin.dataset.pinId&&!pin.dataset.pinId.startsWith("optimistic-"))sourceNodes.add(pin.dataset.pinId);
    const saved = await pageOrder.saveOrder(plan.order,true,plan.copies,()=>flushPageNoteSaves(initialData.id,[...sourceNodes]),plan.selection);
    if(saved){
      dispatchWalkthroughEvent("walkthrough.annotations.selection.changed",{walkthroughId:initialData.id,annotationIds:[]});
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed",{walkthroughId:initialData.id,annotationIds:[]});
      pinLayerDispatchRef.current?.({type:"PIN_DESELECTED"});
      pinLayerDispatchRef.current?.({type:"POPUPS_ALL_CLOSED"});
    }
    return saved;
  };

  usePersistViewerSession({
    walkthroughId: initialData.id,
    activeTool,
    zoomMode,
    activePageKey,
    transform,
  });

  const initialFitDoneRef = useRef(false);
  useViewerInitialCentering({
    isActive,
    cameraHeldRef:pageViewChangingRef,
    initialFitDoneRef,
    applyLiveTransform,
    viewportRef,
    zoomLayerRef,
    userMovedRef,
    layerNaturalRef,
    viewportSizeRef,
    transformRef,
    setTransform,
  });

  const openingReady = useViewerOpeningReady({ viewportRef, initialFitDoneRef, isActive, isEmpty });

  const {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  } = useViewerZoomControls({
    cameraHeldRef:pageViewChangingRef,
    zoomMode,
    explicitFitPageRef,
    isActive,
    activePageKey,
    animateToTransform,
    zoomTargetRef,
    viewportRef,
    transformRef,
    layerNaturalRef,
    zoomPerfRef,
    applyLiveTransform,
    setZoomMode,
    notifyViewerInteraction,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });
  useViewerCommandShortcuts({isActive,viewportRef,transformRef,layerNaturalRef,applyLiveTransform,onFitWidth,onFitHeight,onStopFit:()=>setZoomMode("custom"),notifyViewerInteraction});


  useViewerWheelNavigation({
    animateToTransform,
    zoomTargetRef,
    viewportRef,
    transformRef,
    viewportSizeRef,
    layerNaturalRef,
    panFrameMonitorRef,
    zoomPerfRef,
    scrollPerfRef,
    applyLiveTransform,
    startPanFrameMonitor,
    setZoomMode,
    notifyViewerInteraction,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });

  useSurveyPanTextSelection({viewportRef,enabled:isActive && activeTool === "pan"});
  const stopPanGlide = useViewerDragPan({
    viewportRef,
    enabled: activeTool === "pan",
    transformRef,
    viewportSizeRef,
    layerNaturalRef,
    panFrameMonitorRef,
    scrollPerfRef,
    applyLiveTransform,
    startPanFrameMonitor,
    notifyViewerInteraction,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });

  useViewerTouchNavigation({ viewportRef, transformRef, layerNaturalRef, applyLiveTransform, animateToTransform, notifyViewerInteraction, setZoomMode });
  useViewerEdgeNavigation({ viewportRef, zoomLayerRef, transformRef, layerNaturalRef, applyLiveTransform });

  return (
    <TooltipProvider>
    <ViewerActiveStateProvider
      value={{ walkthroughId: initialData.id, isActive }}
    >
      <TextMarkupNavigationProvider entries={sheetEntries} jump={handleJump}>
      <SurveyCanvasRuntime scaleSource={zoomDisplayStore}>
      <PageOrderDisplayProvider order={pageOrder.order} pending={pageOrder.pending} keys={pageKeys} enabled={pageOrder.order.length > 0 && pageCountsReady}>
      <PageActionsProvider entries={sheetEntries} pending={pageOrder.pending} enabled={mode==="edit"&&isActive&&pageCountsReady} onAction={handlePageAction} onOrderChange={handlePageOrderChange}>
      <NotesSourceReadyProvider ready={initialData.detailLevel !== "initial"}>
      <ViewerModeProvider value={{ mode, shareCreatedAt, shareExpiresAt }}>
        <NotesMediaProvider walkthroughId={initialData.id} records={initialData.mediaAssets}>
        <div
          data-testid="walkthrough-viewer"
          data-walkthrough-id={initialData.id}
          data-viewer-active={isActive?"true":"false"}
          data-viewer-ready={openingReady ? "true" : "false"}
          data-viewer-chrome-ready="true"
          data-mode={mode}
          className="viewer-editorial flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
          style={viewerEditorialStyle}
        >
          <ShortcutHelp isActive={isActive} readonly={mode!=="edit"} supportedChords={["mod+=","mod+-","mod+0","mod+1","mod+2","mod+m","pageup","pagedown","mod+f","mod+g","mod+shift+g","enter","shift+enter","mod+s","mod+p","mod+z","mod+shift+z","mod+y","mod+c","mod+x","mod+v","mod+shift+v","mod+d","delete","backspace","arrows","shift+arrows","escape","shift+s","alt+drag","shift+click","alt+click","alt+right-drag","ctrl+alt+drag","click","mod+]","mod+shift+]","mod+[","mod+shift+["]}/>
          <ViewerToolbar
            activeTool={activeTool}
            onToolChange={setActiveTool}
            actions={<>
              <ViewerPdfControls walkthroughId={initialData.id} floors={initialData.floors} activeFloorId={activeSheetEntry?.floorId??null} title={name}/>
              <ViewerTopBar
                walkthroughId={initialData.id}
                title={name}
                activeRecordingId={activeRecordingId}
                activeRecordingPausedAt={activeRecordingPausedAt}
                onActiveRecordingChange={setActiveRecordingId}
                onActiveRecordingPausedChange={
                  handleActiveRecordingPausedChange
                }
                onRecordingCompleted={handleRecordingCompleted}
              />
            </>}
            nodeDock={
              <NodeDock
                templates={initialData.templates}
                fallbackNodeTypes={initialData.nodeTypes}
                selectedTemplateId={selectedTemplateId}
                selectedNodeTypeId={selectedNodeTypeId}
                onTemplateChange={setSelectedTemplateId}
                onNodeTypeChange={setSelectedNodeTypeId}
                visibleTileLimit={nodeToolbarVisibleCount}
                placement="command-bar"
              />
            }
            selectedNodeTypeId={selectedNodeTypeId}
            activePage={activeSheetEntry?{floorId:activeSheetEntry.floorId,pageIndex:activeSheetEntry.pageIndex}:null}
            subRowPortalTarget={subRowPortalTarget}
          />

          <div
            data-popup-portal
            className="relative flex flex-1 min-h-0 overflow-hidden"
          >
            <FloorRail
              walkthroughId={initialData.id}
              sheetEntries={sheetEntries}
              onPageOrderChange={mode === "edit" && isActive && pageCountsReady ? handlePageOrderChange : undefined}
              onPageAction={mode === "edit" && isActive && pageCountsReady ? handlePageAction : undefined}
              pageOrderPending={pageOrder.pending}
              pageOrderError={pageOrder.error}
              floors={initialData.floors}
              nodes={initialData.nodes}
              pdfPageCounts={pdfPageCounts}
              activePageKey={activePageKey}
              searchResults={searchResults}
              activeSearchResultId={activeSearchResultId}
              onSearchResultsChange={setSearchResults}
              onActiveSearchResultChange={setActiveSearchResultId}
              onJump={handleJump}
              onJumpToSearchResult={handleJumpToSearchResult}
              syncStatus={<DrawingSyncStatus walkthroughId={initialData.id} ownsActiveViewer={isActive} readonly={mode === "readonly"}/>}

            />

            {/* Outer wrapper positions chrome; inner viewport hosts the transform-only canvas. */}
            <div className="relative ml-12 flex min-w-0 min-h-0 flex-1 flex-col overflow-clip">
              <div
                ref={setSubRowPortalTarget}
                data-testid="viewer-tool-subrow-slot"
                className="absolute left-0 top-0 right-12 z-[100] empty:hidden"
              />
              <div className="relative min-h-0 flex-1">
                <div
                  ref={viewportRef}
                  data-testid="viewer-viewport"
                  data-viewer-tool={activeTool}
                  style={{ touchAction: "none" }}
                  className={`absolute inset-y-0 left-0 right-12 overflow-hidden ${
                    activeTool === "pan"
                      ? "cursor-grab active:cursor-grabbing"
                      : "cursor-default"
                  }`}
                >
                  {isEmpty ? (
                    <WalkthroughViewerEmptyState
                      walkthroughId={initialData.id}
                    />
                  ) : (
                    <>
                    <div data-viewer-page-content inert={!openingReady} style={{opacity:openingReady?1:0}} className="absolute inset-0">
                    <WalkthroughViewerCanvasLayer
                      initialData={initialData}
                      isActive={isActive}
                      activeTool={activeTool}
                      transform={transform}
                      zoomLayerRef={zoomLayerRef}
                      viewportRef={viewportRef}
                      pdfPageCounts={pdfPageCounts}
                      selectedNodeTypeId={selectedNodeTypeId}
                      accountPlan={accountPlan}
                      transcriptionMode={transcriptionMode}
                      pinLayerDispatchRef={pinLayerDispatchRef}
                      playbackSeekRef={playbackSeekRef}
                      activeRecordingForUi={activeRecordingForUi}
                      hasActiveRecording={hasActiveRecording}
                      mergedAudioRecordings={mergedAudioRecordings}
                      latestCompletedRecording={latestCompletedRecording}
                      notesRailRootId={notesRailRootId}
                      pinSidebarRootId={pinSidebarRootId}
                      railControls={
                        <ZoomControls
                          scaleStore={surveyZoomStore}
                          scale={toSurveyZoom(transform.scale)}
                          zoomMode={zoomMode}
                          activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                          pageCount={sheetEntries.length}
                          onZoomIn={onZoomIn}
                          onZoomOut={onZoomOut}
                          onZoomPercentChange={onZoomPercentChange}
                          onPageNumberChange={handlePageNumberChange}
                          onPageNumberInputChange={handlePageNumberInputChange}
                          onFitPage={onFitPage}
                          onFitWidth={onFitWidth}
                          onFitHeight={onFitHeight}
                          placement="rail"
                          railOpen={false}
                        />
                      }
                      searchResultsByPage={searchResultsByPage}
                      activeSearchResultId={activeSearchResultId}
                      onPagesLoaded={handlePagesLoaded}
                      onRendererReady={handleRendererReady}
                      onDeleteRecording={handleDeleteRecording}
                    />
                    </div>
                    {!openingReady ? <ViewerCanvasLoading name={name} /> : null}
                    </>
                  )}
                </div>

                <div className="survey-controls pointer-events-none absolute inset-y-0 left-0 right-12 hidden min-[601px]:block">
                  <SurveyViewportScrollbars
                    scrollerRef={scrollerRef}
                    viewportRef={viewportRef}
                    contentRef={zoomLayerRef}
                    disabled={!isActive || isEmpty || !openingReady}
                    onScrollbarGrab={() => { stopPanGlide(); stopZoomGlide(); }}
                  />
                </div>

                {mode === "edit" && isActive && openingReady ? (
                  <FavoriteToolsDock
                    activeTool={activeTool}
                    onToolChange={setActiveTool}
                    selectedNodeTypeId={selectedNodeTypeId}
                    onNodeTypeChange={setSelectedNodeTypeId}
                  />
                ) : null}
              </div>

              <div
                id={notesRailRootId}
                className="pointer-events-none absolute inset-y-0 right-0 z-[110] w-[var(--notes-rail-width,0px)] overflow-hidden bg-[var(--bg-canvas)]"
              />
              {/* Portal target for the per-pin sidebar, aligned to canvas viewport bounds. */}
              <div
                id={pinSidebarRootId}
                className="pointer-events-none absolute inset-0 z-40"
              />
            </div>
          </div>
        </div>
        </NotesMediaProvider>
      </ViewerModeProvider>
      </NotesSourceReadyProvider>
      </PageActionsProvider>
      </PageOrderDisplayProvider>
      </SurveyCanvasRuntime>
      </TextMarkupNavigationProvider>
    </ViewerActiveStateProvider>
    </TooltipProvider>
  );
});

WalkthroughViewer.displayName = "WalkthroughViewer";

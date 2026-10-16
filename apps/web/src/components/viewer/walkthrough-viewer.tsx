"use client";

import {
  memo,
  useMemo,
  useRef,
  useState,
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
} from "@/lib/walkthrough-events";
import { ViewerTopBar } from "./viewer-top-bar";
import { usePhysicalLevels } from "./physical-levels/use-physical-levels";
import { resolveActiveFloorAsset } from "./floor-rail-model";
import { IndoorTrackingPanel } from "./indoor-tracking/indoor-tracking-panel";
import { FloorRail } from "./floor-rail";
import { NodeDock } from "./node-dock";
import { ViewerToolbar } from "./viewer-toolbar";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { ViewerRailActions } from "./viewer-rail-actions";
import { ZoomControls } from "./zoom-controls";
import { WalkthroughViewerCanvasLayer } from "./walkthrough-viewer-canvas-layer";
import { WalkthroughViewerEmptyState } from "./walkthrough-viewer-empty-state";
import { useNodeDockSelection } from "./use-node-dock-selection";
import { useViewerAudioSession } from "./use-viewer-audio-session";
import { useViewerDragPan } from "./use-viewer-drag-pan";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import { useViewerToolState } from "./use-viewer-tool-state";
import { useViewerWheelNavigation } from "./use-viewer-wheel-navigation";
import { useViewerZoomControls } from "./use-viewer-zoom-controls";
import { ViewerModeProvider, type ViewerMode } from "./viewer-mode";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { PageLinkToolButton } from "./page-links/link-icon";
import { useViewerPageLinks } from "./page-links/use-viewer-page-links";
import { ViewerPageLinkOverlay } from "./page-links/viewer-page-link-overlay";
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

export const WalkthroughViewer = memo(function WalkthroughViewer({
  initialData,
  isActive = true,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeToolbarVisibleCount = 8,
  mode = "edit",
  shareCreatedAt = null,
  shareExpiresAt = null,
}: Props) {
  const viewerSessionRestoration = useInitialViewerSession(initialData.id);
  const initialViewerSession = viewerSessionRestoration.snapshot;
  const name = initialData.name;
  const [pageLinksOpen, setPageLinksOpen] = useState(false);
  const [trackingFixing, setTrackingFixing] = useState(false);
  const [pdfMetadataAssets, setPdfMetadataAssets] = useState<Record<string, string>>({});
  const { activeTool, setActiveTool } = useViewerToolState({
    restoration: viewerSessionRestoration,
    initialTool: initialViewerSession?.activeTool ?? "select",
    readonly: mode === "readonly",
    isActive:
      isActive && viewerSessionRestoration.ready && !pageLinksOpen && !trackingFixing,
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
    startPanFrameMonitor,
    sessionRestored,
  } = useViewerTransformSession({
    restoration: viewerSessionRestoration,
    initialViewerSession,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });
  const floorCount = initialData.floors.length;
  const isEmpty = floorCount === 0;
  const {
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
    cancelPageJump,
  } = useViewerPageNavigation({
    restoration: viewerSessionRestoration,
    isActive,
    initialActivePageKey: initialViewerSession?.activePageKey ?? null,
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

  const levelSheets = useMemo(() => sheetEntries.flatMap(sheet => {
    const floor = initialData.floors.find(f => f.id === sheet.floorId);
    const asset = floor && resolveActiveFloorAsset(floor);
    return asset ? [{ key: sheet.key, documentId: sheet.floorId, assetId: asset.id, pageIndex: sheet.pageIndex }] : [];
  }), [sheetEntries, initialData.floors]);
  const levelMetadataReady = initialData.floors.every(floor => {
    const asset = resolveActiveFloorAsset(floor);
    return !asset || asset.format !== "pdf" || (pdfMetadataAssets[floor.id] === asset.id &&
      Number.isSafeInteger(pdfPageCounts[floor.id]) && pdfPageCounts[floor.id] > 0);
  });
  const physicalLevels = usePhysicalLevels({ ownerId: initialData.owner_id, walkthroughId: initialData.id,
    enabled: mode === "edit" && isActive, ready: levelMetadataReady, sheets: levelSheets });
  const pageLinks = useViewerPageLinks({
    walkthroughId: initialData.id, ownerId: initialData.owner_id, sheets: sheetEntries, floors: initialData.floors,
    sourceKey: activeSheetEntry?.key ?? null, enabled: mode === "edit" && isActive,
    open: pageLinksOpen, setOpen: setPageLinksOpen, viewportRef, cancelNavigation: cancelPageJump,
    pdfPageCounts, pdfMetadataAssets, physicalFloors: physicalLevels.bindings,
    captureView: () => {
      const saved = { ...transformRef.current };
      const moved = userMovedRef.current;
      const savedZoom = zoomMode;
      return () => {
        setTransform(saved);
        applyLiveTransform(saved);
        userMovedRef.current = moved;
        setZoomMode(savedZoom);
      };
    },
  });
  const changeTool: typeof setActiveTool = tool => {
    if (pageLinks.active) pageLinks.exit(false);
    setTrackingFixing(false);
    setActiveTool(tool);
  };

  usePersistViewerSession({
    enabled: viewerSessionRestoration.ready && sessionRestored,
    walkthroughId: initialData.id,
    activeTool,
    zoomMode,
    activePageKey,
    transform,
  });

  useViewerInitialCentering({
    enabled: viewerSessionRestoration.ready && sessionRestored,
    viewportRef,
    zoomLayerRef,
    userMovedRef,
    layerNaturalRef,
    viewportSizeRef,
    transformRef,
    setTransform,
  });

  const {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  } = useViewerZoomControls({
    viewportRef,
    transformRef,
    layerNaturalRef,
    zoomPerfRef,
    applyLiveTransform,
    setZoomMode,
    notifyViewerInteraction,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });

  useViewerWheelNavigation({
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

  useViewerDragPan({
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

  return (
    <ViewerActiveStateProvider
      value={{ walkthroughId: initialData.id, isActive: isActive && !pageLinks.active && !trackingFixing }}
    >
      <ViewerModeProvider value={{ mode, shareCreatedAt, shareExpiresAt }}>
        <div
          data-testid="walkthrough-viewer"
          data-mode={mode}
          data-linking={pageLinks.active}
          className="plh-host viewer-editorial flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
          style={viewerEditorialStyle}
          onKeyDown={event => {
            if (pageLinks.active && event.key === "Escape") {
              event.preventDefault(); event.stopPropagation(); pageLinks.exit();
            }
          }}
        >
          <ViewerToolbar
            activeTool={activeTool}
            onToolChange={changeTool}
            afterPin={<PageLinkToolButton active={pageLinks.active} disabled={!isActive || sheetEntries.length < 2}
              onClick={() => pageLinks.active ? pageLinks.exit() : pageLinks.enter()} />}
            actions={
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
            }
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
            subRowPortalTarget={subRowPortalTarget}
          />

          <div
            data-popup-portal
            className="relative flex flex-1 min-h-0 overflow-hidden"
          >
            <FloorRail
              walkthroughId={initialData.id}
              floors={initialData.floors}
              nodes={initialData.nodes}
              pdfPageCounts={pdfPageCounts}
              activePageKey={pageLinks.active ? pageLinks.currentKey ?? null : activePageKey}
              searchResults={searchResults}
              activeSearchResultId={activeSearchResultId}
              onSearchResultsChange={setSearchResults}
              onActiveSearchResultChange={pageLinks.active ? () => {} : setActiveSearchResultId}
              onJump={(floorId, pageIndex) => pageLinks.active ? pageLinks.navigate(`${floorId}:${pageIndex}`) : handleJump(floorId, pageIndex)}
              onJumpToSearchResult={result => pageLinks.active ? pageLinks.navigate(result.sheetKey) : handleJumpToSearchResult(result)}
              footerAction={
                mode === "edit" && !pageLinks.active ? (
                  <ViewerRailActions
                    walkthroughId={initialData.id}
                    title={name}
                    floors={initialData.floors}
                    activeFloorId={activeSheetEntry?.floorId ?? null}
                  />
                ) : null
              }
            />

            {/* Outer wrapper positions chrome; inner viewport hosts the transform-only canvas. */}
            <div className="relative flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden"
              style={{ overflow: pageLinks.active ? "clip" : undefined }}>
              <div
                ref={setSubRowPortalTarget}
                data-testid="viewer-tool-subrow-slot"
                className="relative z-[70] mr-[max(var(--notes-rail-width,48px),var(--pin-sidebar-width,0px))] shrink-0 empty:hidden transition-[margin-right] duration-200 ease-out"
              />

              <div className="relative min-h-0 flex-1">
                <div
                  ref={viewportRef}
                  data-testid="viewer-viewport"
                  data-linking={pageLinks.active}
                  inert={pageLinks.active}
                  aria-hidden={pageLinks.active}
                  className={`plh-document absolute inset-y-0 left-0 right-[max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))] overflow-hidden transition-[right] duration-200 ease-out ${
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
                          scale={transform.scale}
                          zoomMode={zoomMode}
                          activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                          pageCount={sheetEntries.length}
                          onZoomIn={onZoomIn}
                          onZoomOut={onZoomOut}
                          onZoomPercentChange={onZoomPercentChange}
                          onPageNumberChange={handlePageNumberChange}
                          onFitPage={onFitPage}
                          onFitWidth={onFitWidth}
                          onFitHeight={onFitHeight}
                          placement="rail"
                          railOpen={false}
                        />
                      }
                      searchResultsByPage={searchResultsByPage}
                      activeSearchResultId={activeSearchResultId}
                      onPagesLoaded={(floorId, count) => {
                        handlePagesLoaded(floorId, count);
                        const assetId = pageLinks.assetIds[floorId];
                        if (assetId) setPdfMetadataAssets(previous => previous[floorId] === assetId ? previous : { ...previous, [floorId]: assetId });
                      }}
                      onRendererReady={handleRendererReady}
                      onDeleteRecording={handleDeleteRecording}
                    />
                  )}
                </div>

                <div className="pointer-events-none absolute inset-y-0 left-0 right-[max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))]">
                <IndoorTrackingPanel key={`${initialData.owner_id}:${initialData.id}:${mode}`} viewportRef={viewportRef} assetIds={pageLinks.assetIds}
                  physicalLevels={physicalLevels} archiveScope={{ ownerId: initialData.owner_id, walkthroughId: initialData.id, readOnly: mode !== "edit" }}
                  enabled={mode === "edit" && isActive} suspended={pageLinks.active} fixing={trackingFixing} onFixingChange={setTrackingFixing} />
                </div>
                {pageLinks.active && pageLinks.currentKey && <ViewerPageLinkOverlay
                  sheets={sheetEntries} assetIds={pageLinks.assetIds} currentKey={pageLinks.currentKey}
                  onNavigate={pageLinks.navigate} links={pageLinks.links} onLinksChange={pageLinks.setLinks}
                  onExit={pageLinks.exit} entryPageRect={pageLinks.entryPageRect} persistence={pageLinks.persistence} physicalLevels={physicalLevels} />}

                {mode === "edit" && isActive && !pageLinks.active ? (
                  <FavoriteToolsDock
                    activeTool={activeTool}
                    onToolChange={changeTool}
                    selectedNodeTypeId={selectedNodeTypeId}
                    onNodeTypeChange={setSelectedNodeTypeId}
                  />
                ) : null}
              </div>

              <div
                id={notesRailRootId}
                inert={pageLinks.active}
                aria-hidden={pageLinks.active}
                style={{ visibility: pageLinks.active ? "hidden" : undefined }}
                className="pointer-events-none absolute inset-y-0 right-0 z-[90] w-[var(--notes-rail-width,0px)] overflow-hidden bg-[var(--bg-canvas)]"
              />
              {/* Portal target for the per-pin sidebar, aligned to canvas viewport bounds. */}
              <div
                id={pinSidebarRootId}
                inert={pageLinks.active}
                aria-hidden={pageLinks.active}
                style={{ visibility: pageLinks.active ? "hidden" : undefined }}
                className="pointer-events-none absolute inset-y-0 right-0 z-40"
              />
            </div>
          </div>
        </div>
      </ViewerModeProvider>
    </ViewerActiveStateProvider>
  );
});

WalkthroughViewer.displayName = "WalkthroughViewer";

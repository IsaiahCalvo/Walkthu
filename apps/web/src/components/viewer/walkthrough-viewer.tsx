"use client";

import { spreadIndex, useGridColumnsSetting, usePageScroll, usePageSpread } from "./page-spread";

import { openingLabel, QuietLoading } from "@/components/skeleton/quiet-loading";
import "./viewer-room.css";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type CSSProperties,
} from "react";
import type { PinLayerAction } from "./pin-layer/pin-state";
import type { PageLocationRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { pageOrderKey } from "@/lib/page-order";
import { savePageLocationAction } from "@/app/actions/page-location-actions";
import type { SheetPageActions } from "./floor-rail-sheets-panel";
import type { PageLocationValues } from "./page-location-dialog";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import {
  WALKTHROUGH_VIEWER_INTERACTION_EVENT,
  dispatchWalkthroughSignal,
} from "@/lib/walkthrough-events";
import { ViewerTopBar } from "./viewer-top-bar";
import { PhoneRailFoot } from "./phone-rail-foot";
import { ViewerSaveBackProvider } from "./viewer-save-back";
import { FloorRail } from "./floor-rail";
import { resolveActiveFloorAsset } from "./floor-rail-model";
import { PageOrderDisplayProvider } from "./page-order-display";
import { PageOrderHistoryHandler } from "./page-order-history";
import { usePageRasterBackfill } from "./use-page-raster-backfill";
import { useSheetPageActions, usePageOrderLayout } from "./use-sheet-page-actions";
import { useViewerPageOrder } from "./use-viewer-page-order";
import { ViewerHistoryProvider } from "./viewer-history";
import type { ImportedCommentTarget } from "@/lib/annotation-comments";
import { replaceMarkSelection } from "./selection/replace-mark-selection";
import type { MarkupRow } from "./markups/markups-model";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { publishCanvasPageActions } from "./canvas-page-actions";
import { NodeDock } from "./node-dock";
import { ViewerToolbar } from "./viewer-toolbar";
import { FavoriteToolsDock } from "./favorite-tools-dock";
import { ViewerRailActions } from "./viewer-rail-actions";
import { DocumentViewPill } from "./document-view-pill";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { ZoomControls } from "./zoom-controls";
import { WalkthroughViewerCanvasLayer } from "./walkthrough-viewer-canvas-layer";
import { usePageLocations } from "./use-page-locations";
import { WalkthroughViewerEmptyState } from "./walkthrough-viewer-empty-state";
import { useNodeDockSelection } from "./use-node-dock-selection";
import { useViewerAudioSession } from "./use-viewer-audio-session";
import { useViewerDragPan } from "./use-viewer-drag-pan";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
import { reloadViewerFitted } from "./viewer-session";
import { MobileSheetHandoff } from "./mobile-sheet-handoff";
import { useViewerPageNavigation } from "./use-viewer-page-navigation";
import { useLiveThumbnailCapture } from "./use-live-thumbnail-capture";
import { useViewerToolState } from "./use-viewer-tool-state";
import { useViewerWheelNavigation } from "./use-viewer-wheel-navigation";
import { useViewerTouchNavigation } from "./use-viewer-touch-navigation";
import { PhoneHeaderPages } from "./phone-header-pages";
import { MarksHiddenChip } from "./marks-hidden-chip";
import { useMarksHiddenGuard } from "./marks-hidden";
import { useFitShortcutKeys } from "./fit-shortcut-keys";
import { useViewerZoomControls } from "./use-viewer-zoom-controls";
import { NodeSearchProvider } from "./floor-rail-node-search";
import { SelectionModeProvider } from "./selection/selection-mode";
import { NodeSelectionToolbarProvider } from "./pin-layer/node-selection-toolbar-context";
import { ViewerModeProvider, type ViewerMode } from "./viewer-mode";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import { askForAccount } from "@/lib/device-walkthrough/account-needed";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useResendDraftsWhenOnline } from "./pin-layer/draft-resend";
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

/** A no-account file has no nodes: say so instead of arming the Node tool. */
function refuseNodeTool(tool: string): boolean {
  if (tool !== "place-node") return false;
  askForAccount("nodes");
  return true;
}

type FloorRailProps = Parameters<typeof FloorRail>[0];

/** The rail's page menu and drag, inside the undo list's provider. */
function FloorRailWithPageActions({
  pageActionsInput,
  pageLocations,
  onPageLocationSaved,
  ...railProps
}: FloorRailProps & {
  pageActionsInput: Parameters<typeof useSheetPageActions>[0];
  /** Present only when the `suite` flag is on (KAL-587). */
  pageLocations?: PageLocationRecord[];
  onPageLocationSaved: (page: PageLocationRecord) => void;
}) {
  const { walkthroughId } = pageActionsInput;
  const onPageCopied = useCallback(
    () => dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId }),
    [walkthroughId],
  );
  const basePageActions = useSheetPageActions({ ...pageActionsInput, onPageCopied });
  const locatedPageActions = usePageLocationActions(
    walkthroughId,
    basePageActions,
    pageLocations,
    onPageCopied,
    onPageLocationSaved,
  );
  // A new drawing version changes the page's file, which the open viewer
  // loaded at start, so the page reloads with it (KAL-600), fitted afresh
  // because the new file may be a different size.
  const pageActions = useMemo<SheetPageActions | undefined>(
    () =>
      locatedPageActions && {
        ...locatedPageActions,
        // A no-account file has one version: the file on this device.
        ...(isDeviceWalkthrough(walkthroughId)
          ? {}
          : { drawingVersions: { walkthroughId, onRevised: () => reloadViewerFitted(walkthroughId) } }),
      },
    [locatedPageActions, walkthroughId],
  );
  useEffect(
    () => publishCanvasPageActions(walkthroughId, pageActions),
    [pageActions, walkthroughId],
  );
  return <FloorRail {...railProps} pageActions={pageActions} />;
}

/** Adds the page Building, Wing and Floor editor when the suite flag is on. */
function usePageLocationActions(
  walkthroughId: string,
  pageActions: SheetPageActions | undefined,
  pageLocations: PageLocationRecord[] | undefined,
  onSaved: () => void,
  remember: (page: PageLocationRecord) => void,
): SheetPageActions | undefined {
  return useMemo(() => {
    if (!pageActions || !pageLocations) return pageActions;
    const known = new Map<string, PageLocationValues>(
      pageLocations.map((page) => [
        pageOrderKey(page),
        { building: page.building, wing: page.wing, floorLabel: page.floorLabel },
      ]),
    );
    return {
      ...pageActions,
      pageLocationFor: (key) => known.get(key) ?? null,
      onSavePageLocation: async (key, values) => {
        const [floorId, rawIndex] = key.split(":");
        const pageIndex = Number(rawIndex);
        if (!floorId || !Number.isSafeInteger(pageIndex)) {
          return { ok: false, reason: "Page not found." };
        }
        const result = await savePageLocationAction({
          walkthroughId,
          floorId,
          pageIndex,
          ...values,
        });
        if (!result.ok) return result;
        remember({ floorId, pageIndex, ...result.location });
        // Nodes on the page now carry the new values; reload to show them.
        onSaved();
        return { ok: true };
      },
    };
  }, [onSaved, pageActions, pageLocations, remember, walkthroughId]);
}

export const WalkthroughViewer = memo(function WalkthroughViewer({
  initialData,
  isActive = true,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeToolbarVisibleCount = 8,
  mode: modeProp = "edit",
  shareCreatedAt = null,
  shareExpiresAt = null,
}: Props) {
  // A walk shared with a Viewer invite (#645) opens read-only.
  const viewOnlyInvite = initialData.viewerAccess === "view";
  const mode: ViewerMode = viewOnlyInvite ? "readonly" : modeProp;
  const editInvite = initialData.viewerAccess === "edit";
  const initialViewerSession = useInitialViewerSession(initialData.id);
  const name = initialData.name;
  // A PDF opened with no account: marks and pages work, nodes need an account.
  const deviceFile = isDeviceWalkthrough(initialData.id);
  // KAL-684: notes and titles typed offline are sent once it is back online.
  useResendDraftsWhenOnline(initialData.id, !deviceFile && mode !== "readonly");
  const { activeTool, setActiveTool } = useViewerToolState({
    initialTool:
      deviceFile && initialViewerSession?.activeTool === "place-node"
        ? "select"
        : (initialViewerSession?.activeTool ?? "select"),
    readonly: mode === "readonly",
    isActive,
    refuseTool: deviceFile ? refuseNodeTool : undefined,
  });
  const {
    selectedTemplateId,
    selectedNodeTypeId,
    setSelectedTemplateId,
    setSelectedNodeTypeId,
  } = useNodeDockSelection({
    walkthroughId: initialData.id,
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
    handleRestoreRecording,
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
  // Phone: the left rail's tool column, which the tool bar draws its tools
  // into (Survey's phone rail holds them; floor-rail.tsx, viewer-toolbar.tsx).
  const [phoneToolRail, setPhoneToolRail] = useState<HTMLDivElement | null>(null);

  // PinLayer owns its reducer; the shell keeps only the dispatch bridge used by toolbar chrome.
  const pinLayerDispatchRef = useRef<Dispatch<PinLayerAction> | null>(null);
  const { pageLocations, rememberPageLocation } = usePageLocations(initialData.pageLocations);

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
    liveScale,
  } = useViewerTransformSession({
    initialViewerSession,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });
  const canEditPages = mode === "edit" && isActive;
  const pageOrder = useViewerPageOrder({
    walkthroughId: initialData.id,
    initialOrder: initialData.pageOrder,
    initialRevision: initialData.pageOrderRevision,
    canEdit: canEditPages,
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
    handleGlideJump,
    handleJumpToSearchResult,
    handleJumpToPagePoint,
    handlePageNumberChange,
    stepPage,
    handlePagesLoaded,
    handleRendererReady,
  } = useViewerPageNavigation({
    isActive,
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

  usePageRasterBackfill({ enabled: canEditPages, walkthroughId: initialData.id, entries: sheetEntries });

  // A row in the Markups list: go to the mark and pick it.
  const walkthroughId = initialData.id;
  const handleOpenMarkup = useCallback(
    async (row: MarkupRow) => {
      if (!row.floorId) return;
      if (mode === "edit") setActiveTool("select");
      if (row.center) {
        await handleJumpToPagePoint(row.floorId, row.pageIndex, row.center);
      } else {
        await handleJump(row.floorId, row.pageIndex);
      }
      if (mode === "edit") {
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed", {
          walkthroughId,
          annotationIds: [row.id],
        });
      }
    },
    [handleJump, handleJumpToPagePoint, mode, setActiveTool, walkthroughId],
  );

  const handleOpenImportedComment = useCallback(async ({ floorId, pageIndex, importedMark }: ImportedCommentTarget) => {
    const pageKey = pageOrderKey({ floorId, pageIndex });
    const sheet = sheetEntries.find((entry) => entry.key === pageKey);
    if (!sheet) return;
    if (mode === "edit") setActiveTool("select");
    const jumped = await handleJump(floorId, pageIndex);
    if (jumped && mode === "edit" && sheet.assetId === importedMark.assetId) {
      replaceMarkSelection(walkthroughId, { importedIds: [importedMark.sourceId], pageKey, subtype: importedMark.subtype });
    }
  }, [sheetEntries, mode, setActiveTool, handleJump, walkthroughId]);

  const pageLayout = usePageOrderLayout(
    initialData.floors,
    pdfPageCounts,
    pageOrder.order,
  );

  useLiveThumbnailCapture({
    walkthroughId: initialData.id,
    floors: initialData.floors,
    enabled: mode === "edit" && isActive,
  });

  usePersistViewerSession({
    walkthroughId: initialData.id,
    activeTool,
    zoomMode,
    activePageKey,
    transform,
  });

  const [isFittingPdf, setIsFittingPdf] = useState(() => {
    for (const floor of initialData.floors) {
      const asset = resolveActiveFloorAsset(floor);
      if (asset?.signedUrl) return asset.format === "pdf";
    }
    return false;
  });

  useViewerInitialCentering({
    viewportRef,
    zoomLayerRef,
    userMovedRef,
    layerNaturalRef,
    viewportSizeRef,
    transformRef,
    setTransform,
    onFittingPdfChange: setIsFittingPdf,
  });

  // suite-match: page and fit live on the right rail, as in Survey, and on
  // a phone (where the rail is hidden) in the header, as Survey's phone
  // header has them; there is no bottom pill.
  const suiteMatch = useWebFeatureOn("suite-match");
  const {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  } = useViewerZoomControls({
    viewportRef,
    zoomLayerRef,
    activePageKey,
    transformRef,
    layerNaturalRef,
    zoomPerfRef,
    applyLiveTransform,
    setZoomMode,
    notifyViewerInteraction,
    debugLogs: ENABLE_VIEWER_DEBUG_LOGS,
  });

  // suite-match: Survey's ⌘/Ctrl+0, 1, 2 fit keys, for the viewer on screen.
  useFitShortcutKeys({
    enabled: suiteMatch && isActive,
    onFitPage,
    onFitWidth,
    onFitHeight,
  });

  // suite-match: Survey's Hide marks. While the marks are hidden the keys
  // that change them do nothing; leaving the viewer shows them again.
  useMarksHiddenGuard(suiteMatch && isActive);

  const pageSpread = usePageSpread();
  const pageScroll = usePageScroll();
  const gridCount = useGridColumnsSetting();
  const layoutKey = `${pageSpread}:${pageScroll}:${pageSpread === "grid" ? gridCount : ""}`;
  const fitKey = `${layoutKey}:${pageScroll === "paged" ? spreadIndex(pageSpread, (activeSheetEntry?.sheetNumber ?? 1) - 1) : ""}`;
  const previousFitKey = useRef(fitKey);
  useEffect(() => {
    if (!isActive || fitKey === previousFitKey.current) return;
    if (zoomMode === "custom") {
      previousFitKey.current = fitKey;
      return;
    }
    const fit = zoomMode === "fit-width" ? onFitWidth : zoomMode === "fit-height" ? onFitHeight : onFitPage;
    const frame = requestAnimationFrame(() => {
      previousFitKey.current = fitKey;
      fit();
    });
    return () => cancelAnimationFrame(frame);
  }, [fitKey, isActive, onFitHeight, onFitPage, onFitWidth, zoomMode]);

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
    stepPage: isActive ? stepPage : undefined,
  });

  useViewerTouchNavigation({
    viewportRef, transformRef, viewportSizeRef, layerNaturalRef,
    canPan: activeTool === "pan" || activeTool === "select", isActive,
    panTool: activeTool === "pan", zoomLayerRef,
    applyLiveTransform, notifyViewerInteraction, setZoomMode,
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

  const viewerMode = useMemo(
    () => ({
      mode,
      shareCreatedAt,
      shareExpiresAt,
      deviceFile,
      invite: viewOnlyInvite,
      editInvite,
    }),
    [deviceFile, editInvite, mode, shareCreatedAt, shareExpiresAt, viewOnlyInvite],
  );

  return (
    <ViewerActiveStateProvider
      value={{ walkthroughId: initialData.id, isActive }}
    >
      <ViewerHistoryProvider walkthroughId={initialData.id}>
      <PageOrderHistoryHandler
        walkthroughId={initialData.id}
        enabled={canEditPages}
        saveOrder={pageOrder.saveOrder}
      />
      <PageOrderDisplayProvider
        activePageKey={activePageKey}
        enabled={pageLayout.changed}
        visibleKeys={pageLayout.visibleKeys}
        hiddenKeys={pageLayout.hiddenKeys}
        order={pageOrder.order}
        rotations={pageLayout.rotations}
        addedPages={pageLayout.addedPages}
      >
      <ViewerModeProvider value={viewerMode}>
      <ViewerSaveBackProvider
        walkthroughId={initialData.id}
        title={name}
        floors={initialData.floors}
        activeFloorId={activeSheetEntry?.floorId ?? null}
      >
      <SelectionModeProvider activeTool={activeTool} isActive={isActive} onSelectTool={() => setActiveTool("select")}>
      <NodeSearchProvider>
      <NodeSelectionToolbarProvider visibleTileLimit={nodeToolbarVisibleCount}>
        <div
          data-testid="walkthrough-viewer"
          data-viewer-scope=""
          data-notes-rail={isEmpty ? undefined : ""}
          data-mode={mode}
          className="viewer-editorial viewer-surfaces flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
          style={viewerEditorialStyle}
        >
          <ViewerToolbar
            activeTool={activeTool}
            onToolChange={setActiveTool}
            actions={
              <>
              {/* suite-match: on a phone the header carries page and fit, as
                  Survey's phone header does (phone-header-pages.tsx). */}
              {suiteMatch && !isEmpty ? (
                <PhoneHeaderPages
                  activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                  pageCount={sheetEntries.length}
                  scale={transform.scale}
                  zoomMode={zoomMode}
                  onPageNumberChange={handlePageNumberChange}
                  onZoomIn={onZoomIn}
                  onZoomOut={onZoomOut}
                  onFitPage={onFitPage}
                  onFitWidth={onFitWidth}
                  onFitHeight={onFitHeight}
                />
              ) : null}
              <ViewerTopBar
                walkthroughId={initialData.id}
                title={name}
                floors={initialData.floors}
                activeFloorId={activeSheetEntry?.floorId ?? null}
                activeRecordingId={activeRecordingId}
                activeRecordingPausedAt={activeRecordingPausedAt}
                onActiveRecordingChange={setActiveRecordingId}
                onActiveRecordingPausedChange={
                  handleActiveRecordingPausedChange
                }
                onRecordingCompleted={handleRecordingCompleted}
              />
              </>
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
            phoneToolRail={phoneToolRail}
          />

          <div
            data-popup-portal
            // A phone's bottom dock takes the foot of the screen; the rails
            // and the plan stop at its top edge (phone-viewer-dock.css).
            data-phone-dock-room=""
            // clip, not hidden: a hidden box can still be scrolled, and the
            // browser scrolled it to show a focused field in a popup (phone
            // turned sideways), sliding the whole viewer up out of place.
            className="relative flex flex-1 min-h-0 overflow-clip"
          >
            <FloorRailWithPageActions
              pageActionsInput={{
                walkthroughId: initialData.id,
                layout: pageLayout,
                enabled: canEditPages,
                pending: pageOrder.pending,
                error: pageOrder.error,
                clearError: pageOrder.clearError,
                saveOrder: pageOrder.saveOrder,
              }}
              pageLocations={pageLocations}
              onPageLocationSaved={rememberPageLocation}
              pageOrder={pageOrder.order}
              walkthroughId={initialData.id}
              floors={initialData.floors}
              nodes={initialData.nodes}
              nodeTypes={initialData.nodeTypes}
              onJumpToNode={(node) => {
                void handleJumpToPagePoint(node.floor_id, node.pageIndex, node, "node");
              }}
              pdfPageCounts={pdfPageCounts}
              activePageKey={activePageKey}
              searchResults={searchResults}
              activeSearchResultId={activeSearchResultId}
              onSearchResultsChange={setSearchResults}
              onActiveSearchResultChange={setActiveSearchResultId}
              onJump={handleGlideJump}
              onJumpToSearchResult={handleJumpToSearchResult}
              onOpenMarkup={handleOpenMarkup}
              onOpenImportedComment={handleOpenImportedComment}
              footerAction={
                mode === "edit" ? (
                  <ViewerRailActions />
                ) : null
              }
              onPhoneToolRail={setPhoneToolRail}
              phoneFoot={
                mode !== "edit" ? undefined : <PhoneRailFoot
                  walkthroughId={initialData.id}
                  title={name}
                  floors={initialData.floors}
                  activeFloorId={activeSheetEntry?.floorId ?? null}
                  canShare={mode === "edit"}
                  canDraw={mode === "edit"}
                />
              }
            />

            {/* Outer wrapper positions chrome; inner viewport hosts the transform-only canvas. */}
            <div data-panel-glide-host className="relative flex min-w-0 min-h-0 flex-1 flex-col overflow-clip">
              <div
                ref={setSubRowPortalTarget}
                data-testid="viewer-tool-subrow-slot"
                // A panel opening takes the row's room at once; the row's
                // fill runs on past its right end (under the panels, so
                // never seen at rest) to fill the strip the sliding panel
                // has not yet covered.
                data-panel-glide="move"
                className="absolute top-0 left-0 z-[70] right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] empty:hidden after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-screen after:border-b after:border-[var(--border-1)] after:bg-[var(--bg-chrome)]"
              />

              {/* A tool's options row takes its own band above the plan
                  (use-tool-row-room.ts, #947): the plan sits below it. The
                  pinned bar at the foot takes its band from the viewport
                  (use-tool-dock-room.ts, #1098): the plan stops above it. */}
              <div
                data-document-pill-host
                className="relative min-h-0 flex-1 mt-[var(--tool-row-room,0px)]"
              >
                <div
                  ref={viewportRef}
                  data-testid="viewer-viewport"
                  data-active-page-key={activePageKey ?? undefined}
                  // The page area for the dismiss rules (lib/dismiss-rules.ts,
                  // R2, Survey's names): a bare press here while a menu is
                  // open only closes it; the Pan tool is exempt.
                  data-mobile-pdf-surface=""
                  data-interaction-mode={activeTool === "pan" ? "Pan" : activeTool}
                  // Clipped with clip-path, not overflow: when a panel takes
                  // its room, the drawing keeps showing in the strip until
                  // the panel slides over it (lib/panel-glide.ts). The left
                  // rail draws over it, so it never hides its left strip.
                  data-panel-glide="clip"
                  data-panel-glide-over="left"
                  style={{ touchAction: "none" }}
                  className={`absolute top-0 bottom-[var(--tool-dock-room,0px)] left-0 right-[calc(var(--notes-rail-width,0px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] [clip-path:inset(0)] ${
                    activeTool === "pan"
                      ? "cursor-grab active:cursor-grabbing"
                      : "cursor-default"
                  }`}
                >
                  {isActive && !deviceFile ? (
                    <MobileSheetHandoff walkthroughId={walkthroughId} entries={sheetEntries}
                      floors={initialData.floors} counts={pdfPageCounts} fitting={isFittingPdf} jump={handleJump} />
                  ) : null}
                  {!isEmpty && isFittingPdf ? (
                    <QuietLoading
                      testId="pdf-opening-progress"
                      className="z-10"
                      label={openingLabel(name)}
                    />
                  ) : null}
                  {isEmpty ? (
                    <WalkthroughViewerEmptyState
                      walkthroughId={initialData.id}
                    />
                  ) : (
                    <WalkthroughViewerCanvasLayer
                      initialData={initialData}
                      pageLocations={pageLocations}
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
                          liveScale={liveScale}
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
                          showPageControl={suiteMatch}
                          showFitControl={suiteMatch}
                        />
                      }
                      searchResultsByPage={searchResultsByPage}
                      activeSearchResultId={activeSearchResultId}
                      onPagesLoaded={handlePagesLoaded}
                      onRendererReady={handleRendererReady}
                      onDeleteRecording={handleDeleteRecording}
                      onRestoreRecording={handleRestoreRecording}
                    />
                  )}
                </div>

                {/* suite-match: no floating pill; Survey has none. The right
                    rail (640px up) and the phone header carry page and fit. */}
                {!isEmpty && !suiteMatch ? (
                  <DocumentViewPill
                    documentName={name}
                    sheetEntries={sheetEntries}
                    activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                    pageCount={sheetEntries.length}
                    zoomMode={zoomMode}
                    onPageNumberChange={handlePageNumberChange}
                    onFitPage={onFitPage}
                    onFitWidth={onFitWidth}
                    onFitHeight={onFitHeight}
                  />
                ) : null}

                {mode === "edit" && isActive ? (
                  <FavoriteToolsDock
                    activeTool={activeTool}
                    onToolChange={setActiveTool}
                    selectedNodeTypeId={selectedNodeTypeId}
                    onNodeTypeChange={setSelectedNodeTypeId}
                  />
                ) : null}
              </div>

              {/* On a phone the slot stays rail-wide and the open panel floats
                  left over the drawing, so the slot must not clip it there.
                  The slot takes its new width at once and its clip glides
                  its left edge on the panel time (lib/panel-glide.ts), with
                  the rail's own edge (use-rail-edge-glide.ts): closing, the
                  clip keeps painting the strip it gave up, so the closing
                  panel is never cut off at once. It clips with clip-path,
                  never overflow, so it can paint past its own edge. At rest
                  it clips only its right side (#970): a clip-path clips
                  fixed children too, and the View card and other popovers
                  open left of the rail, out of this slot. The rail's aside
                  clips its own left edge, so nothing else shows there. */}
              <div
                id={notesRailRootId}
                data-panel-glide="clip"
                className="pointer-events-none absolute inset-y-0 right-0 z-[90] w-[var(--notes-rail-width,0px)] bg-[var(--bg-canvas)] [clip-path:inset(-9999px_0px_-9999px_-9999px)] phone:[clip-path:none]"
              />
              {/* Portal target for the per-pin sidebar. It sits left of the
                  right rail: under the rail its close button could not be
                  reached (iPad, no Escape key). It takes its new place at
                  once when the rail opens or closes and slides over from the
                  old one on the panel time (lib/panel-glide.ts). */}
              <div
                id={pinSidebarRootId}
                data-panel-glide="move"
                className="pointer-events-none absolute inset-y-0 right-[var(--notes-rail-width,0px)] z-[80] phone:inset-x-0 phone:right-0"
              />
            </div>
          </div>
        </div>
        {/* Cached viewers stay mounted; only the one on screen owns "?". */}
        {isActive ? <KeyboardShortcutsSheet /> : null}
        {suiteMatch && isActive && !isEmpty ? <MarksHiddenChip /> : null}
      </NodeSelectionToolbarProvider>
      </NodeSearchProvider>
      </SelectionModeProvider>
      </ViewerSaveBackProvider>
      </ViewerModeProvider>
      </PageOrderDisplayProvider>
      </ViewerHistoryProvider>
    </ViewerActiveStateProvider>
  );
});

WalkthroughViewer.displayName = "WalkthroughViewer";

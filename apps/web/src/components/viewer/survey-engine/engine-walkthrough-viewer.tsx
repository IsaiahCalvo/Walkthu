"use client";

// The walkthrough viewer under Survey's page engine (KAL-953, Nightly flag
// "survey-page-engine"). The chrome, the rails, the tools, Nodes, marks,
// recording, media and templates are the viewer's own (walkthrough-viewer.tsx
// LegacyWalkthroughViewer has the same tree); the plan itself is Survey's
// PdfjsViewerContainer: pages, scroll, pan, pinch, zoom, flick, bounce and
// the sharp deep-zoom tile, with Survey's numbers. Loaded only when the flag
// is on, so the Stable bundle never carries the engine or its pdf.js.

import { useLeaveFieldForPlan } from "../leave-field-for-plan";
import { openingLabel, QuietLoading } from "@/components/skeleton/quiet-loading";
import "../viewer-room.css";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch } from "react";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { pdfjsAssetOptions, type SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { PinLayerAction } from "../pin-layer/pin-state";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { ViewerTopBar } from "../viewer-top-bar";
import { PhoneRailFoot } from "../phone-rail-foot";
import { ViewerSaveBackProvider } from "../viewer-save-back";
import { usePublishExportPages } from "../export-pages";
import { PageOrderDisplayProvider } from "../page-order-display";
import { PageOrderHistoryHandler } from "../page-order-history";
import { usePageRasterBackfill } from "../use-page-raster-backfill";
import { usePageOrderLayout } from "../use-sheet-page-actions";
import { useViewerPageOrder } from "../use-viewer-page-order";
import { ViewerHistoryProvider } from "../viewer-history";
import type { ImportedCommentTarget } from "@/lib/annotation-comments";
import { useGroundTapClears } from "../selection/use-ground-tap-clears";
import { usePickClearOfBars } from "../selection/use-pick-clear-of-bars";
import { replaceMarkSelection } from "../selection/replace-mark-selection";
import type { MarkupRow } from "../markups/markups-model";
import { NodeDock } from "../node-dock";
import { ViewerToolbar, type ToolId } from "../viewer-toolbar";
import { PagePins } from "../comments/page-pins";
import { putPageCommentDown } from "../comments/page-pins-store";
import { usePhoneWidth } from "../use-phone-width";
import { PinnedToolsDock } from "../pinned-tools-dock";
import { ViewerRailActions } from "../viewer-rail-actions";
import { DocumentViewPill } from "../document-view-pill";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { ZoomControls } from "../zoom-controls";
import { usePageLocations } from "../use-page-locations";
import { WalkthroughViewerEmptyState } from "../walkthrough-viewer-empty-state";
import { useNodeDockSelection } from "../use-node-dock-selection";
import { useViewerAudioSession } from "../use-viewer-audio-session";
import { MobileSheetHandoff } from "../mobile-sheet-handoff";
import { useLiveThumbnailCapture } from "../use-live-thumbnail-capture";
import { useStampPageTool } from "../stroke-layer/stamp-tool";
import { useViewerToolState } from "../use-viewer-tool-state";
import { PhoneHeaderPages } from "../phone-header-pages";
import { MarksHiddenChip } from "../marks-hidden-chip";
import { useMarksHiddenGuard } from "../marks-hidden";
import { useDocumentKeys } from "../document-keys";
import { useFitShortcutKeys } from "../fit-shortcut-keys";
import { NodeSearchProvider } from "../floor-rail-node-search";
import { SelectionModeProvider } from "../selection/selection-mode";
import { NodeSelectionToolbarProvider } from "../pin-layer/node-selection-toolbar-context";
import { ViewerModeProvider, type ViewerMode } from "../viewer-mode";
import { DocumentLockedNote } from "../document-locked-note";
import { useWalkthroughLock } from "@/lib/walkthrough-lock-changes";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { KeyboardShortcutsSheet } from "../keyboard-shortcuts-sheet";
import { PdfOpenFailure, type FailedPdf } from "../pdf-open-failure";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { useResendDraftsWhenOnline } from "../pin-layer/draft-resend";
import { useInitialViewerSession } from "../use-viewer-transform-session";
import { FloorRailWithPageActions } from "../floor-rail-with-page-actions";
import { refuseNodeTool } from "../viewer-interaction";
import { EngineCanvasLayer } from "./engine-canvas-layer";
import { useEngineNavigation } from "./use-engine-navigation";
import { useInitialEngineSession, usePersistEngineSession } from "./engine-session";
import { resolveActiveFloorAsset } from "../floor-rail-model";
import { registerOpenSheet } from "./open-sheets";
import { useSheetDocument, type SheetEngineModule } from "./use-sheet-document";
import { useEngineSettingsBridge } from "./engine-settings-bridge";
import type { SheetDocument } from "./sheet-document";
import { useViewerTopOverlayRef } from "@/vendor/survey-viewer/src/utils/viewerTopOverlay.js";
import { registerPlanSnap } from "@/lib/plan-snap";
import { sheetSnapLookup } from "./sheet-snap-index";

/** How large a line of History shows its marks (Survey's focusHistoryMark). */
const HISTORY_FOCUS = { fill: 0.4 };

type Props = {
  initialData: WalkthroughDetails;
  isActive?: boolean;
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  nodeToolbarVisibleCount?: number;
  mode?: ViewerMode;
  shareCreatedAt?: string | null;
  shareExpiresAt?: string | null;
};

const ENGINE_MODULE: SheetEngineModule = {
  pdfjs: pdfjsLib as unknown as SheetEngineModule["pdfjs"],
  assetOptions: (lib) => pdfjsAssetOptions(lib),
};

const viewerEditorialStyle = {
  color: "var(--text-primary)",
} satisfies CSSProperties;

export const EngineWalkthroughViewer = memo(function EngineWalkthroughViewer({
  initialData,
  isActive = true,
  accountPlan = "free",
  transcriptionMode = "auto",
  nodeToolbarVisibleCount = 8,
  mode: modeProp = "edit",
  shareCreatedAt = null,
  shareExpiresAt = null,
}: Props) {
  const viewOnlyInvite = initialData.viewerAccess === "view";
  const lock = useWalkthroughLock(initialData.id, initialData.lock);
  const mode: ViewerMode = viewOnlyInvite || lock ? "readonly" : modeProp;
  // Locked, not view only: it still shares and exports.
  const locked = lock !== null && !viewOnlyInvite && modeProp === "edit";
  const editInvite = initialData.viewerAccess === "edit";
  const initialViewerSession = useInitialViewerSession(initialData.id);
  const name = initialData.name;
  const deviceFile = isDeviceWalkthrough(initialData.id);
  useResendDraftsWhenOnline(initialData.id, !deviceFile && mode !== "readonly");
  const { activeTool: armedTool, setActiveTool: setTool, onSpaceTap } = useViewerToolState({
    // Every open starts on Pan, as in Survey.
    initialTool: "pan",
    readonly: mode === "readonly",
    isActive,
    refuseTool: deviceFile ? refuseNodeTool : undefined,
  });
  // Picking a tool, Pan too, puts the page comment down (comments/page-pins.tsx).
  const setActiveTool = useCallback((tool: ToolId) => {
    putPageCommentDown();
    setTool(tool);
  }, [setTool]);
  const armPageComment = useCallback(() => setTool("pan"), [setTool]);
  const activeTool = useStampPageTool(armedTool);
  const { selectedTemplateId, selectedNodeTypeId, setSelectedTemplateId, setSelectedNodeTypeId } =
    useNodeDockSelection({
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
  const [subRowPortalTarget, setSubRowPortalTarget] = useState<HTMLDivElement | null>(null);
  // The tool's options row lies over the top of the page and never moves it,
  // as in Survey (AppShell.jsx chrome-sub-toolbar-host, KAL-987): the engine
  // keeps a row's height of room above page 1 from the start, so the row
  // drops into bare ground and the page can be scrolled out from under it.
  const subRowOverlayRef = useViewerTopOverlayRef();
  const subRowReserveRef = useViewerTopOverlayRef();
  const subRowSlotRef = useCallback((node: HTMLDivElement | null) => {
    setSubRowPortalTarget(node);
    subRowOverlayRef(node);
  }, [subRowOverlayRef]);
  const [phoneToolRail, setPhoneToolRail] = useState<HTMLDivElement | null>(null);
  const isPhone = usePhoneWidth();
  const pinLayerDispatchRef = useRef<Dispatch<PinLayerAction> | null>(null);
  const { pageLocations, rememberPageLocation } = usePageLocations(initialData.pageLocations);
  const playbackSeekRef = useRef<((nodeId: string) => void) | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  useLeaveFieldForPlan(viewportRef);
  const engineRef = useRef<SurveyEngineHandle | null>(null);

  const canEditPages = mode === "edit" && isActive;
  const pageOrder = useViewerPageOrder({
    walkthroughId: initialData.id,
    initialOrder: initialData.pageOrder,
    initialRevision: initialData.pageOrderRevision,
    canEdit: canEditPages,
  });
  const floorCount = initialData.floors.length;
  const isEmpty = floorCount === 0;
  const savedEngine = useInitialEngineSession(initialData.id);

  // The sheet is built from the page layout, which needs the page counts the
  // navigation model keeps; the navigation model reads the sheet through a
  // ref when it is asked something.
  const sheetRef = useRef<SheetDocument | null>(null);
  const nav = useEngineNavigation({
    engineRef,
    sheetRef,
    floors: initialData.floors,
    nodes: initialData.nodes,
    pageOrder: pageOrder.order,
    initialActivePageKey: savedEngine?.activePageKey ?? initialViewerSession?.activePageKey ?? null,
    initialZoomMode: savedEngine?.zoomMode ?? "fit-page",
    initialZoomPct: savedEngine?.zoomPct ?? null,
    walkthroughId: initialData.id,
  });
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
    handleClearSearch,
    handleJumpToMark,
    handleJumpToNode,
    handlePageNumberChange,
    handlePagesLoaded,
    scale: engineScale,
    liveScale,
    zoomMode,
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
    onKeepZoom,
  } = nav;

  const pageLayout = usePageOrderLayout(initialData.floors, pdfPageCounts, pageOrder.order);
  // A PDF that did not open has no page count, so the page order above is never
  // ready and can't be saved over. The plan shows the pages that did open.
  const [failedFloorIds, setFailedFloorIds] = useState("");
  const openFloors = useMemo(() => {
    if (!failedFloorIds) return initialData.floors;
    const failed = new Set(failedFloorIds.split("\n"));
    return initialData.floors.filter((floor) => !failed.has(floor.id));
  }, [failedFloorIds, initialData.floors]);
  const shownLayout = usePageOrderLayout(openFloors, pdfPageCounts, pageOrder.order);
  const { document: sheet, states: floorStates, failures, retry: retryPdf } = useSheetDocument({
    floors: initialData.floors,
    engine: ENGINE_MODULE,
    layout: shownLayout,
    onPagesLoaded: handlePagesLoaded,
    // Nothing of a shared link stays on the visitor's device.
    keepPreviews: modeProp !== "readonly",
  });
  const failedKey = Object.keys(failures).join("\n");
  if (failedKey !== failedFloorIds) setFailedFloorIds(failedKey);
  const failedPdf = useMemo<FailedPdf | null>(() => {
    const floor = initialData.floors.find((candidate) => failures[candidate.id]);
    if (!floor) return null;
    const asset = resolveActiveFloorAsset(floor);
    // A walk of one file goes by the walk's name, with the file's ending.
    let fileName = initialData.floors.length > 1 ? asset?.original_filename || floor.name : name;
    if (fileName && asset?.format === "pdf" && !/\.pdf$/i.test(fileName)) fileName += ".pdf";
    return { floorId: floor.id, name: fileName || "this document", why: failures[floor.id]!, picture: Boolean(asset && asset.format !== "pdf") };
  }, [failures, initialData.floors, name]);
  const nothingOpened = failedPdf !== null && openFloors.length === 0;
  usePickClearOfBars(viewportRef);
  useEffect(() => (sheet ? registerOpenSheet(sheet) : undefined), [sheet]);
  const { keepView } = nav;
  useLayoutEffect(() => {
    if (sheetRef.current && sheetRef.current !== sheet) keepView();
    sheetRef.current = sheet;
  }, [keepView, sheet]);

  useEffect(() => (sheet ? registerPlanSnap(sheetSnapLookup(sheet)) : undefined), [sheet]);

  usePageRasterBackfill({ enabled: canEditPages, walkthroughId: initialData.id, entries: sheetEntries });
  usePublishExportPages(initialData.id, sheetEntries, activePageKey, pageLayout.ready);

  const walkthroughId = initialData.id;
  const handleOpenMarkup = useCallback(
    async (row: MarkupRow, pickedIds: string[]) => {
      if (!row.floorId) return;
      if (mode === "edit") setActiveTool("select");
      if (row.box) {
        await handleJumpToMark(row.floorId, row.pageIndex, row.box);
      } else {
        await handleJump(row.floorId, row.pageIndex);
      }
      if (mode === "edit") {
        // A pick of its own: Delete and the rest must act on these marks, not
        // on what was picked on the page before.
        replaceMarkSelection(walkthroughId, { nativeIds: pickedIds });
      }
    },
    [handleJump, handleJumpToMark, mode, setActiveTool, walkthroughId],
  );

  // Marks a line of History is about: all of them in view, at Survey's size for
  // it, with the tool in use and what is picked left alone.
  const handleShowMarks = useCallback(
    (rows: MarkupRow[]) => {
      const [first] = rows;
      if (!first?.floorId) return;
      const boxes = rows.flatMap((row) => row.box ?? []);
      if (boxes.length === 0) return void handleJump(first.floorId, first.pageIndex);
      const xPct = Math.min(...boxes.map((box) => box.xPct));
      const yPct = Math.min(...boxes.map((box) => box.yPct));
      void handleJumpToMark(first.floorId, first.pageIndex, {
        xPct,
        yPct,
        wPct: Math.max(...boxes.map((box) => box.xPct + box.wPct)) - xPct,
        hPct: Math.max(...boxes.map((box) => box.yPct + box.hPct)) - yPct,
      }, HISTORY_FOCUS);
    },
    [handleJump, handleJumpToMark],
  );

  const handleOpenImportedComment = useCallback(
    async ({ floorId, pageIndex, importedMark }: ImportedCommentTarget) => {
      const pageKey = `${floorId}:${pageIndex}`;
      const entry = sheetEntries.find((candidate) => candidate.key === pageKey);
      if (!entry) return;
      if (mode === "edit") setActiveTool("select");
      const jumped = await handleJump(floorId, pageIndex);
      if (jumped && mode === "edit" && entry.assetId === importedMark.assetId) {
        replaceMarkSelection(walkthroughId, { importedIds: [importedMark.sourceId], pageKey, subtype: importedMark.subtype });
      }
    },
    [sheetEntries, mode, setActiveTool, handleJump, walkthroughId],
  );

  // A tap on the ground round the pages drops the pick (Survey, Drawboard).
  useGroundTapClears({
    viewportRef,
    walkthroughId,
    enabled: isActive && mode === "edit" && (activeTool === "select" || activeTool === "pan"),
  });

  useLiveThumbnailCapture({
    walkthroughId: initialData.id,
    floors: initialData.floors,
    enabled: mode === "edit" && isActive,
  });

  usePersistEngineSession(initialData.id, {
    activeTool,
    zoomMode,
    activePageKey,
    // Two decimals: a zoom rounded to 1% puts a far spot on a big page many px off.
    zoomPct: Math.round(engineScale * 10_000) / 100,
  });
  useEngineSettingsBridge();

  const filesOpening = !isEmpty && !sheet && Object.values(floorStates).some((state) => state === "opening");
  // One caption with the walk's name from the first frame until the engine has
  // laid the pages out; its own nameless "Opening…" is hidden meanwhile.
  const [pagesLaidOut, setPagesLaidOut] = useState(false);
  const opening = !isEmpty && !nothingOpened && !pagesLaidOut;

  const suiteMatch = useWebFeatureOn("suite-match");
  useFitShortcutKeys({ enabled: suiteMatch && isActive, onFitPage, onFitWidth, onFitHeight, onZoomIn, onZoomOut });
  useDocumentKeys({ enabled: isActive, onKeepZoom });
  useMarksHiddenGuard(suiteMatch && isActive);

  const viewerMode = useMemo(
    () => ({ mode, shareCreatedAt, shareExpiresAt, deviceFile, invite: viewOnlyInvite, editInvite, locked, sharedLink: modeProp === "readonly" ? initialData : undefined }),
    [deviceFile, editInvite, initialData, locked, mode, modeProp, shareCreatedAt, shareExpiresAt, viewOnlyInvite],
  );
  // Survey's displayed zoom: 100% = 1 px per point. (Walkthru's old 100% was
  // 96/72 px per point, so the same view reads 4/3 higher here.)
  const shownScale = engineScale;

  return (
    <ViewerActiveStateProvider value={{ walkthroughId: initialData.id, isActive }}>
      <ViewerHistoryProvider walkthroughId={initialData.id}>
      <PageOrderHistoryHandler walkthroughId={initialData.id} enabled={canEditPages} saveOrder={pageOrder.saveOrder} />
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
      <SelectionModeProvider activeTool={activeTool} isActive={isActive} onSelectTool={(tool = "select") => setActiveTool(tool)}>
      <NodeSearchProvider>
      <NodeSelectionToolbarProvider visibleTileLimit={nodeToolbarVisibleCount}>
        <div
          data-testid="walkthrough-viewer"
          data-viewer-scope=""
          data-viewer-engine="survey"
          data-notes-rail={isEmpty ? undefined : ""}
          data-mode={mode}
          className="viewer-editorial viewer-surfaces flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
          style={viewerEditorialStyle}
        >
          <ViewerToolbar
            activeTool={armedTool}
            onToolChange={setActiveTool}
            actions={
              <>
                {suiteMatch && !isEmpty ? (
                  <PhoneHeaderPages
                    activePageNumber={activeSheetEntry?.sheetNumber ?? 1}
                    pageCount={sheetEntries.length}
                    scale={shownScale}
                    zoomMode={zoomMode}
                    onPageNumberChange={handlePageNumberChange}
                    onZoomIn={onZoomIn}
                    onZoomOut={onZoomOut}
                    onZoomPercentChange={onZoomPercentChange}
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
                  onActiveRecordingPausedChange={handleActiveRecordingPausedChange}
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

          <div data-popup-portal data-chrome-work-area={isActive ? "true" : undefined} data-phone-dock-room="" className="relative flex flex-1 min-h-0 overflow-clip">
            {/* Phone: the tool's strip spans the screen edge to edge over the
                top of the rail, as Survey's (mobilePdfViewer.css
                .mobile-pdf-properties, owner 2026-09-30); the rail keeps
                the strip's band free above its first tool (phone-rail.css). */}
            {isPhone ? (
              <div
                ref={subRowSlotRef}
                data-testid="viewer-tool-subrow-slot"
                data-phone-strip=""
                className="absolute inset-x-0 top-0 z-[70] empty:hidden"
              />
            ) : null}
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
              walkName={initialData.name}
              floors={initialData.floors}
              nodes={initialData.nodes}
              nodeTypes={initialData.nodeTypes}
              onJumpToNode={(node) => {
                void handleJumpToNode(node.floor_id, node.pageIndex, node);
              }}
              pdfPageCounts={pdfPageCounts}
              activePageKey={activePageKey}
              searchResults={searchResults}
              activeSearchResultId={activeSearchResultId}
              onSearchResultsChange={setSearchResults}
              onActiveSearchResultChange={setActiveSearchResultId}
              onJump={handleGlideJump}
              onJumpToSearchResult={handleJumpToSearchResult}
              onClearSearch={handleClearSearch}
              onOpenMarkup={handleOpenMarkup}
              onShowMarks={handleShowMarks}
              onOpenImportedComment={handleOpenImportedComment}
              footerAction={mode === "edit" ? <ViewerRailActions /> : null}
              onPhoneToolRail={setPhoneToolRail}
              phoneFoot={
                <PhoneRailFoot
                  walkthroughId={initialData.id}
                  title={name}
                  floors={initialData.floors}
                  activeFloorId={activeSheetEntry?.floorId ?? null}
                  canShare
                  canDraw={mode === "edit"}
                />
              }
            />

            {/* An open card of the right rail stands over the left panel (z-91), as Survey's. */}
            <div data-panel-glide-host className="relative flex min-w-0 min-h-0 flex-1 flex-col overflow-clip has-[[data-testid=fit-menu]]:z-[92] has-[[data-testid=fit-menu]]:overflow-x-visible">
              <DocumentLockedNote lock={lock} />
              <div
                ref={subRowReserveRef}
                aria-hidden="true"
                data-testid="viewer-tool-subrow-reserve"
                data-viewer-top-reserve="true"
                className="pointer-events-none invisible absolute inset-x-0 top-0 h-[calc(var(--chrome-bar-h)+1px)] phone:h-11"
              />
              {isPhone ? null : (
                <div
                  ref={subRowSlotRef}
                  data-testid="viewer-tool-subrow-slot"
                  data-chrome-tool-row={mode === "edit" ? "" : undefined}
                  id={isActive && mode === "edit" ? "chrome-sub-toolbar-host" : undefined}
                  data-panel-glide="move"
                  className="absolute top-0 left-0 z-[70] right-[calc(var(--notes-rail-width,48px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] empty:hidden after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-screen after:border-b after:border-[var(--border-1)] after:bg-[var(--bg-chrome)]"
                />
              )}
              <div data-document-pill-host className="relative min-h-0 flex-1">
                <div
                  ref={viewportRef}
                  data-testid="viewer-viewport"
                  data-engine-opening={pagesLaidOut ? undefined : ""}
                  // Lifted over the phone keyboard while a box low on the
                  // page is typed in and the page can't scroll (one page
                  // that fits), as the phone plan page's room (KAL-959).
                  data-keyboard-room=""
                  data-active-page-key={activePageKey ?? undefined}
                  data-mobile-pdf-surface=""
                  data-interaction-mode={activeTool === "pan" ? "Pan" : activeTool}
                  data-panel-glide="clip"
                  data-panel-glide-over="left right"
                  style={{ touchAction: "none" }}
                  className="absolute top-0 bottom-0 left-0 right-[calc(var(--notes-rail-width,0px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px))] [clip-path:inset(0)] cursor-default"
                >
                  {isActive && !deviceFile ? (
                    <MobileSheetHandoff
                      walkthroughId={walkthroughId}
                      entries={sheetEntries}
                      floors={initialData.floors}
                      counts={pdfPageCounts}
                      fitting={filesOpening}
                      jump={handleJump}
                    />
                  ) : null}
                  {failedPdf ? (
                    <PdfOpenFailure
                      key={failedPdf.floorId}
                      walkthroughId={walkthroughId}
                      failed={failedPdf}
                      corner={!nothingOpened}
                      busy={floorStates[failedPdf.floorId] === "opening"}
                      onRetry={retryPdf}
                    />
                  ) : null}
                  {opening ? (
                    <QuietLoading testId="pdf-opening-progress" className="z-10" label={openingLabel(name)} />
                  ) : null}
                  {isEmpty ? (
                    <WalkthroughViewerEmptyState walkthroughId={initialData.id} />
                  ) : (
                    <EngineCanvasLayer
                      initialData={initialData}
                      pageLocations={pageLocations}
                      isActive={isActive}
                      activeTool={activeTool}
                      onToolChange={setActiveTool}
                      onSpaceTap={onSpaceTap}
                      viewportRef={viewportRef}
                      engineRef={engineRef}
                      startPlace={nav.startPlace}
                      sheet={sheet}
                      pageLayout={shownLayout}
                      engineScale={engineScale}
                      nav={nav}
                      onFirstLayout={() => setPagesLaidOut(true)}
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
                      searchResultsByPage={searchResultsByPage}
                      activeSearchResultId={activeSearchResultId}
                      onDeleteRecording={handleDeleteRecording}
                      onRestoreRecording={handleRestoreRecording}
                      railControls={
                        <ZoomControls
                          scale={shownScale}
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
                    />
                  )}
                </div>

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
                  <PinnedToolsDock
                    walkthroughId={initialData.id}
                    templates={initialData.templates}
                    nodeTypes={initialData.nodeTypes}
                    activeTool={armedTool}
                    onToolChange={setActiveTool}
                    selectedNodeTypeId={selectedNodeTypeId}
                    onNodeTypeChange={setSelectedNodeTypeId}
                  />
                ) : null}
              </div>

              <div
                id={notesRailRootId}
                className="pointer-events-none absolute inset-y-0 right-0 z-[90] w-[var(--notes-rail-width,0px)] [background:linear-gradient(var(--bg-canvas),var(--bg-canvas))_right/48px_100%_no-repeat] [clip-path:inset(-9999px_0px_-9999px_-9999px)] phone:[clip-path:none]"
              />
              <div
                id={pinSidebarRootId}
                data-panel-glide="move"
                className="pointer-events-none absolute inset-y-0 right-[var(--notes-rail-width,0px)] z-[80] phone:inset-x-0 phone:right-0"
              />
            </div>
          </div>
        </div>
        {isActive ? <KeyboardShortcutsSheet /> : null}
        <PagePins
          walkthroughId={initialData.id}
          live={isActive && (mode === "edit" || locked || viewOnlyInvite) && !deviceFile && !isEmpty}
          canWrite={canEditPages}
          activeTool={activeTool}
          onArm={armPageComment}
        />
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

EngineWalkthroughViewer.displayName = "EngineWalkthroughViewer";

export default EngineWalkthroughViewer;

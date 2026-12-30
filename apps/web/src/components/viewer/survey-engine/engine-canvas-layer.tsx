"use client";

// The viewport's content under Survey's page engine (KAL-953): the engine's
// pages, with Walkthru's Node, mark and imported-annotation layers on them.
// The same layers as walkthrough-viewer-canvas-layer.tsx; only the pages and
// the zoom layer differ (the engine scrolls and scales its own pages, and
// each layer finds its page box by key).

import { useEffect, useMemo, type Dispatch, type MutableRefObject, type ReactElement, type RefObject } from "react";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { AudioRecordingRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { WALKTHROUGH_VIEWER_INTERACTION_EVENT, dispatchWalkthroughSignal } from "@/lib/walkthrough-events";
import { isAddedPageIndex } from "@/lib/page-order";
import { LIVE_ZOOM_EVENT, isLiveZoomEventForViewer, type SurveyEngineHandle } from "@/vendor/survey-viewer";
import { resolveActiveFloorAsset, type RailSearchResult } from "../floor-rail-model";
import type { AddedPage } from "../page-order-display";
import { PinLayer } from "../pin-layer";
import type { PinLayerAction } from "../pin-layer/pin-state";
import { ImportedPdfAnnotationEditProvider } from "../pdf-imported-annotation-overlay-edit-context";
import { useSelectionMode } from "../selection/selection-mode";
import { InsertTools } from "../insert-tools/insert-tools";
import { useFollowLinks } from "../insert-tools/use-follow-links";
import { getMarkupPageSize } from "../markups/markups-store";
import { StrokeLayer } from "../stroke-layer/stroke-layer";
import { FormFieldsProvider } from "../form-fields/form-fields-provider";
import { useIsReadonly } from "../viewer-mode";
import type { ToolId } from "../viewer-toolbar";
import { engineScaleToWalkthruScale } from "./coords";
import { EngineViewer, type EngineViewerProps, type SheetPageInfo } from "./engine-viewer";
import type { SheetDocument } from "./sheet-document";
import type { useEngineNavigation } from "./use-engine-navigation";

type Nav = ReturnType<typeof useEngineNavigation>;

const pageSizeOf = (pageKey: string) => getMarkupPageSize(pageKey) ?? null;

export function sheetPageInfos(
  sheet: SheetDocument | null,
  floors: WalkthroughDetails["floors"],
  addedPages: readonly AddedPage[],
): ReadonlyMap<string, SheetPageInfo> {
  const infos = new Map<string, SheetPageInfo>();
  if (!sheet) return infos;
  const assets = new Map<string, { id: string; pdf: boolean }>();
  for (const floor of floors) {
    const asset = resolveActiveFloorAsset(floor);
    if (asset) assets.set(floor.id, { id: asset.id, pdf: asset.format === "pdf" });
  }
  const added = new Map(addedPages.map((page) => [`${page.floorId}:${page.pageIndex}`, page]));
  for (const spec of sheet.specs) {
    const pageIndex = Number(spec.key.slice(spec.key.lastIndexOf(":") + 1));
    const extra = isAddedPageIndex(pageIndex) ? added.get(spec.key) : undefined;
    const asset = assets.get(spec.floorId);
    infos.set(spec.key, {
      spec,
      pageIndex,
      assetId: asset?.pdf ? asset.id : null,
      copyOf: extra && !extra.blank ? extra.sourcePageIndex : null,
      blank: spec.kind === "blank",
    });
  }
  return infos;
}

export function EngineCanvasLayer({
  initialData,
  pageLocations,
  isActive,
  activeTool,
  onToolChange,
  onSpaceTap,
  viewportRef,
  engineRef,
  startPlace,
  sheet,
  pageLayout,
  engineScale,
  nav,
  onFirstLayout,
  pdfPageCounts,
  selectedNodeTypeId,
  accountPlan,
  transcriptionMode,
  pinLayerDispatchRef,
  playbackSeekRef,
  activeRecordingForUi,
  hasActiveRecording,
  mergedAudioRecordings,
  latestCompletedRecording,
  notesRailRootId,
  pinSidebarRootId,
  railControls,
  searchResultsByPage,
  activeSearchResultId,
  onDeleteRecording,
  onRestoreRecording,
}: {
  initialData: WalkthroughDetails;
  pageLocations?: WalkthroughDetails["pageLocations"];
  isActive: boolean;
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  /** A quick tap of Space swaps to Pan and back (use-viewer-tool-state.ts). */
  onSpaceTap: () => void;
  viewportRef: RefObject<HTMLDivElement | null>;
  engineRef: MutableRefObject<SurveyEngineHandle | null>;
  startPlace: EngineViewerProps["startPlace"];
  sheet: SheetDocument | null;
  pageLayout: { addedPages: readonly AddedPage[] };
  engineScale: number;
  nav: Nav;
  /** The engine has the pages laid out (each time a sheet opens). */
  onFirstLayout?: () => void;
  pdfPageCounts: Record<string, number>;
  selectedNodeTypeId: string | null;
  accountPlan: AccountPlan;
  transcriptionMode: UserPreferences["transcriptionMode"];
  pinLayerDispatchRef: MutableRefObject<Dispatch<PinLayerAction> | null>;
  playbackSeekRef: MutableRefObject<((nodeId: string) => void) | null>;
  activeRecordingForUi: WalkthroughDetails["activeRecording"];
  hasActiveRecording: boolean;
  mergedAudioRecordings: WalkthroughDetails["audioRecordings"];
  latestCompletedRecording: WalkthroughDetails["latestCompletedRecording"];
  notesRailRootId: string;
  pinSidebarRootId: string;
  railControls: ReactElement<{ railOpen?: boolean }> | null;
  searchResultsByPage: Record<string, RailSearchResult[]>;
  activeSearchResultId: string | null;
  onDeleteRecording: (recordingId: string) => void;
  onRestoreRecording: (recordingId: string, recording?: AudioRecordingRecord | null) => void;
}) {
  const viewerId = `walkthru-engine-${initialData.id}`;
  const { textSelect, owner } = useSelectionMode();
  const pages = useMemo(
    () => sheetPageInfos(sheet, initialData.floors, pageLayout.addedPages),
    [initialData.floors, pageLayout.addedPages, sheet],
  );
  const { onEngineLiveZoom } = nav;
  const readonly = useIsReadonly();
  useFollowLinks(initialData.id, isActive, sheet, nav);

  // The zoom chip follows the engine's live zoom (a pinch, a wheel, a glide).
  useEffect(() => {
    const onLive = (event: Event) => {
      const detail = (event as CustomEvent<{ viewerId?: string; scale?: number }>).detail;
      if (!isLiveZoomEventForViewer(detail, viewerId)) return;
      if (Number.isFinite(detail.scale)) onEngineLiveZoom(Number(detail.scale));
    };
    window.addEventListener(LIVE_ZOOM_EVENT, onLive);
    return () => window.removeEventListener(LIVE_ZOOM_EVENT, onLive);
  }, [onEngineLiveZoom, viewerId]);

  // The engine zooms in CSS, which no resize observer sees. Say so once a zoom
  // lands: the marks layer keeps its handles, ticks and labels at one size.
  useEffect(() => {
    dispatchWalkthroughSignal(WALKTHROUGH_VIEWER_INTERACTION_EVENT);
  }, [engineScale]);

  return (
    <ImportedPdfAnnotationEditProvider
      walkthroughId={initialData.id}
      floors={initialData.floors}
      editsByAssetPage={initialData.importedPdfAnnotationEditsByAssetPage}
    >
      <FormFieldsProvider walkthroughId={initialData.id}>
        <EngineViewer
          viewerId={viewerId}
          document={sheet}
          pages={pages}
          tabActive={isActive}
          activeTool={activeTool}
          textSelect={textSelect}
          selectionOwner={owner}
          engineRef={engineRef}
          startPlace={startPlace}
          searchResultsByPage={searchResultsByPage}
          activeSearchResultId={activeSearchResultId}
          onDocumentLoaded={() => {
            onFirstLayout?.();
            nav.onEngineDocumentLoaded();
          }}
          onPageChanged={nav.onEnginePageChanged}
          onZoomChanged={nav.onEngineZoomChanged}
          onZoomPhase={nav.onEngineZoomPhase}
          onSpaceTap={onSpaceTap}
        />
      </FormFieldsProvider>
      <PinLayer
        walkthroughId={initialData.id}
        floors={initialData.floors}
        nodes={initialData.nodes}
        nodeTypes={initialData.nodeTypes}
        templates={initialData.templates}
        selectedNodeTypeId={selectedNodeTypeId}
        pageCount={pdfPageCounts}
        activeTool={activeTool}
        accountPlan={accountPlan}
        transcriptionMode={transcriptionMode}
        nodeMedia={initialData.nodeMedia}
        nodeAudio={initialData.nodeAudio}
        globalMedia={initialData.globalMedia}
        nodeNotes={initialData.nodeNotes}
        nodeContentAudit={initialData.detailLevel === "initial" ? initialData.nodeContentAudit : undefined}
        nodeContentAuditComplete={initialData.nodeContentAuditComplete}
        notesLoaded={initialData.detailLevel !== "initial"}
        walkthroughNotes={initialData.walkthroughNotes}
        pageLocations={pageLocations}
        dispatchRef={pinLayerDispatchRef}
        zoom={engineScaleToWalkthruScale(engineScale)}
        playbackSeekRef={playbackSeekRef}
        activeRecording={activeRecordingForUi}
        hasActiveRecording={hasActiveRecording}
        audioRecordings={mergedAudioRecordings}
        latestCompletedRecording={latestCompletedRecording}
        audioRanges={initialData.audioRanges}
        transcripts={initialData.transcripts}
        transcriptCues={initialData.transcriptCues}
        transcriptInsights={initialData.transcriptInsights}
        actionItems={initialData.actionItems}
        annotationsByPage={initialData.annotationsByPage}
        notesRailRootId={notesRailRootId}
        pinSidebarRootId={pinSidebarRootId}
        railControls={railControls}
        onDeleteRecording={onDeleteRecording}
        onRestoreRecording={onRestoreRecording}
      />
      <StrokeLayer
        viewportRef={viewportRef}
        walkthroughId={initialData.id}
        floors={initialData.floors}
        pageCount={pdfPageCounts}
        activeTool={activeTool}
        annotationsByPage={initialData.annotationsByPage}
      />
      {readonly ? null : (
        <InsertTools
          walkthroughId={initialData.id}
          title={initialData.name}
          floors={initialData.floors}
          isActive={isActive}
          activeTool={activeTool}
          onToolChange={onToolChange}
          sheet={sheet}
          pageSizeOf={pageSizeOf}
          viewportRef={viewportRef}
        />
      )}
    </ImportedPdfAnnotationEditProvider>
  );
}

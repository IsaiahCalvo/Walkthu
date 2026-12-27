"use client";

import {
  useLayoutEffect,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type ReactElement,
} from "react";
import type { AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type { AudioRecordingRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { AssetCanvas } from "./asset-canvas";
import { usePageOrderDisplay } from "./page-order-display";
import { gridColumnCount, pageLayoutClass, useGridColumnsSetting } from "./page-spread";
import {
  resolveActiveFloorAsset,
  type RailSearchResult,
} from "./floor-rail-model";
import { PinLayer } from "./pin-layer";
import type { PinLayerAction } from "./pin-layer/pin-state";
import type { PdfRendererRegistrationEvent } from "./pdf-renderer";
import { ImportedPdfAnnotationEditProvider } from "./pdf-imported-annotation-overlay-edit-context";
import { StrokeLayer } from "./stroke-layer/stroke-layer";
import type { ToolId } from "./viewer-toolbar";
import { PAGE_LAYOUT_SCALE, type ViewerTransform } from "./viewer-transform";

type WalkthroughViewerCanvasLayerProps = {
  initialData: WalkthroughDetails;
  /** The loaded page locations plus saves made since (KAL-587). */
  pageLocations?: WalkthroughDetails["pageLocations"];
  isActive: boolean;
  activeTool: ToolId;
  transform: ViewerTransform;
  zoomLayerRef: RefObject<HTMLDivElement | null>;
  viewportRef: RefObject<HTMLDivElement | null>;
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
  onPagesLoaded: (floorId: string, pageCount: number) => void;
  onRendererReady: (
    floorId: string,
    event: PdfRendererRegistrationEvent,
  ) => void;
  onDeleteRecording: (recordingId: string) => void;
  onRestoreRecording: (recordingId: string, recording?: AudioRecordingRecord | null) => void;
};

export function WalkthroughViewerCanvasLayer({
  initialData,
  pageLocations,
  isActive,
  activeTool,
  transform,
  zoomLayerRef,
  viewportRef,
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
  onPagesLoaded,
  onRendererReady,
  onDeleteRecording,
  onRestoreRecording,
}: WalkthroughViewerCanvasLayerProps) {
  const layerTransform = `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`;
  // A reload restores the saved view from sessionStorage, which the server
  // render cannot see. React keeps the server's style on hydration, so the
  // layer stayed at 100% while the zoom box read the saved zoom. Write it
  // once the value is known, and again whenever it changes.
  useLayoutEffect(() => {
    const layer = zoomLayerRef.current;
    if (layer && layer.style.transform !== layerTransform) {
      layer.style.transform = layerTransform;
    }
  }, [layerTransform, zoomLayerRef]);
  const pageOrder = usePageOrderDisplay();
  const gridColumnsSetting = useGridColumnsSetting();
  const gridColumns = gridColumnCount(
    gridColumnsSetting,
    pageOrder.positions?.size ?? 0,
  );
  return (
      <ImportedPdfAnnotationEditProvider
        walkthroughId={initialData.id}
        floors={initialData.floors}
        editsByAssetPage={initialData.importedPdfAnnotationEditsByAssetPage}
      >
        <div
          ref={zoomLayerRef}
          data-panel-glide-layer
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            transform: layerTransform,
            transformOrigin: "0 0",
          }}
        >
          <div
            data-page-spread={pageOrder.spread}
            data-page-scroll={pageOrder.scroll}
            className={pageLayoutClass(pageOrder.spread, pageOrder.scroll)}
            style={
              pageOrder.spread === "grid"
                ? pageOrder.scroll === "across"
                  ? { gridTemplateRows: `repeat(${gridColumns}, max-content)`, gridAutoFlow: "column" }
                  : { gridTemplateColumns: `repeat(${gridColumns}, max-content)` }
                : undefined
            }
          >
            {initialData.floors.map((floor) => {
              const activeAsset = resolveActiveFloorAsset(floor);
              if (!activeAsset) return null;
              return (
                <AssetCanvas
                  key={floor.id}
                  floorId={floor.id}
                  asset={activeAsset}
                  isActive={isActive}
                  scale={PAGE_LAYOUT_SCALE}
                  activeTool={activeTool}
                  onPagesLoaded={onPagesLoaded}
                  viewportRef={viewportRef}
                  onRendererReady={onRendererReady}
                  searchResultsByPage={searchResultsByPage}
                  activeSearchResultId={activeSearchResultId}
                />
              );
            })}
          </div>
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
            nodeContentAudit={
              initialData.detailLevel === "initial"
                ? initialData.nodeContentAudit
                : undefined
            }
            nodeContentAuditComplete={initialData.nodeContentAuditComplete}
            notesLoaded={initialData.detailLevel !== "initial"}
            walkthroughNotes={initialData.walkthroughNotes}
            pageLocations={pageLocations}
            dispatchRef={pinLayerDispatchRef}
            zoom={transform.scale}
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
        </div>
      </ImportedPdfAnnotationEditProvider>
  );
}

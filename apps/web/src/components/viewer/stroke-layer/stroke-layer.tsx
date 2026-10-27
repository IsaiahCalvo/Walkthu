"use client";
import {importedMarkupKind} from "../imported-text-markup";
import {wordMarkupTakesPointer} from "../text-markup/pdf-text-pointer";
import {PageMarkPortal} from "../selection/page-mark-compositor";
import {nativePaintRank,usePageMarkRecords} from "../selection/page-mark-stack";
import {recordNativeMarkRevision} from "../selection/native-mark-revisions";
import {createMarkEditEntry} from "../selection/mark-edit-entry";
import {PolySelectionControls} from "./poly-selection-controls";
import {LineSelectionControls} from "./line-selection-controls";
import {editableLine} from "./line-edit-model";
import {editablePoly,polyCloudFrame} from "./poly-edit-model";
import {useShapeDrafts} from "./use-shape-drafts";
import {ShapeStrokeView} from "./shape-render";
import {shapeStyleForKind} from "../shape-style-controls";
import {isMeasureTool} from "../measure-tool-dock";
import {validShapeStyle} from "@/lib/annotation-shape";
import {UniformTextMarkupHighlights} from "../text-markup/uniform-text-markup-highlights";
import {useTextMarkupCommands} from "../text-markup/use-text-markup-commands";

// StrokeLayer mounts portal-style into each [data-page-key] wrapper, mirroring
// the PinLayer pattern (apps/web/src/components/viewer/pin-layer/pin-layer.tsx
// `PortalToPageWrapper`). Each page gets its own SVG that fills 100% × 100%.
//
// Pointer-events:
//   - active tool === "pen" | "highlighter": SVG layer captures pointerdown /
//     pointermove / pointerup → builds a stroke and persists on pointerup.
//   - active tool === "eraser": partial drags preview cookie-cut geometry;
//     entire mode deletes the chosen saved stroke.
//   - select: SVG hit paths stay interactive; the SVG passes through.
//   - other tools: pointer-events:none so PinLayer / smart-delete still work.
//
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  memo,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import {useCanvasScaleSource} from "../survey/canvas-runtime";
import {onImportedHistory} from "../imported-annotation-history-bridge";
import {onPageHistory,usePageHistoryPending,registerPageAnnotationGate} from "../page-history-bridge";
import {usePageOrderForExport} from "../page-order-display";
import {materializePageReferences} from "@/lib/page-order";
import { useAnnotationEditingCommands } from "./use-annotation-editing-commands";
import { rankedAnnotations } from "./annotation-clipboard";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationMutationRow } from "@/lib/annotation-mutation";
import type {
  AnnotationRecord as ServerAnnotationRecord,
  FloorRecord,
} from "@/lib/walkthroughs";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { useIsReadonly } from "../viewer-mode";
import { useViewerActiveState } from "../viewer-active-state";
import type { ToolId } from "../viewer-toolbar";
import {
  annotationHistoryDirection,
  shouldIgnoreViewerHotkeyTarget,
} from "../viewer-hotkeys";
import {
  selectionBBox,
  transformStroke,
} from "../selection/stroke-selection-model";
import {strokeHitPaths} from "../selection/stroke-hit-paths";
import SVGSelectionOverlay from "../survey/components/SVGSelectionOverlay";
import {useSelectionPageFrame} from "../selection/use-selection-page-frame";
import {beginSelectedMarkTransform} from "../selection/selected-mark-transform";
import {runSelectedMarkCommand} from "../selection/selected-mark-commands";
import {selectedMarkHosts} from "../selection/selected-mark-host";
import {SelectionQuickBar} from "../selection/selection-quick-bar";
import {useSelectedMarkHost,useSelectedMarkHosts,selectionUnion,type SelectedMarkHost} from "../selection/selected-mark-host";
import {
  clientPointInSvg,
  screenToLocalScale,
  strokeHitRegions,
  transformForSession,
  type ResizeHandle,
  type TransformSession,
} from "../selection/stroke-transform-interaction";
import {
  canonicalGeometry,
  outlineGeometryToSvgPath,
} from "./geometry-eraser";
import {
  pointsToSvgPath,
  segmentsToSvgPath,
  type StrokePoint,
} from "./stroke-path";
import {
  HIGHLIGHTER_DEFAULT,
  PEN_DEFAULT,
  POINT_LOG_EVERY_N,
  annotationHydrationSummary,
  enumerateStrokeLayerPages,
  isDrawingTool,
  isStrokeLayerTool,
  type LiveStroke,
} from "./stroke-layer-model";
import { useLiveStrokeState } from "./use-live-stroke-state";
import { useAnnotationHistoryActions } from "./use-annotation-history-actions";
import {
  historyCommandForCreate,
  historyCommandForCopies,
  historyCommandForSavedMutation,
} from "./annotation-history-mutation";
import {
  onAnnotationHistoryRequest,
  publishAnnotationHistoryState,
} from "./undo-command-bus";
import { useUndoStack } from "./use-undo-stack";
import { useAnnotationMutationGate } from "./use-annotation-mutation-gate";
import {
  useStrokeAnnotationActions,
  type SavedStrokeMutation,
} from "./use-stroke-annotation-actions";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";
import { validTextFormat } from "@/lib/annotation-text";
import { TextAnnotationView } from "./text-annotation-view";
import { calloutLeader, calloutSegments, calloutBoxStroke, updateCalloutPart } from "./callout-geometry";
import {newTextGeometry} from "./new-text-geometry";
import {pageViewFromElement,type PageViewTransform} from "@/lib/page-view-transform";
import { CalloutHandles } from "./callout-handles";
import {refitTextStroke} from "./refit-text-stroke";
import { TextBoxEditor } from "./text-box-editor";
import { textBoxFromStroke, textBoxPoints, type TextBoxDraft } from "./text-box-geometry";
import { getStrokeStyleStore, useStrokeStyles } from "./stroke-style-store";
import {
  isShapeTool,
  shapeDraftStroke,
  shapeDragDistancePx,
} from "./shape-geometry";
import {
  advancePartialEraserDrag,
  beginPartialEraserDrag,
  type PartialEraserDrag,
} from "./use-eraser-drag";

import { registerPanAnnotationHits } from "./pan-annotation-hit";
import { annotationSnapTargets, isSnappableStroke, snapShapePoint } from "./annotation-snapping";
import {visibleSnapTargets} from "../selection/visible-snap-targets";
import {snappedSelectionMove} from "../selection/selection-move-snapping";
import {otherPageSnapTargets,usePageSnapTargets} from "../selection/page-snap-targets";
import {useBrushAdjust} from "./use-brush-adjust";
import SnapGuidesLayer from "../survey/view-options/components/SnapGuidesLayer";
import { buildSnapGuides, snapFeatures, sameSnapGuides, isAnnotationSnapFree, snapMoveBox, snapThreshold, type SnapGuides } from "../survey/view-options/utils/snapGuides";

import { eraserCursor } from "../eraser-cursor";
import { useEraserCursor } from "../use-eraser-cursor";
import { createErasePreview } from "./erase-preview";
import { nodesTouchedByEraser } from "./eraser-hit";
import { planErase, type ErasePlan, type ErasePlanInput } from "./erase-plan";

// Re-export the server-side row shape so consumers don't have to know two types.
export type AnnotationRecord = ServerAnnotationRecord;

type CalloutPartDrag = { pointerId: number; annotationId: string; initialStroke: AnnotationStroke; part: "tip" | "knee" | "box"; start: StrokePoint; offset: StrokePoint };

export type StrokeLayerProps = {
  walkthroughId: string;
  floors: FloorRecord[];
  pageCount: Record<string, number>;
  activeTool: ToolId;
  /** Server-rendered annotations grouped by `${floorId}:${pageIndex}`. */
  annotationsByPage: Record<string, AnnotationRecord[]>;
};

function strokePointsDataAttribute(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
) {
  return points
    .filter(
      (point) => Number.isFinite(point.xPct) && Number.isFinite(point.yPct),
    )
    .map((point) => `${point.xPct},${point.yPct}`)
    .join(" ");
}
const skipPageAnnotationLoad=()=>undefined;

export const StrokeLayer = memo(function StrokeLayer({
  walkthroughId,
  floors,
  pageCount,
  activeTool,
  annotationsByPage,
}: StrokeLayerProps) {
  const isReadonly = useIsReadonly();
  const activeViewer = useViewerActiveState();
  const ownsActiveViewer =
    !isReadonly &&
    activeViewer.isActive &&
    activeViewer.walkthroughId === walkthroughId;
  const strokeStyles = useStrokeStyles();
  const {order:pageLayout}=usePageOrderForExport();
  const pageHistoryPending = usePageHistoryPending(walkthroughId);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [stylePreview,setStylePreview] = useState<{annotationId:string;stroke:AnnotationStroke}|null>(null);

  // [draw:canvas:hydrate] — log once on first render with the total stroke
  // count so the Ctrl+Shift+L dump shows what came from the server.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const summary = annotationHydrationSummary(annotationsByPage);
    console.log("[draw:canvas:hydrate]", {
      walkthroughId,
      totalStrokes: summary.totalStrokes,
      pages: summary.pages,
    });
  }, [annotationsByPage, walkthroughId]);

  // [draw:canvas:tool-active] — fires only when the user switches INTO a
  // drawing tool (pen / highlighter / eraser).
  useEffect(() => {
    if (isStrokeLayerTool(activeTool)) {
      console.log("[draw:canvas:tool-active]", { tool: activeTool });
    }
  }, [activeTool]);

  const {
    effectiveByPage,
    selectedAnnotationIds,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    selectAnnotation,
    clearSelection,
    loadPageAnnotations,
  } = useStrokeAnnotationState(annotationsByPage, {
    walkthroughId,
    lazyLoad: !isReadonly,
  });

  const displayedByPage = useMemo(()=>{
    if(!stylePreview || !selectedAnnotationIds.has(stylePreview.annotationId))return effectiveByPage;
    const page = Object.keys(effectiveByPage).find(key=>effectiveByPage[key]?.some(a=>a.id===stylePreview.annotationId));
    if(!page)return effectiveByPage;
    return {...effectiveByPage,[page]:effectiveByPage[page]!.map(annotation=>annotation.id===stylePreview.annotationId?{...annotation,stroke:stylePreview.stroke}:annotation)};
  },[effectiveByPage,stylePreview,selectedAnnotationIds]);

  const mutationGate = useAnnotationMutationGate();
  useEffect(()=>ownsActiveViewer ? registerPageAnnotationGate(walkthroughId,mutationGate) : undefined,[ownsActiveViewer,walkthroughId,mutationGate]);
  const discardMutationRetryRef = useRef<() => void>(() => {});
  const discardMutationRetryBeforeReplay = useCallback(
    () => discardMutationRetryRef.current(),
    [],
  );
  const [historyError, setHistoryError] = useState<{
    message: string;
    retryable: boolean;
  } | null>(null);
  const reportHistoryFailure = useCallback((reason: string) => {
    const stale = /changed|refresh/i.test(reason);
    setHistoryError({
      message: stale
        ? "That annotation changed elsewhere. Reload before retrying undo or redo."
        : "Couldn’t apply undo or redo. The confirmed state was restored; try again.",
      retryable: false,
    });
  }, []);
  const clearHistoryError = useCallback(() => setHistoryError(null), []);
  const applyHistory = useAnnotationHistoryActions({
    walkthroughId,
    setAnnotationPatch,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    onFailure: reportHistoryFailure,
    onSuccess: clearHistoryError,
  });
  const history = useUndoStack({
    walkthroughId,
    ownsActiveViewer,
    apply: applyHistory,
    mutationGate,
    beforeReplay: discardMutationRetryBeforeReplay,
  });
  const {
    commit: commitHistory,
    undo: undoHistory,
    redo: redoHistory,
    canUndo,
    canRedo,
    busy: historyBusy,
  } = history;
  useEffect(()=>onImportedHistory(command=>{if(ownsActiveViewer&&command.walkthroughId===walkthroughId)commitHistory(command);}),[ownsActiveViewer,walkthroughId,commitHistory]);
  useEffect(()=>onPageHistory(change=>{
    if(!ownsActiveViewer || change.walkthroughId!==walkthroughId)return;
    commitHistory({walkthroughId,undo:{mutationId:crypto.randomUUID(),changes:[],pageOrder:change.before,pageView:change.beforeView},redo:{mutationId:crypto.randomUUID(),changes:[],pageOrder:change.after,pageView:change.afterView}});
  }),[ownsActiveViewer,walkthroughId,commitHistory]);

  const recordCreateHistory = useCallback(
    (annotation: AnnotationRecord) => {
      const command = historyCommandForCreate(annotation);
      if (command) commitHistory(command);
      if (annotation.stroke.shape) selectAnnotation(annotation.id);
    },
    [commitHistory, selectAnnotation],
  );
  const recordSavedMutationHistory = useCallback(
    (changes: SavedStrokeMutation[], rows: AnnotationMutationRow[]) => {
      changes.forEach(change=>{const row=rows.find(row=>row.id===change.annotation.id);if(row&&change.annotation.revision)recordNativeMarkRevision(walkthroughId,row.id,change.annotation.revision,row.revision);});
      const command = historyCommandForSavedMutation({
        walkthroughId,
        changes,
        rows,
      });
      if (command) commitHistory(command);
    },
    [commitHistory, walkthroughId],
  );

  const recordCopiesHistory = useCallback((annotations: AnnotationRecord[]) => {
    const command = historyCommandForCopies(annotations);
    if (command) commitHistory(command);
  }, [commitHistory]);
  const getNextOrder = useCallback((pageKey: string) => (rankedAnnotations(effectiveByPage[pageKey] ?? []).at(-1)?.rank ?? 0) + 1024, [effectiveByPage]);

  const {
    handleStrokeFinalized,
    createCopies,
    commitSavedStrokeMutation,
    handleStrokeUpdated,
    handlePartialErase,
    mutationError,
    retryMutation,
    reportPartialEraseRejected,
    dismissMutationError,
    discardMutationRetry,
    mutationBusy,
  } = useStrokeAnnotationActions({
    walkthroughId,
    addOptimisticAnnotation,
    replaceOptimisticAnnotation,
    removeOptimisticAnnotation,
    markAnnotationDeleted,
    restoreAnnotationDeleted,
    setAnnotationPatch,
    strokeStyles,
    mutationGate,
    onCreateConfirmed: recordCreateHistory,
    onCopiesConfirmed: recordCopiesHistory,
    getNextOrder,
    onSavedMutationConfirmed: recordSavedMutationHistory,
  });

  useTextMarkupCommands({walkthroughId, activeTool, canMutate: ownsActiveViewer && !mutationBusy && !historyBusy && !pageHistoryPending, annotationsByPage: effectiveByPage, createCopies, mutate: commitSavedStrokeMutation});

  const annotationMenu = useAnnotationEditingCommands({walkthroughId, enabled: ownsActiveViewer, busy: mutationBusy || historyBusy || pageHistoryPending,
    activeTool, annotationsByPage: Object.fromEntries(Object.entries(effectiveByPage).map(([key,rows])=>[key,rows.filter(row=>!row.stroke.pageScale)])), selectedIds: selectedAnnotationIds, mutate: commitSavedStrokeMutation, createCopies});

  useEffect(() => {
    discardMutationRetryRef.current = discardMutationRetry;
    return () => {
      discardMutationRetryRef.current = () => {};
    };
  }, [discardMutationRetry]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    publishAnnotationHistoryState(walkthroughId, {
      canUndo,
      canRedo,
      busy: historyBusy || mutationBusy || pageHistoryPending,
    });
    const removeRequest = onAnnotationHistoryRequest(
      walkthroughId,
      (direction) => {
        if (pageHistoryPending) return;
        if (direction === "undo") void undoHistory();
        else void redoHistory();
      },
    );
    const handleKeyDown = (event: KeyboardEvent) => {
      if (pageHistoryPending || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      const direction = annotationHistoryDirection(event);
      if (!direction) return;
      event.preventDefault();
      if (direction === "undo") void undoHistory();
      else void redoHistory();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      removeRequest();
      window.removeEventListener("keydown", handleKeyDown);
      publishAnnotationHistoryState(walkthroughId, {
        canUndo: false,
        canRedo: false,
        busy: false,
      });
    };
  }, [
    canRedo,
    canUndo,
    historyBusy,
    mutationBusy,
    pageHistoryPending,
    ownsActiveViewer,
    redoHistory,
    undoHistory,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    return addWalkthroughEventListener(
      "walkthrough.stroke.style.requested",
      ({ detail }) => {
        const { walkthroughId: eventWalkthroughId, patch } = detail;
        if (
          eventWalkthroughId !== walkthroughId ||
          selectedAnnotationIds.size === 0 || mutationBusy || historyBusy || pageHistoryPending
        )
          return;
        const hosts=selectedMarkHosts(walkthroughId);
        if(hosts.some(host=>host.kind==="imported")){if(!detail.preview)void runSelectedMarkCommand(hosts,{type:"paint",patch:{color:patch.color,widthPx:patch.widthPx,opacity:patch.opacity,lineStyle:patch.lineStyle}});return;}
        const selected=Object.values(effectiveByPage).flat().filter(candidate=>selectedAnnotationIds.has(candidate.id));
        if(!selected.length || selected.some(annotation=>annotation.stroke.locked||annotation.id.startsWith("optimistic-")))return;
        const changes:SavedStrokeMutation[]=[];
        for(const annotation of selected){
        const annotationId=annotation.id;
        const color =
          typeof patch.color === "string" &&
          /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(
            patch.color,
          )
            ? patch.color
            : annotation.stroke.color;
        const widthPx =
          Number.isFinite(patch.widthPx) &&
          Number(patch.widthPx) > 0 &&
          Number(patch.widthPx) <= 200
            ? Number(patch.widthPx)
            : (annotation.stroke.text?.fontSizePx ?? annotation.stroke.widthPx);
        const opacity = Number.isFinite(patch.opacity) && Number(patch.opacity) >= 0 && Number(patch.opacity) <= 1 ? Number(patch.opacity) : annotation.stroke.opacity;
        const lineStyle = patch.lineStyle === "solid" || patch.lineStyle === "dashed" || patch.lineStyle === "dotted" || patch.lineStyle === "cloud" ? patch.lineStyle : annotation.stroke.lineStyle;
        const textFormat = validTextFormat(patch.textFormat) ? patch.textFormat : annotation.stroke.text?.format;
        if (annotation.stroke.text) (annotation.stroke.text.kind === "callout" ? getStrokeStyleStore().setCalloutStyle : getStrokeStyleStore().setTextStyle)({ color, opacity, widthPx: patch.widthPx === undefined ? annotation.stroke.text.fontSizePx : Math.max(6, widthPx), textFormat: textFormat ?? {}, lineStyle });
        if (editingAnnotationId === annotationId) return;
        const nextStroke:AnnotationStroke = {
          ...annotation.stroke, color, opacity, lineStyle,
          ...(annotation.stroke.shape&&validShapeStyle(patch.shapeStyle)?{shape:{...annotation.stroke.shape,...shapeStyleForKind(annotation.stroke.shape.kind,patch.shapeStyle)}}:{}),
          widthPx: annotation.stroke.text ? annotation.stroke.widthPx : widthPx,
          ...(annotation.stroke.text ? { text: { ...annotation.stroke.text, fontSizePx: patch.widthPx === undefined ? annotation.stroke.text.fontSizePx : Math.max(6, widthPx), format: textFormat } } : {}),
        };
        if(detail.preview){setStylePreview({annotationId,stroke:nextStroke});return;}
        setStylePreview(null);
        const svg = document.querySelector<SVGSVGElement>(`[data-stroke-layer-page="${CSS.escape(`${annotation.floor_id}:${annotation.pageIndex}`)}"]`);
        const fitted = svg ? refitTextStroke(nextStroke,annotation.stroke,svg.clientWidth,svg.clientHeight) : nextStroke;
        changes.push({annotation,stroke:fitted});
        }
        if(changes.length)void commitSavedStrokeMutation(changes,crypto.randomUUID());
      },
    );
  }, [
    effectiveByPage,
    editingAnnotationId,
    handleStrokeUpdated,
    commitSavedStrokeMutation,mutationBusy,historyBusy,pageHistoryPending,
    ownsActiveViewer,
    selectedAnnotationIds,
    walkthroughId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer) return;
    const annotationId =
      selectedAnnotationIds.size === 1
        ? (selectedAnnotationIds.values().next().value as string | undefined)
        : undefined;
    const annotation = annotationId
      ? Object.values(displayedByPage)
          .flat()
          .find((candidate) => candidate.id === annotationId)
      : undefined;
    dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
      walkthroughId,
      selection:
        annotation &&
        (annotation.kind === "pen" || annotation.kind === "highlighter")
          ? {
              kind: annotation.kind,
              color: editingAnnotationId === annotation.id ? strokeStyles[annotation.stroke.text?.kind === "callout" ? "callout" : "text"].color : annotation.stroke.color,
              widthPx: editingAnnotationId === annotation.id ? strokeStyles[annotation.stroke.text?.kind === "callout" ? "callout" : "text"].widthPx : annotation.stroke.text?.fontSizePx ?? annotation.stroke.widthPx,
              tool: annotation.stroke.measure?(annotation.stroke.measure.kind==="area"?"measure-area":"measure-length"):annotation.stroke.text?.kind ?? (annotation.stroke.shape ? `shape-${annotation.stroke.shape.kind}` as const : annotation.kind),
              opacity: editingAnnotationId === annotation.id ? strokeStyles[annotation.stroke.text?.kind === "callout" ? "callout" : "text"].opacity : annotation.stroke.opacity,
              lineStyle: annotation.stroke.lineStyle,
              shapeStyle:annotation.stroke.shape,
              textFormat: editingAnnotationId === annotation.id ? strokeStyles[annotation.stroke.text?.kind === "callout" ? "callout" : "text"].textFormat : annotation.stroke.text?.format,
            }
          : null,
    });
  }, [displayedByPage, editingAnnotationId, strokeStyles, ownsActiveViewer, selectedAnnotationIds, walkthroughId]);

  const {
    liveStroke,
    handleStrokeStart,
    handleStrokePoint,
    handleStrokeEnd,
    handleStrokeCancel,
  } = useLiveStrokeState(handleStrokeFinalized);

  const pages = useMemo(
    () => materializePageReferences(enumerateStrokeLayerPages(floors, pageCount),pageLayout.filter(page=>floors.some(floor=>floor.id===page.floorId&&floor.active_asset_id===page.assetId))),
    [floors, pageCount,pageLayout],
  );

  const visibleMutationError = mutationError ?? historyError;

  return (
    <>
      {annotationMenu}
      {visibleMutationError ? (
        <div
          role="status"
          className="fixed left-1/2 top-4 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] px-3 py-2 text-xs text-[var(--text-secondary)] shadow-lg"
        >
          <span>{visibleMutationError.message}</span>
          {visibleMutationError.retryable ? (
            <button
              type="button"
              onClick={() => void retryMutation()}
              className="text-[var(--accent)]"
            >
              Retry
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss stroke message"
            onClick={() => {
              dismissMutationError();
              setHistoryError(null);
            }}
          >
            ×
          </button>
        </div>
      ) : null}
      {pages.map(({ floorId, pageIndex, pageKey }) => (
        <PortalToPageWrapper
          key={pageKey}
          floorId={floorId}
          pageIndex={pageIndex}
        >
          <PageStrokeOverlay
            walkthroughId={walkthroughId}
            floorId={floorId}
            pageIndex={pageIndex}
            pageKey={pageKey}
            activeTool={activeTool}
            canMutate={ownsActiveViewer && !pageHistoryPending && ((!historyBusy && !mutationBusy) || isDrawingTool(activeTool) || isShapeTool(activeTool) || isMeasureTool(activeTool) || activeTool === "text" || activeTool === "callout")}
            canEditVertices={ownsActiveViewer && !historyBusy && !pageHistoryPending}
            eraserMode={strokeStyles.eraser.mode}
            eraserRadiusPx={strokeStyles.eraser.radiusPx}
            penStyle={strokeStyles.pen}
            highlighterStyle={strokeStyles.highlighter}
            textStyle={strokeStyles.text}
            calloutStyle={strokeStyles.callout}
            annotations={displayedByPage[pageKey] ?? []}
            selectedAnnotationIds={selectedAnnotationIds}
            liveStroke={
              liveStroke && liveStroke.pageKey === pageKey ? liveStroke : null
            }
            onStrokeStart={handleStrokeStart}
            onStrokePoint={handleStrokePoint}
            onStrokeEnd={handleStrokeEnd}
            onStrokeCancel={handleStrokeCancel}
            onTextCreate={(stroke) => void handleStrokeFinalized(stroke)}
            onEditingAnnotationChange={setEditingAnnotationId}
            onEraseNodes={nodeIds => dispatchWalkthroughEvent("walkthrough.nodes.erase.requested", { walkthroughId, nodeIds })}
            onUpdateAnnotation={handleStrokeUpdated}
            onPartialErase={handlePartialErase}
            onPartialEraseRejected={reportPartialEraseRejected}
            onSelectAnnotation={selectAnnotation}
            onClearSelection={clearSelection}
            onPageRendered={pageHistoryPending?skipPageAnnotationLoad:loadPageAnnotations}
          />
        </PortalToPageWrapper>
      ))}
    </>
  );
});

type PageStrokeOverlayProps = {
  walkthroughId?:string;
  floorId: string;
  pageIndex: number;
  pageKey: string;
  activeTool: ToolId;
  canMutate: boolean;
  canEditVertices?: boolean;
  eraserMode: "partial" | "entire";
  eraserRadiusPx: number;
  penStyle: {
    color: string;
    widthPx: number;
    lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
    opacity?: number;
    shapeStyle?: import("@/lib/annotation-shape").ShapeStyle;
  };
  highlighterStyle: { color: string; widthPx: number };
  textStyle: { color: string; widthPx: number; opacity: number; textFormat?: import("@/lib/annotation-text").AnnotationTextFormat; lineStyle?: "solid" | "dashed" | "dotted" | "cloud" };
  calloutStyle?: import("./stroke-style-store").StrokeToolStyle;
  onEditingAnnotationChange?: (id: string | null) => void;
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  liveStroke: LiveStroke | null;
  onStrokeStart: (stroke: LiveStroke) => void;
  onStrokePoint: (point: StrokePoint, pointerId: number) => void;
  onStrokeEnd: (
    pointerId: number,
    finalize?: (stroke: LiveStroke) => LiveStroke | null,
  ) => void;
  onStrokeCancel: (pointerId: number) => void;
  onTextCreate: (stroke: LiveStroke) => void;
  onEraseNodes?: (nodeIds: string[]) => void;
  onUpdateAnnotation: (
    annotation: ServerAnnotationRecord,
    stroke: AnnotationStroke,
  ) => void;
  onPartialErase: (changes: SavedStrokeMutation[]) => void | Promise<void>;
  onPartialEraseRejected: () => void;
  onSelectAnnotation: (annotationId: string) => void;
  onClearSelection: () => void;
  onPageRendered: (page: {
    floorId: string;
    pageIndex: number;
    pageKey: string;
  }) => void;
};

export function PageStrokeOverlay({
  walkthroughId,
  floorId,
  pageIndex,
  pageKey,
  activeTool,
  canMutate,
  canEditVertices = canMutate,
  eraserMode,
  eraserRadiusPx,
  penStyle,
  highlighterStyle,
  textStyle: plainTextStyle,
  calloutStyle = plainTextStyle,
  annotations: unsortedAnnotations,
  selectedAnnotationIds,
  liveStroke,
  onStrokeStart,
  onStrokePoint,
  onStrokeEnd,
  onStrokeCancel,
  onTextCreate,
  onEditingAnnotationChange,
  onEraseNodes,
  onUpdateAnnotation,
  onPartialErase,
  onPartialEraseRejected,
  onSelectAnnotation: selectAnnotationProp,
  onClearSelection: clearSelectionProp,
  onPageRendered,
}: PageStrokeOverlayProps) {
  const [bboxModeId,setBboxModeId]=useState<string|null>(null);
  const [editEntry]=useState(createMarkEditEntry);
  const onSelectAnnotation=useCallback((id:string)=>{editEntry.pick(id,selectedAnnotationIds.has(id));if(!selectedAnnotationIds.has(id))setBboxModeId(null);selectAnnotationProp(id);},[selectedAnnotationIds,selectAnnotationProp,editEntry]);
  const onClearSelection=useCallback(()=>{setBboxModeId(null);clearSelectionProp();},[clearSelectionProp]);
  const scaleSource=useCanvasScaleSource();
  const annotations = useMemo(() => rankedAnnotations(unsortedAnnotations).map(row => row.annotation), [unsortedAnnotations]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Counter for rate-limited [draw:canvas:stroke-point] logging.
  const pointCounterRef = useRef(0);
  // Cached page-rect dimensions for the live-stroke path render. We measure
  // on pointerdown and reuse during the move stream so we don't trigger a
  // layout per move event.
  const [pageRect, setPageRect] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  useBrushAdjust({containerRef:svgRef,activeTool,enabled:canMutate && selectedAnnotationIds.size === 0});
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [visualScreenToLocalScale, setVisualScreenToLocalScale] = useState(1);
  const maskId = useId().replace(/:/g, "");
  const maskRef = useRef<SVGGElement | null>(null);
  const previewRef = useRef<ReturnType<typeof createErasePreview> | null>(null);
  const eraseDragRef = useRef<(PartialEraserDrag & { pointerId: number }) | null>(null);
  const eraseJobRef = useRef<Worker | null>(null);
  const eraseGenerationRef = useRef(0);
  const [erasePlanning, setErasePlanning] = useState(false);
  const [transformSession, setTransformSession] =
    useState<TransformSession | null>(null);
  const [transformPreview, setTransformPreview] = useState<{
    annotationId: string;
    stroke: AnnotationStroke;
  } | null>(null);
  const groupDragRef = useRef<{pointerId:number;start:StrokePoint;annotations:AnnotationRecord[];boxes:import("../survey/view-options/utils/snapGuides").SnapBox[];targets:import("../survey/view-options/utils/snapGuides").SnapBox[]}|null>(null);
  const [groupPreview,setGroupPreview]=useState<Map<string,AnnotationStroke>|null>(null);
  const groupPreviewRef=useRef<Map<string,AnnotationStroke>|null>(null);
  const snapPage=`${walkthroughId}:${pageKey}`;
  const nativeSnapTargets=useMemo(()=>annotations.flatMap(mark=>{
    const box=isSnappableStroke(mark.stroke)?selectionBBox(calloutBoxStroke(mark.stroke),pageRect.w,pageRect.h):null;
    return box?[{id:mark.id,box}]:[];
  }),[annotations,pageRect.w,pageRect.h]);
  usePageSnapTargets(snapPage,"native",nativeSnapTargets);
  const [shapeConstrain, setShapeConstrain] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuides | null>(null);
  const showSnapGuides = useCallback((next: SnapGuides | null) => {
    setSnapGuides(previous => sameSnapGuides(previous, next) ? previous : next);
  }, []);
  const resolveShapeSnap = useCallback((anchor: StrokePoint | null, point: StrokePoint, event: { altKey?: boolean; shiftKey?: boolean; pointerType?: string }) => {
    const result = snapShapePoint(anchor, point, annotations, pageRect.w, pageRect.h, visualScreenToLocalScale, event);
    showSnapGuides(result.endpoint ? { lines: [], points: [], endpoint: result.endpoint } : null);
    return result;
  }, [annotations, pageRect.w, pageRect.h, visualScreenToLocalScale, showSnapGuides]);
  const resolveCalloutPoint = useCallback((drag: CalloutPartDrag, point: StrokePoint, event: { altKey?: boolean }) => {
    const raw = { xPct: point.xPct - drag.offset.xPct, yPct: point.yPct - drag.offset.yPct };
    if (drag.part !== "box") return resolveShapeSnap(null, raw, event).point;
    if (isAnnotationSnapFree(event)) { showSnapGuides(null); return raw; }
    const box = textBoxFromStroke(drag.initialStroke, pageRect.w, pageRect.h);
    if (!box) return raw;
    const moving = { left: raw.xPct * pageRect.w, top: raw.yPct * pageRect.h, width: box.width, height: box.height };
    const targets = annotationSnapTargets(annotations, drag.annotationId, pageRect.w, pageRect.h);
    const offset = snapMoveBox(moving, targets, snapThreshold(visualScreenToLocalScale));
    const shown = { ...moving, left: moving.left + offset.dx, top: moving.top + offset.dy };
    showSnapGuides(buildSnapGuides(shown, snapFeatures(shown), targets));
    return { xPct: shown.left / pageRect.w, yPct: shown.top / pageRect.h };
  }, [annotations, pageRect.w, pageRect.h, visualScreenToLocalScale, showSnapGuides, resolveShapeSnap]);
  const [textDraft, setTextDraft] = useState<TextBoxDraft | null>(null);
  const textStyle = (textDraft?.kind ?? activeTool) === "callout" ? calloutStyle : plainTextStyle;
  const textCommitRef = useRef<TextBoxDraft | null>(null);
  const calloutDragRef = useRef<CalloutPartDrag | null>(null);
  const textDragRef = useRef<{ pointerId: number; start: StrokePoint;rotation?:PageViewTransform["rotation"] } | null>(null);
  useEffect(() => {
    if (!textDraft?.annotationId) return;
    onEditingAnnotationChange?.(textDraft.annotationId);
    return () => onEditingAnnotationChange?.(null);
  }, [textDraft?.annotationId, onEditingAnnotationChange]);

  const isDrawingToolActive = isDrawingTool(activeTool);
  const isShapeToolActive = isShapeTool(activeTool);
  const isMeasureToolActive=isMeasureTool(activeTool);
  const isTextToolActive = activeTool === "text" || activeTool === "callout";
  const isEraserTool = activeTool === "eraser";
  useEraserCursor(svgRef, isEraserTool, eraserRadiusPx);
  const isSelectTool = activeTool === "select" || activeTool === "pan" || activeTool === "text-select" || ((isShapeToolActive || isMeasureToolActive) && annotations.some(a=>selectedAnnotationIds.has(a.id)));
  const interactive =
    canMutate &&
    (isDrawingToolActive || isShapeToolActive || isMeasureToolActive || isTextToolActive || isEraserTool);
  const rootPointerEvents =
    canMutate && !erasePlanning && isNearViewport && interactive ? "auto" : "none";
  const shouldPaintAnnotations = isNearViewport || liveStroke !== null;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !shouldPaintAnnotations || pageRect.w <= 0 || pageRect.h <= 0) return;
    return registerPanAnnotationHits(svg, {
      width: pageRect.w,
      height: pageRect.h,
      strokes: annotations.filter(annotation => !annotation.stroke.pageScale&&annotation.id !== textDraft?.annotationId).map(annotation => transformPreview?.annotationId === annotation.id ? transformPreview.stroke : annotation.stroke),
    });
  }, [annotations, pageRect.w, pageRect.h, shouldPaintAnnotations, textDraft?.annotationId, transformPreview]);


  useEffect(() => {
    if (!isNearViewport) return;
    onPageRendered({ floorId, pageIndex, pageKey });
  }, [floorId, isNearViewport, onPageRendered, pageIndex, pageKey]);

  // Re-measure when the wrapper's bbox changes — picks up zoom-driven
  // re-layouts. ResizeObserver follows the SVG's parent (the data-page-key
  // wrapper) so we don't measure ourselves and infinite-loop.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const parent = svg.parentElement;
    if (!parent) return;
    const measure = () => {
      const rect = parent.getBoundingClientRect();
      const width = svg.clientWidth || parent.clientWidth || rect.width;
      const height = svg.clientHeight || parent.clientHeight || rect.height;
      setPageRect((prev) =>
        prev.w === width && prev.h === height ? prev : { w: width, h: height },
      );
      const nextScale = screenToLocalScale(svg);
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const tracksScreenScale = isShapeToolActive || Boolean(textDraft) || (isSelectTool && annotations.some(annotation=>selectedAnnotationIds.has(annotation.id)));
  useEffect(() => {
    if (!tracksScreenScale) return;
    if(scaleSource){
      const sync=()=>setVisualScreenToLocalScale(1/scaleSource.getScale());
      sync();return scaleSource.subscribe(sync);
    }
    if (typeof requestAnimationFrame !== "function") return;
    let frame = 0;
    const sample = () => {
      const nextScale = screenToLocalScale(svgRef.current);
      setVisualScreenToLocalScale((previous) =>
        Math.abs(previous - nextScale) > 0.001 ? nextScale : previous,
      );
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [tracksScreenScale,scaleSource]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const page = svg.parentElement;
    if (!page) return;
    if (typeof IntersectionObserver === "undefined") {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setIsNearViewport(true);
      });
      return () => {
        cancelled = true;
      };
    }
    const root = page.closest(
      '[data-testid="viewer-viewport"]',
    ) as HTMLElement | null;
    const observer = new IntersectionObserver(
      ([entry]) => setIsNearViewport(Boolean(entry?.isIntersecting)),
      { root, rootMargin: "900px 0px", threshold: 0 },
    );
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  const eventToPercent = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>): StrokePoint | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const local = clientPointInSvg(svg, e.clientX, e.clientY);
      const width = svg.clientWidth || pageRect.w;
      const height = svg.clientHeight || pageRect.h;
      if (!local || width <= 0 || height <= 0) return null;
      const xPct = local.x / width;
      const yPct = local.y / height;
      return {
        xPct: Math.max(0, Math.min(1, xPct)),
        yPct: Math.max(0, Math.min(1, yPct)),
      };
    },
    [pageRect.h, pageRect.w],
  );

  const shapeDrafts=useShapeDrafts({walkthroughId,floorId,pageIndex,pageKey,activeTool,canMutate,width:pageRect.w,height:pageRect.h,inverseScale:visualScreenToLocalScale,style:{...penStyle,opacity:penStyle.opacity??1},annotations,snap:(anchor,point,event)=>resolveShapeSnap(anchor,point,event).point,point:eventToPercent,create:onTextCreate,mutate:onPartialErase});

  const clearErasePreview = useCallback(() => {
    previewRef.current?.clear();
    previewRef.current = null;
  }, []);

  useEffect(() => () => {
    eraseGenerationRef.current++;
    eraseJobRef.current?.terminate();
    clearErasePreview();
  }, [clearErasePreview]);
  useEffect(() => {
    if (canMutate) return;
    eraseGenerationRef.current++;
    eraseJobRef.current?.terminate();
    eraseJobRef.current = null;
    eraseDragRef.current = null;
    clearErasePreview();
    // A terminated worker cannot send its completion callback.
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) setErasePlanning(false); });
    return () => { cancelled = true; };
  }, [canMutate, clearErasePreview]);

  const finishErase = useCallback(async (drag: PartialEraserDrag) => {
    if (drag.rejected) {
      clearErasePreview();
      onPartialEraseRejected();
      return;
    }
    const generation = ++eraseGenerationRef.current;
    const nodeIds = onEraseNodes && svgRef.current ? nodesTouchedByEraser(svgRef.current, drag.points, eraserRadiusPx) : [];
    setErasePlanning(true);
    const input: ErasePlanInput = {
      annotations: annotations.filter(a => !a.stroke.locked), points: drag.points, pageWidth: pageRect.w, pageHeight: pageRect.h,
      radius: eraserRadiusPx, screenToPageScale: 1, mode: eraserMode,
    };
    let result: ErasePlan;
    if (typeof Worker === "undefined") {
      // Test/older-browser fallback still computes only after release.
      await new Promise(resolve => setTimeout(resolve, 0));
      result = planErase(input);
    } else {
      result = await new Promise<ErasePlan>(resolve => {
        const worker = new Worker(new URL("./eraser-worker.ts", import.meta.url), { type: "module" });
        eraseJobRef.current = worker;
        const finish = (plan: ErasePlan) => {
          clearTimeout(timeout);
          worker.terminate();
          eraseJobRef.current = null;
          resolve(plan);
        };
        const timeout = setTimeout(() => finish({ ok: false }), 15000);
        worker.onmessage = (event: MessageEvent<ErasePlan>) => finish(event.data);
        worker.onerror = () => finish({ ok: false });
        worker.postMessage(input);
      }).catch(() => ({ ok: false } as const));
    }
    if (generation !== eraseGenerationRef.current) return;
    if (!result.ok) onPartialEraseRejected();
    else {
      // Optimistic geometry takes ownership in the same React paint that
      // removes the temporary mask; no original-ink flash on release.
      if (result.changes.length) void onPartialErase(result.changes);
      if (nodeIds.length) onEraseNodes?.(nodeIds);
    }
    clearErasePreview();
    setErasePlanning(false);
  }, [annotations, pageRect, eraserRadiusPx, eraserMode, clearErasePreview, onPartialErase, onPartialEraseRejected, onEraseNodes]);

  const commitTextDraft = useCallback(() => {
    if (!textDraft || textCommitRef.current === textDraft) return;
    textCommitRef.current = textDraft;
    const value = textDraft.value;
    if (!value.trim() || pageRect.w <= 0 || pageRect.h <= 0) {
      const existing = textDraft.annotationId && annotations.find(annotation => annotation.id === textDraft.annotationId);
      if (!value.trim() && existing) void onPartialErase([{ annotation: existing, stroke: null }]);
      setTextDraft(null);
      return;
    }
    const segments = calloutSegments(textDraft.box, textDraft.leader, pageRect.w, pageRect.h);
    const points = segments[0]!;
    if (textDraft.annotationId) {
      const annotation = annotations.find(candidate => candidate.id === textDraft.annotationId);
      if (annotation?.stroke.text) {
        const next = { ...annotation.stroke, points, geometry: { type: "centerline" as const, segments },
          color: textStyle.color, opacity: textStyle.opacity, lineStyle: textStyle.lineStyle,
          text: { ...annotation.stroke.text, value, fontSizePx: textStyle.widthPx, format: textStyle.textFormat } };
        if (JSON.stringify(next) !== JSON.stringify(annotation.stroke)) onUpdateAnnotation(annotation, next);
      }
      setTextDraft(null);
      return;
    }
    onTextCreate({
      pageKey,
      floorId,
      pageIndex,
      kind: "pen",
      points,
      pointerId: -1,
      shapeStroke: {
        points,
        geometry: { type: "centerline", segments },
        color: textStyle.color,
        opacity: textStyle.opacity,
        widthPx: 2,
        lineStyle: textStyle.lineStyle,
        text: {
          kind: textDraft.kind,
          value,
          fontSizePx: textStyle.widthPx,
          format: textStyle.textFormat,
        },
      },
    });
    setTextDraft(null);
  }, [floorId, onTextCreate, onUpdateAnnotation, onPartialErase, annotations, pageIndex, pageKey, pageRect.h, pageRect.w, textDraft, textStyle]);
  const editText = useCallback((annotation: AnnotationRecord,caretPoint?:StrokePoint) => {
    const box = textBoxFromStroke(annotation.stroke, pageRect.w, pageRect.h);
    if (!box || !annotation.stroke.text || annotation.stroke.locked) return;
    setTransformSession(null);
    setTransformPreview(null);
    (annotation.stroke.text.kind === "callout" ? getStrokeStyleStore().setCalloutStyle : getStrokeStyleStore().setTextStyle)({ color: annotation.stroke.color, opacity: annotation.stroke.opacity, widthPx: annotation.stroke.text.fontSizePx, textFormat: annotation.stroke.text.format ?? {}, lineStyle: annotation.stroke.lineStyle ?? "solid" });
    setTextDraft({ annotationId: annotation.id, kind: annotation.stroke.text.kind, value: annotation.stroke.text.value, box, leader: calloutLeader(annotation.stroke),caretPoint });
  }, [pageRect.w, pageRect.h]);

  useEffect(()=>{
    if(!canMutate)return;
    return addWalkthroughEventListener("walkthrough.text.edit.requested",({detail})=>{
      if(detail.walkthroughId!==walkthroughId)return;
      if(textDraft){
        svgRef.current?.parentElement?.querySelector<HTMLTextAreaElement>("[data-annotation-editor]")?.focus({preventScroll:true});
        return;
      }
      if(!detail.show||selectedAnnotationIds.size!==1)return;
      const selected=annotations.find(mark=>selectedAnnotationIds.has(mark.id));
      if(selected?.stroke.text)editText(selected);
    });
  },[canMutate,walkthroughId,textDraft,selectedAnnotationIds,annotations,editText]);

  const pickAfterPan=useEffectEvent((annotationId:string)=>onSelectAnnotation(annotationId));
  useEffect(()=>{
    if(activeTool!=="pan"||!canMutate)return;
    let press:{id:string;pointerId:number;x:number;y:number}|null=null;
    const down=(event:PointerEvent)=>{
      if(event.button!==0)return;
      const hit=event.target instanceof Element?event.target.closest<SVGElement>("[data-stroke-hit-segment]"):null;
      if(hit?.closest("[data-page-key]")?.getAttribute("data-page-key")!==pageKey)return;
      const segment=hit.dataset.strokeHitSegment;
      if(segment)press={id:segment.slice(0,segment.lastIndexOf(":")),pointerId:event.pointerId,x:event.clientX,y:event.clientY};
    };
    const up=(event:PointerEvent)=>{
      if(!press||event.pointerId!==press.pointerId)return;
      const start=press;press=null;
      if(event.type==="pointerup"&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)pickAfterPan(start.id);
    };
    window.addEventListener("pointerdown",down,true);window.addEventListener("pointerup",up,true);window.addEventListener("pointercancel",up,true);
    return()=>{window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",up,true);window.removeEventListener("pointercancel",up,true);};
  },[activeTool,canMutate,pageKey]);

  const beginAnnotationArea = (event: ReactPointerEvent<HTMLElement | SVGElement>,annotation: AnnotationRecord) => {
    if(event.button!==0 || selectedAnnotationIds.has(annotation.id))return false;
    // Pan keeps ownership of an unselected mark drag; its quick release picks the mark.
    if(activeTool === "pan")return true;
    const wrapper=event.currentTarget.closest("[data-page-key]");
    if(!wrapper)return false;
    event.preventDefault();event.stopPropagation();
    onSelectAnnotation(annotation.id);
    wrapper.dispatchEvent(new CustomEvent("walkthrough:selection-area-start",{detail:{clientX:event.clientX,clientY:event.clientY,pointerId:event.pointerId,pointerType:event.pointerType,shiftKey:event.shiftKey,altKey:event.altKey}}));
    return true;
  };

  const beginTransform = useCallback(
    (
      event: ReactPointerEvent<HTMLElement | SVGElement>,
      annotation: AnnotationRecord,
      mode: TransformSession["mode"],
      handle?: ResizeHandle,
    ) => {
      if (event.button !== 0 || !canMutate || annotation.id.startsWith("optimistic-")) return;
      const hosts=selectedMarkHosts(walkthroughId??"",pageKey);
      if(hosts.reduce((sum,host)=>sum+host.boxes.length,0)>1&&selectedAnnotationIds.has(annotation.id)){
        beginSelectedMarkTransform(hosts,event,mode,handle);return;
      }
      if (annotation.stroke.locked || annotation.stroke.textMarkup) {
        event.preventDefault(); event.stopPropagation();
        // Keep a fixed-mark drag owned by its hit target through pointerup.
        // Otherwise its trailing click reaches the page and clears the pick.
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
        onSelectAnnotation(annotation.id); return;
      }
      const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
      const bbox = selectionBBox(
        calloutBoxStroke(annotation.stroke),
        pageRect.w,
        pageRect.h,
        1,
      );
      if (!point || !bbox) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail when browser dispatch already ended.
      }
      if(mode === "move" && selectedAnnotationIds.has(annotation.id)) {
        const selected=annotations.filter(mark=>selectedAnnotationIds.has(mark.id)&&!mark.stroke.locked&&!mark.stroke.textMarkup&&!mark.stroke.pageScale&&!mark.id.startsWith("optimistic-"));
        if(selected.length>1){
          const boxes=selected.map(mark=>selectionBBox(calloutBoxStroke(mark.stroke),pageRect.w,pageRect.h)).filter((box):box is NonNullable<typeof box>=>Boolean(box));
          groupDragRef.current={pointerId:event.pointerId,start:point,annotations:selected,boxes,
            targets:visibleSnapTargets(svgRef.current,[...nativeSnapTargets.filter(target=>!selectedAnnotationIds.has(target.id)).map(target=>target.box),...otherPageSnapTargets(snapPage,"native")])};
          groupPreviewRef.current=null;setGroupPreview(null);return;
        }
      }
      onSelectAnnotation(annotation.id);
      setTransformSession({
        annotationId: annotation.id,
        initialStroke: annotation.stroke,
        pageWidth: pageRect.w,
        pageHeight: pageRect.h,
        start: { x: point.xPct * pageRect.w, y: point.yPct * pageRect.h },
        bbox,
        mode,
        handle,
        pointerId: event.pointerId,
      });
      setTransformPreview(null);
    },
    [
      canMutate,
      eventToPercent,
      onSelectAnnotation,
      pageRect.h,
      pageRect.w,
      annotations,selectedAnnotationIds,nativeSnapTargets,snapPage,walkthroughId,pageKey,
    ],
  );

  const beginCalloutPart = useCallback((event: ReactPointerEvent<HTMLElement | SVGElement>, annotation: AnnotationRecord, part: "tip" | "knee" | "box") => {
    if (!canMutate || annotation.id.startsWith("optimistic-")) return;
    const point = eventToPercent(event as ReactPointerEvent<SVGSVGElement>);
    const box = textBoxFromStroke(annotation.stroke, pageRect.w, pageRect.h);
    if (!point || !box || annotation.stroke.locked || !calloutLeader(annotation.stroke)) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    onSelectAnnotation(annotation.id);
    calloutDragRef.current = { pointerId: event.pointerId, annotationId: annotation.id, initialStroke: annotation.stroke, part, start: point,
      offset: part === "box" ? { xPct: point.xPct - box.x / pageRect.w, yPct: point.yPct - box.y / pageRect.h } : { xPct: 0, yPct: 0 } };
    setTransformSession(null); setTransformPreview(null);
  }, [canMutate, eventToPercent, pageRect.w, pageRect.h, onSelectAnnotation]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!canMutate || erasePlanning || e.button !== 0 || eraseDragRef.current) return;
      if(shapeDrafts.down(e)){onClearSelection();return;}
      if (isEraserTool) {
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Capture can fail in synthetic environments.
        }
        const drag = { ...beginPartialEraserDrag(point), pointerId: e.pointerId };
        eraseDragRef.current = drag;
        if (svgRef.current && maskRef.current) {
          previewRef.current = createErasePreview(svgRef.current, maskRef.current, maskId, annotations.filter(a => !a.stroke.locked), pageRect.w, pageRect.h, eraserRadiusPx, eraserMode);
          previewRef.current.append(point);
        }
        return;
      }
      if (isTextToolActive) {
        const point = eventToPercent(e);
        if (!point) return;
        e.preventDefault();
        commitTextDraft();
        const existing = [...annotations].reverse().find(annotation => annotation.stroke.text && strokeHitRegions(annotation.stroke, pageRect.w, pageRect.h, 1).some(region => {
          const rad = -region.angleDeg * Math.PI / 180;
          const dx = point.xPct * pageRect.w - region.left, dy = point.yPct * pageRect.h - region.top;
          const x = dx * Math.cos(rad) - dy * Math.sin(rad), y = dx * Math.sin(rad) + dy * Math.cos(rad);
          return x >= 0 && y >= 0 && x <= region.width && y <= region.height;
        }));
        if (existing) { editText(existing,point); return; }
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* Pointer may have ended. */ }
        const wrapper=svgRef.current?.closest<HTMLElement>("[data-page-key]"),rotation=wrapper?pageViewFromElement(wrapper).rotation:undefined;
        textDragRef.current = { pointerId: e.pointerId, start: point,rotation };
        setTextDraft({ kind: activeTool === "callout" ? "callout" : "text", value: "", placing: true,
          ...newTextGeometry(activeTool === "callout" ? "callout":"text",point,point,pageRect.w,pageRect.h,textStyle.widthPx,rotation) });
        return;
      }
      if (!isDrawingToolActive && !isShapeToolActive) return;
      // Drawing tools always start fresh ink; saved-stroke hit targets only
      // mount for select and whole-erase modes.
      let point = eventToPercent(e);
      if (!point) return;
      if (activeTool === "shape-line" || activeTool === "shape-arrow") point = resolveShapeSnap(null, point, e).point;
      e.preventDefault();
      // Capture the pointer so move/up keep firing even if the cursor leaves
      // the SVG bounds mid-stroke.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* setPointerCapture can throw on some browsers; ignore. */
      }
      pointCounterRef.current = 0;
      if (isShapeToolActive) {
        setShapeConstrain(e.shiftKey);
        console.log("[draw:canvas:shape-start]", {
          tool: activeTool,
          pageKey,
          startXPct: point.xPct,
          startYPct: point.yPct,
        });
        onStrokeStart({
          pageKey,
          floorId,
          pageIndex,
          kind: "pen",
          shapeTool: activeTool,
          points: [point],
          pointerId: e.pointerId,
        });
        return;
      }
      console.log("[draw:canvas:stroke-start]", {
        kind: activeTool,
        pageKey,
        startXPct: point.xPct,
        startYPct: point.yPct,
      });
      onStrokeStart({
        pageKey,
        floorId,
        pageIndex,
        kind: activeTool === "pen" ? "pen" : "highlighter",
        points: [point],
        pointerId: e.pointerId,
      });
    },
    [
      shapeDrafts,
      onClearSelection,
      resolveShapeSnap,
      commitTextDraft,
      editText,
      annotations,
      textStyle.widthPx,
      activeTool,
      canMutate,
      eventToPercent,
      floorId,
      isDrawingToolActive,
      isShapeToolActive,
      isTextToolActive,
      onStrokeStart,
      isEraserTool,
      erasePlanning,
      maskId,
      pageRect,
      eraserRadiusPx,
      eraserMode,
      pageIndex,
      pageKey,
    ],
  );

  const updateGroupDrag=useCallback((e:ReactPointerEvent<SVGSVGElement>)=>{
    const drag=groupDragRef.current;if(!drag||drag.pointerId!==e.pointerId)return false;
    const point=eventToPercent(e);if(!point)return true;
    const dx=(point.xPct-drag.start.xPct)*pageRect.w,dy=(point.yPct-drag.start.yPct)*pageRect.h;
    if(Math.hypot(dx,dy)<3*visualScreenToLocalScale){groupPreviewRef.current=null;setGroupPreview(null);showSnapGuides(null);return true;}
    const moved=snappedSelectionMove({boxes:drag.boxes,targets:drag.targets,dx,dy,width:pageRect.w,height:pageRect.h,inverseScale:visualScreenToLocalScale,event:e});
    const preview=new Map<string,AnnotationStroke>();
    for(const mark of drag.annotations){const stroke=transformStroke(mark.stroke,{kind:"move",dx:moved.dx,dy:moved.dy},pageRect.w,pageRect.h);if(stroke)preview.set(mark.id,stroke);}
    groupPreviewRef.current=preview;setGroupPreview(preview);showSnapGuides(moved.guides);return true;
  },[eventToPercent,pageRect.w,pageRect.h,visualScreenToLocalScale,showSnapGuides]);

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if(updateGroupDrag(e))return;
      if(shapeDrafts.move(e))return;
      const calloutDrag = calloutDragRef.current;
      if (calloutDrag && calloutDrag.pointerId === e.pointerId) {
        const point = eventToPercent(e);
        if (point && Math.hypot((point.xPct - calloutDrag.start.xPct) * pageRect.w, (point.yPct - calloutDrag.start.yPct) * pageRect.h) > 3) {
          const stroke = updateCalloutPart(calloutDrag.initialStroke, calloutDrag.part, resolveCalloutPoint(calloutDrag, point, e), pageRect.w, pageRect.h);
          if (stroke) setTransformPreview({ annotationId: calloutDrag.annotationId, stroke });
        }
        return;
      }
      const textDrag = textDragRef.current;
      if (textDrag && textDrag.pointerId === e.pointerId) {
        const point = eventToPercent(e);
        if (point) setTextDraft(draft => draft ? { ...draft, ...newTextGeometry(draft.kind,textDrag.start,point,pageRect.w,pageRect.h,textStyle.widthPx,textDrag.rotation) } : null);
        return;
      }
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        if (eraseDrag.pointerId !== e.pointerId) return;
        const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length ? samples : [e]) {
          const point = eventToPercent(sample as ReactPointerEvent<SVGSVGElement>);
          if (!point) continue;
          const next = advancePartialEraserDrag(eraseDragRef.current!, point);
          eraseDragRef.current = { ...next, pointerId: e.pointerId };
          if (!next.rejected) previewRef.current?.append(point);
        }
        return;
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        const point = eventToPercent(e);
        if (!point) return;
        const current = {
          x: point.xPct * pageRect.w,
          y: point.yPct * pageRect.h,
        };
        // A click can emit a zero-distance pointermove. Avoid rewriting the
        // stroke and replacing its hit target between the two clicks.
        if (Math.hypot(current.x - transformSession.start.x, current.y - transformSession.start.y) < 3 * visualScreenToLocalScale) {
          setTransformPreview(null);
          showSnapGuides(null);
          return;
        }
        const transform = transformForSession(
          transformSession,
          current,
          e.shiftKey,
          { targets: isSnappableStroke(transformSession.initialStroke) ? annotationSnapTargets(annotations, transformSession.annotationId, pageRect.w, pageRect.h) : [], inverseScale: visualScreenToLocalScale, altKey: e.altKey },
        );
        const stroke = transformStroke(
          transformSession.mode === "move" ? transformSession.initialStroke : calloutBoxStroke(transformSession.initialStroke),
          transform,
          pageRect.w,
          pageRect.h,
        );
        if (stroke) {
          const leader = transformSession.mode === "move" ? undefined : calloutLeader(transformSession.initialStroke);
          const box = leader && textBoxFromStroke(stroke, pageRect.w, pageRect.h);
          const segments = box && leader ? calloutSegments(box, leader, pageRect.w, pageRect.h) : null;
          const nextStroke = segments ? { ...stroke, points: segments[0]!, geometry: { type: "centerline" as const, segments } } : stroke;
          setTransformPreview({ annotationId: transformSession.annotationId, stroke: nextStroke });
          const shownBox = selectionBBox(calloutBoxStroke(nextStroke), pageRect.w, pageRect.h);
          const targets = annotationSnapTargets(annotations, transformSession.annotationId, pageRect.w, pageRect.h);
          showSnapGuides(shownBox && isSnappableStroke(nextStroke) && !isAnnotationSnapFree(e) && transformSession.mode !== "rotate" ? buildSnapGuides(shownBox, snapFeatures(shownBox), targets) : null);
        } else {
          setTransformPreview(null);
          showSnapGuides(null);
        }
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      const point = eventToPercent(e);
      if (!point) return;
      if (liveStroke.shapeTool) {
        const linear = liveStroke.shapeTool === "shape-line" || liveStroke.shapeTool === "shape-arrow";
        const resolved = linear ? resolveShapeSnap(liveStroke.points[0] ?? null, point, e) : { point, endpoint: null };
        setShapeConstrain(e.shiftKey && !resolved.endpoint);
        onStrokePoint(resolved.point, e.pointerId);
        return;
      }
      pointCounterRef.current += 1;
      if (pointCounterRef.current % POINT_LOG_EVERY_N === 0) {
        console.log("[draw:canvas:stroke-point]", {
          n: pointCounterRef.current,
          xPct: point.xPct,
          yPct: point.yPct,
          pageKey,
        });
      }
      const samples = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const sample of samples.length ? samples : [e]) {
        const next = eventToPercent(sample as ReactPointerEvent<SVGSVGElement>);
        if (next) onStrokePoint(next, e.pointerId);
      }
    },
    [
      shapeDrafts,
      updateGroupDrag,
      annotations,
      resolveShapeSnap,
      resolveCalloutPoint,
      showSnapGuides,
      textStyle.widthPx,
      eventToPercent,
      liveStroke,
      onStrokePoint,
      pageKey,
      pageRect.h,
      pageRect.w,
      transformSession,
      visualScreenToLocalScale,
    ],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const group=groupDragRef.current;
      if(group&&group.pointerId===e.pointerId){
        updateGroupDrag(e);
        const preview=groupPreviewRef.current;
        groupDragRef.current=null;groupPreviewRef.current=null;setGroupPreview(null);showSnapGuides(null);
        if(preview?.size)void onPartialErase(group.annotations.flatMap(annotation=>{const stroke=preview.get(annotation.id);return stroke?[{annotation,stroke}]:[];}));
        return;
      }
      if(shapeDrafts.up(e))return;
      const calloutDrag = calloutDragRef.current;
      if (calloutDrag && calloutDrag.pointerId === e.pointerId) {
        calloutDragRef.current = null;
        const point = eventToPercent(e);
        const annotation = annotations.find(item => item.id === calloutDrag.annotationId);
        const moved = point && Math.hypot((point.xPct - calloutDrag.start.xPct) * pageRect.w, (point.yPct - calloutDrag.start.yPct) * pageRect.h) > 3;
        const stroke = point && moved ? updateCalloutPart(calloutDrag.initialStroke, calloutDrag.part, resolveCalloutPoint(calloutDrag, point, e), pageRect.w, pageRect.h) : transformPreview?.stroke;
        if (annotation && stroke && JSON.stringify(stroke) !== JSON.stringify(annotation.stroke)) onUpdateAnnotation(annotation, stroke);
        setTransformPreview(null);
        showSnapGuides(null);
        return;
      }
      const textDrag = textDragRef.current;
      if (textDrag && textDrag.pointerId === e.pointerId) {
        textDragRef.current = null;
        const point = eventToPercent(e) ?? textDrag.start;
        setTextDraft(draft => draft ? { ...draft, placing: false, ...newTextGeometry(draft.kind,textDrag.start,point,pageRect.w,pageRect.h,textStyle.widthPx,textDrag.rotation) } : null);
        return;
      }
      const eraseDrag = eraseDragRef.current;
      if (eraseDrag) {
        if (eraseDrag.pointerId !== e.pointerId) return;
        const end = eventToPercent(e);
        const finished = end ? advancePartialEraserDrag(eraseDrag, end) : eraseDrag;
        if (end && !finished.rejected) previewRef.current?.append(end);
        eraseDragRef.current = null;
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        void finishErase(finished);
        return;
      }
      if (transformSession && e.pointerId === transformSession.pointerId) {
        if (transformPreview) {
          const annotation = annotations.find(
            (candidate) => candidate.id === transformSession.annotationId,
          );
          if (annotation) {
            editEntry.dragged();
            onUpdateAnnotation(annotation, transformPreview.stroke);
          }
        }
        setTransformSession(null);
        setTransformPreview(null);
        showSnapGuides(null);
        return;
      }
      if (!liveStroke) return;
      if (e.pointerId !== liveStroke.pointerId) return;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (liveStroke.shapeTool) {
        const rawEnd = eventToPercent(e);
        const linear = liveStroke.shapeTool === "shape-line" || liveStroke.shapeTool === "shape-arrow";
        const resolved = rawEnd && linear ? resolveShapeSnap(liveStroke.points[0] ?? null, rawEnd, e) : { point: rawEnd, endpoint: null };
        const end = resolved.point;
        setShapeConstrain(false);
        showSnapGuides(null);
        onStrokeEnd(e.pointerId, (stroke) => {
          const start = stroke.points[0];
          if (!start || !end) return null;
          if (
            shapeDragDistancePx({
              start,
              end,
              pageWidth: pageRect.w,
              pageHeight: pageRect.h,
            }) < 4
          ) {
            return null;
          }
          const shapeStroke = shapeDraftStroke({
            tool: stroke.shapeTool!,
            start,
            end,
            constrain: e.shiftKey && !resolved.endpoint,
            pageWidth: pageRect.w,
            pageHeight: pageRect.h,
            color: penStyle.color,
            widthPx: penStyle.widthPx,
            opacity: penStyle.opacity,
            lineStyle: ["shape-line","shape-arrow"].includes(stroke.shapeTool!)&&penStyle.lineStyle==="cloud"?"solid":penStyle.lineStyle ?? "solid",
            shapeStyle:shapeStyleForKind(stroke.shapeTool!.slice(6) as import("@/lib/annotation-shape").ShapeKind,penStyle.shapeStyle),
          });
          return shapeStroke
            ? { ...stroke, points: shapeStroke.points, shapeStroke }
            : null;
        });
        return;
      }
      const finalPoint = eventToPercent(e);
      if (finalPoint) onStrokePoint(finalPoint, e.pointerId);
      onStrokeEnd(e.pointerId);
    },
    [
      shapeDrafts,
      editEntry,
      updateGroupDrag,
      resolveShapeSnap,
      resolveCalloutPoint,
      showSnapGuides,
      textStyle.widthPx,
      penStyle.opacity,
      liveStroke,
      annotations,
      finishErase,
      onStrokeEnd,
      onStrokePoint,
      onUpdateAnnotation,
      onPartialErase,
      transformPreview,
      transformSession,
      eventToPercent,
      pageRect.h,
      pageRect.w,
      penStyle.color,
      penStyle.widthPx,
      penStyle.lineStyle,
      penStyle.shapeStyle,
    ],
  );

  const handlePointerCancel = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      shapeDrafts.cancel();
      groupDragRef.current=null;groupPreviewRef.current=null;setGroupPreview(null);
      if (eraseDragRef.current && eraseDragRef.current.pointerId !== event.pointerId) return;
      eraseDragRef.current = null;
      calloutDragRef.current = null;
      if (textDragRef.current) { textDragRef.current = null; setTextDraft(null); }
      clearErasePreview();
      setTransformSession(null);
      setTransformPreview(null);
      setShapeConstrain(false);
      showSnapGuides(null);
      if (liveStroke) onStrokeCancel(event.pointerId);
    },
    [liveStroke, onStrokeCancel, clearErasePreview, showSnapGuides,shapeDrafts],
  );

  // Live-stroke style — pulled per-tool so the in-progress path looks like
  // the committed style.
  const liveStyle =
    liveStroke?.kind === "highlighter"
      ? { ...HIGHLIGHTER_DEFAULT, ...highlighterStyle }
      : { ...PEN_DEFAULT, ...penStyle };
  const liveShapeStroke =
    liveStroke?.shapeTool && liveStroke.points[0]
      ? shapeDraftStroke({
          tool: liveStroke.shapeTool,
          start: liveStroke.points[0],
          end: liveStroke.points[liveStroke.points.length - 1]!,
          constrain: shapeConstrain,
          pageWidth: pageRect.w,
          pageHeight: pageRect.h,
          color: penStyle.color,
          widthPx: penStyle.widthPx,
          opacity: penStyle.opacity,
          lineStyle: ["shape-line","shape-arrow"].includes(liveStroke.shapeTool)&&penStyle.lineStyle==="cloud"?"solid":penStyle.lineStyle ?? "solid",
          shapeStyle:shapeStyleForKind(liveStroke.shapeTool.slice(6) as import("@/lib/annotation-shape").ShapeKind,penStyle.shapeStyle),
        })
      : null;
  const settleGesture = useEffectEvent((event?: Event) => {
    showSnapGuides(null);
    groupDragRef.current=null;groupPreviewRef.current=null;setGroupPreview(null);
    const endText = Boolean(textDragRef.current) || event?.type === "blur" || event?.type === "toolchange";
    textDragRef.current = null;
    if(endText && canMutate) commitTextDraft();
    const erase = eraseDragRef.current;
    eraseDragRef.current = null;
    if (erase) void finishErase(erase);
    if (liveStroke) onStrokeEnd(liveStroke.pointerId, stroke => {
      if (!stroke.shapeTool) return stroke;
      return liveShapeStroke ? { ...stroke, shapeStroke: liveShapeStroke } : null;
    });
  });
  useEffect(() => {
    const svg = svgRef.current;
    const layer = svg?.closest('[data-viewer-zoom-layer]');
    const viewport = svg?.closest('[data-testid="viewer-viewport"]');
    if (!svg) return;
    let scale = scaleSource?.getScale() ?? screenToLocalScale(svg);
    const measure = () => {
      const next = scaleSource?.getScale() ?? screenToLocalScale(svg);
      if (Math.abs(next - scale) > 0.00001) {
        settleGesture();
        scale = next;
      }
    };
    const wheel = (event: Event) => {
      if ((event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey) settleGesture();
    };
    const observer = new MutationObserver(measure);
    if (layer && !scaleSource) observer.observe(layer, { attributes: true, attributeFilter: ["style"] });
    const unsubscribe=scaleSource?.subscribe(measure);
    viewport?.addEventListener("wheel", wheel, { capture: true, passive: true });
    window.addEventListener("blur", settleGesture);
    return () => {
      observer.disconnect();
      unsubscribe?.();
      viewport?.removeEventListener("wheel", wheel, { capture: true });
      window.removeEventListener("blur", settleGesture);
    };
  }, [scaleSource]);
  useEffect(() => {
    let current = true;
    queueMicrotask(() => { if (current) settleGesture(new Event("toolchange")); });
    return () => { current = false; };
  }, [activeTool]);
  useEffect(()=>{
    const cancel=()=>{groupDragRef.current=null;groupPreviewRef.current=null;setGroupPreview(null);showSnapGuides(null);};
    if(!canMutate)cancel();
    const key=(event:KeyboardEvent)=>{if(event.key==="Escape" && groupDragRef.current){event.preventDefault();cancel();}};
    window.addEventListener("keydown",key,true);
    return()=>window.removeEventListener("keydown",key,true);
  },[canMutate,showSnapGuides]);
  const selectedAnnotation = annotations.find((annotation) =>
    !annotation.stroke.pageScale&&selectedAnnotationIds.has(annotation.id),
  );
  const selectedStroke =
    selectedAnnotation &&
    transformPreview?.annotationId === selectedAnnotation.id
      ? transformPreview.stroke
      : selectedAnnotation?.stroke;
  const selectedRows=annotations.filter(annotation=>!annotation.stroke.pageScale&&selectedAnnotationIds.has(annotation.id));
  const stackRecords=useMemo(()=>annotations.filter(annotation=>!annotation.stroke.pageScale).map((annotation,index)=>({key:`native:${annotation.id}`,id:annotation.id,kind:"native" as const,rank:nativePaintRank(annotation,index),native:annotation,width:pageRect.w,height:pageRect.h})),[annotations,pageRect.w,pageRect.h]);
  usePageMarkRecords(walkthroughId??"",pageKey,"native",stackRecords);
  const nativeBoxes=selectedRows.flatMap(annotation=>{const box=selectionBBox(calloutBoxStroke(groupPreview?.get(annotation.id)??(transformPreview?.annotationId===annotation.id?transformPreview.stroke:annotation.stroke)),pageRect.w,pageRect.h,1);return box?[box]:[];});
  const nativeUnion=selectionUnion(nativeBoxes);
  const pageHosts=useSelectedMarkHosts(walkthroughId??"",pageKey);
  const selectionFrame=useSelectionPageFrame(svgRef,isSelectTool&&(selectedRows.length>0||pageHosts.length>0));
  const pageRectOnScreen=selectionFrame?.rect;
  const nativeHost=useMemo<SelectedMarkHost|null>(()=>{
    if(!walkthroughId||!isSelectTool||!selectedRows.length||!pageRectOnScreen||!pageRect.w||!pageRect.h)return null;
    const sx=pageRectOnScreen.width/pageRect.w,sy=pageRectOnScreen.height/pageRect.h;
    const key=`${walkthroughId}:${pageKey}:native`;
    const command=(key:string)=>document.body.dispatchEvent(new KeyboardEvent("keydown",{key,ctrlKey:key==="d",bubbles:true,cancelable:true}));
    return {key,pageKey,walkthroughId,kind:"native",data:{native:selectedRows,orderBounds:{min:Math.min(0,...annotations.map((a,i)=>a.stroke.order??i*1024)),max:Math.max(0,...annotations.map((a,i)=>a.stroke.order??i*1024))},width:pageRect.w,height:pageRect.h,screenRect:{left:pageRectOnScreen.left,top:pageRectOnScreen.top,width:pageRectOnScreen.width,height:pageRectOnScreen.height}},previewTransform:transform=>{if(!transform){groupPreviewRef.current=null;setGroupPreview(null);return;}const preview=new Map<string,AnnotationStroke>();selectedRows.forEach(annotation=>{if(annotation.stroke.textMarkup){preview.set(annotation.id,annotation.stroke);return;}const stroke=transformStroke(annotation.stroke,transform,pageRect.w,pageRect.h);if(stroke)preview.set(annotation.id,stroke);});groupPreviewRef.current=preview;setGroupPreview(preview);},boxes:nativeBoxes.map(b=>({left:pageRectOnScreen.left+b.left*sx,top:pageRectOnScreen.top+b.top*sy,width:b.width*sx,height:b.height*sy})),locked:selectedRows.some(a=>Boolean(a.stroke.locked)),pending:!canMutate,gesture:Boolean(transformSession||transformPreview||groupPreview||textDraft),clear:onClearSelection,remove:()=>command("Delete"),duplicate:()=>command("d"),paint:patch=>dispatchWalkthroughEvent("walkthrough.stroke.style.requested",{walkthroughId,patch}),more:point=>{
      const target=svgRef.current?.parentElement?.querySelector(`[data-stroke-hit-segment^="${CSS.escape(selectedRows[0]!.id)}:"]`);
      target?.dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,button:2,clientX:point.x,clientY:point.y}));
    }};
  // Geometry follows the page's own screen scale and mutation preview.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[walkthroughId,pageKey,isSelectTool,selectedAnnotationIds,annotations,pageRect.w,pageRect.h,pageRectOnScreen?.left,pageRectOnScreen?.top,pageRectOnScreen?.width,pageRectOnScreen?.height,canMutate,transformSession,groupPreview,transformPreview,textDraft,onClearSelection]);
  useSelectedMarkHost(nativeHost);
  const unionScreen=selectionUnion(pageHosts.flatMap(host=>host.boxes));
  const axisUnionBox=unionScreen&&pageRectOnScreen&&pageRectOnScreen.width&&pageRectOnScreen.height?{left:(unionScreen.left-pageRectOnScreen.left)*pageRect.w/pageRectOnScreen.width,top:(unionScreen.top-pageRectOnScreen.top)*pageRect.h/pageRectOnScreen.height,width:unionScreen.width*pageRect.w/pageRectOnScreen.width,height:unionScreen.height*pageRect.h/pageRectOnScreen.height}:nativeUnion;

  const singleImported=pageHosts.length===1&&pageHosts[0]?.data?.imported?.annotations.length===1?pageHosts[0].data.imported:null;
  const importedFrame=singleImported?(pageHosts[0]?.selectionFrame??singleImported.annotations[0]!):null;
  const unionBox=singleImported&&importedFrame&&pageRectOnScreen?{left:importedFrame.left*pageRect.w/singleImported.width,top:importedFrame.top*pageRect.h/singleImported.height,width:importedFrame.width*pageRect.w/singleImported.width,height:importedFrame.height*pageRect.h/singleImported.height,angle:importedFrame.rotation}:axisUnionBox;

  const polySelection=selectedRows.length===1&&selectedAnnotation&&selectedStroke&&!selectedStroke.locked&&bboxModeId!==selectedAnnotation.id&&!pageHosts.some(host=>host.kind!=="native")&&editablePoly(selectedStroke,pageRect.w,pageRect.h);
  const lineSelection=selectedRows.length===1&&selectedAnnotation&&selectedStroke&&!selectedStroke.locked&&bboxModeId!==selectedAnnotation.id&&!pageHosts.some(host=>host.kind!=="native")&&editableLine(selectedStroke,pageRect.w,pageRect.h);
  const cloudFrame=selectedRows.length===1&&selectedStroke&&!pageHosts.some(host=>host.kind!=="native")?polyCloudFrame(selectedStroke,pageRect.w,pageRect.h):null;
  const cloudAnchors=cloudFrame?Object.fromEntries(Object.entries({tl:[0,0],mt:[.5,0],tr:[1,0],mr:[1,.5],br:[1,1],mb:[.5,1],bl:[0,1],ml:[0,.5]}).map(([id,[x,y]])=>[id,{x:cloudFrame.left+x!*cloudFrame.width,y:cloudFrame.top+y!*cloudFrame.height}])):null;
  const borderFlush=selectedRows.length===1&&selectedStroke?.lineStyle!=="cloud"&&Boolean(selectedStroke?.text||selectedStroke?.shape?.kind==="rect")||Boolean(singleImported&&["square","freetext"].includes(singleImported.annotations[0]!.subtype.toLowerCase()));

  // Live pointer frames must not rebuild every saved path on a dense page.
  const savedInk = useMemo(() => (
shouldPaintAnnotations
          ? annotations.map((a) => {
              const stroke = groupPreview?.get(a.id) ?? (
                transformPreview?.annotationId === a.id
                  ? transformPreview.stroke
                  : a.stroke);
              if(stroke.pageScale)return null;
              if(stroke.shape)return <g key={a.id} data-annotation-id={a.id} data-annotation-points={strokePointsDataAttribute(stroke.points)} data-annotation-interior={["rect","ellipse","polygon"].includes(stroke.shape.kind)} data-annotation-stroke-width={stroke.widthPx}><ShapeStrokeView stroke={stroke.measure&&annotations.find(row=>row.stroke.pageScale)?.stroke.pageScale?{...stroke,measure:{...stroke.measure,scale:annotations.find(row=>row.stroke.pageScale)!.stroke.pageScale}}:stroke} width={pageRect.w} height={pageRect.h} inverseScale={visualScreenToLocalScale}/></g>;
              if (stroke.textMarkup?.kind === "highlight" && stroke.textMarkup.overlapMode === "uniform") return null;
              const geometry = canonicalGeometry(stroke);
              if (stroke.text && geometry?.type === "centerline") {
                return <g key={a.id} data-annotation-id={a.id} visibility={a.id === textDraft?.annotationId ? "hidden" : undefined}
                  data-annotation-interior="true" data-annotation-points={strokePointsDataAttribute(stroke.points)} pointerEvents="none">
                  <TextAnnotationView stroke={stroke} width={pageRect.w} height={pageRect.h} />
                </g>;
              }
              const outline =
                geometry?.type === "outline" ? geometry.polygons : null;
              const path = outline
                ? outlineGeometryToSvgPath(outline, pageRect.w, pageRect.h)
                : geometry?.type === "centerline"
                  ? segmentsToSvgPath(geometry.segments, pageRect.w, pageRect.h)
                  : "";
              return (
                <path
                  key={a.id}
                  data-annotation-id={a.id}
                  data-annotation-points={strokePointsDataAttribute(
                    stroke.points,
                  )}
                  data-annotation-interior={false}
                  data-annotation-stroke-width={stroke.widthPx}
                  d={path}
                  stroke={outline ? "none" : stroke.color}
                  strokeOpacity={stroke.opacity}
                  strokeWidth={stroke.widthPx}
                  strokeDasharray={
                    stroke.shape
                      ? stroke.lineStyle === "dashed"
                        ? `${stroke.widthPx * 4} ${stroke.widthPx * 2.5}`
                        : stroke.lineStyle === "dotted"
                          ? `0 ${stroke.widthPx * 2.2}`
                          : undefined
                      : undefined
                  }
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill={outline ? stroke.color : "none"}
                  fillOpacity={outline ? stroke.opacity : undefined}
                  fillRule={outline ? "evenodd" : undefined}
                  style={{
                    pointerEvents: "none",
                    mixBlendMode: a.kind === "highlighter" || stroke.textMarkup?.kind === "highlight" ? "multiply" : undefined,
                  }}
                />
              );
            })
          : null
  ), [annotations, groupPreview, pageRect.w, pageRect.h, shouldPaintAnnotations, transformPreview, textDraft?.annotationId,visualScreenToLocalScale]);

  return (
    <>
      <svg
        ref={svgRef}
        data-stroke-layer-page={pageKey}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          // The stroke surface owns drawing and erase gestures above pins.
          pointerEvents: shapeDrafts.active&&canMutate&&isNearViewport?"auto":rootPointerEvents,
          cursor: isEraserTool
            ? eraserCursor(eraserRadiusPx / visualScreenToLocalScale)
            : isDrawingToolActive || isShapeToolActive || isTextToolActive ? "crosshair" : "default",
          touchAction: interactive ? "none" : undefined,
          // Interaction sits above the full-page pin overlay (z-50), while
          // imported PDF annotations remain authoritative above us (z-60).
          zIndex: textDraft ? 59 : shapeDrafts.active&&canMutate?55:
            canMutate &&
            (isDrawingToolActive ||
              isShapeToolActive ||
              isTextToolActive ||
              isEraserTool ||
              isSelectTool)
              ? 55
              : 5,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onDoubleClick={event=>{if(shapeDrafts.finish()){event.preventDefault();event.stopPropagation();}}}
        onClick={
          isSelectTool
            ? (e) => {
                if (e.target === e.currentTarget) onClearSelection();
              }
            : undefined
        }
      >
        {/* Saved and preview ink. SVG hit paths own selection gestures. */}
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={pageRect.w} height={pageRect.h} style={{ maskType: "luminance" }}>
            <rect width={pageRect.w} height={pageRect.h} fill="white" />
            <g ref={maskRef} />
          </mask>
        </defs>
        {shouldPaintAnnotations ? <UniformTextMarkupHighlights annotations={groupPreview?annotations.map(annotation=>({...annotation,stroke:groupPreview.get(annotation.id)??annotation.stroke})):annotations} width={pageRect.w} height={pageRect.h}/> : null}

        {shapeDrafts.preview}
        <SnapGuidesLayer guides={snapGuides} inverseScale={visualScreenToLocalScale} />



        {/* In-progress live stroke — rendered while the user holds pointer down. */}
        {liveShapeStroke&&pageRect.w>0?<g data-live-stroke="" data-live-shape={liveStroke?.shapeTool}><ShapeStrokeView stroke={liveShapeStroke} width={pageRect.w} height={pageRect.h}/></g>:liveStroke && pageRect.w > 0 ? (
          <path
            data-live-stroke=""
            data-live-shape={liveStroke.shapeTool}
            d={
              liveShapeStroke?.geometry?.type === "centerline"
                ? segmentsToSvgPath(
                    liveShapeStroke.geometry.segments,
                    pageRect.w,
                    pageRect.h,
                  )
                : pointsToSvgPath(liveStroke.points, pageRect.w, pageRect.h)
            }
            stroke={liveStyle.color}
            strokeOpacity={liveStyle.opacity}
            strokeWidth={liveStyle.widthPx}
            strokeDasharray={
              liveShapeStroke?.lineStyle === "dashed"
                ? `${liveStyle.widthPx * 4} ${liveStyle.widthPx * 2.5}`
                : liveShapeStroke?.lineStyle === "dotted"
                  ? `0 ${liveStyle.widthPx * 2.2}`
                  : undefined
            }
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            pointerEvents="none"
            style={{ mixBlendMode: liveStroke.kind === "highlighter" ? "multiply" : undefined }}
          />
        ) : null}

        {textDraft && pageRect.w > 0 ? <TextAnnotationView stroke={{
          points: textBoxPoints(textDraft.box, pageRect.w, pageRect.h),
          geometry: { type: "centerline", segments: calloutSegments(textDraft.box, textDraft.leader, pageRect.w, pageRect.h) },
          color: textStyle.color, opacity: textStyle.opacity, widthPx: 2, lineStyle: textStyle.lineStyle,
          text: { kind: textDraft.kind, value: textDraft.value, fontSizePx: textStyle.widthPx, format: textStyle.textFormat },
        }} width={pageRect.w} height={pageRect.h} hideText /> : null}
        {textDraft && pageRect.w > 0 && pageRect.h > 0 ? (
          <TextBoxEditor draft={textDraft} style={textStyle} pageWidth={pageRect.w} pageHeight={pageRect.h} screenScale={visualScreenToLocalScale} enabled={canMutate}
            onChange={value => setTextDraft(draft => draft ? { ...draft, value } : null)}
            onHeight={height => setTextDraft(draft => draft ? { ...draft, box: { ...draft.box, height } } : null)}
            onCommit={commitTextDraft} onCancel={() => { textCommitRef.current = textDraft; setTextDraft(null); }} />
        ) : null}
      </svg>
      {isSelectTool&&unionBox?<svg viewBox={`0 0 ${pageRect.w} ${pageRect.h}`} style={{position:"absolute",inset:0,width:"100%",height:"100%",overflow:"visible",pointerEvents:"none",zIndex:62}} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel}><g data-stroke-selection={selectedAnnotation?.id} data-selected-mark-union>{lineSelection?<LineSelectionControls snapAnnotations={annotations} onSnap={endpoint=>showSnapGuides(endpoint?{lines:[],points:[],endpoint}:null)} annotation={selectedAnnotation!} stroke={selectedStroke!} width={pageRect.w} height={pageRect.h} inverseScale={visualScreenToLocalScale} enabled={canEditVertices&&!selectedAnnotation!.id.startsWith("optimistic-")} chainEnds={activeTool==="shape-line"||activeTool==="shape-arrow"} onPreview={stroke=>setTransformPreview(stroke?{annotationId:selectedAnnotation!.id,stroke}:null)} onCommit={(annotation,stroke)=>{editEntry.dragged();onUpdateAnnotation(annotation,stroke);}}/>:polySelection?<PolySelectionControls snapAnnotations={annotations} onSnap={endpoint=>showSnapGuides(endpoint?{lines:[],points:[],endpoint}:null)} annotation={selectedAnnotation!} stroke={selectedStroke!} width={pageRect.w} height={pageRect.h} inverseScale={visualScreenToLocalScale} enabled={canEditVertices&&!selectedAnnotation!.id.startsWith("optimistic-")} onPreview={stroke=>setTransformPreview(stroke?{annotationId:selectedAnnotation!.id,stroke}:null)} onCommit={(annotation,stroke)=>{editEntry.dragged();onUpdateAnnotation(annotation,stroke);}} onMoveShape={event=>beginTransform(event,selectedAnnotation!,"move")} onCancelMove={()=>{setTransformSession(null);setTransformPreview(null);}}/>:<SVGSelectionOverlay frameRect={cloudFrame} handleAnchors={cloudAnchors} alwaysShowResizeHandles={Boolean(cloudFrame)} padding={borderFlush||cloudFrame?0:2} hideBoundingBox={borderFlush} isGroupSelection={Boolean(textDraft?.annotationId)||Boolean(singleImported&&pageHosts[0]?.gesture)} hostHandleAttributes={handle=>({"data-selection-handle":handle==="mtr"?"rotate":handle})} bbox={unionBox} inverseScale={selectionFrame?.rect.width?pageRect.w/selectionFrame.rect.width:visualScreenToLocalScale} locked={pageHosts.some(host=>host.locked||host.data?.native?.some(annotation=>annotation.stroke.textMarkup)||host.data?.imported?.annotations.some(annotation=>importedMarkupKind(annotation.subtype)))} moveOnly={!canMutate} onHandleDrag={(event:ReactPointerEvent<SVGElement>,handle:string)=>{if(pageHosts.reduce((sum,host)=>sum+host.boxes.length,0)>1||pageHosts.some(host=>host.kind==="imported"))beginSelectedMarkTransform(pageHosts,event,handle==="mtr"?"rotate":"resize",handle);else if(selectedAnnotation)beginTransform(event,selectedAnnotation,handle==="mtr"?"rotate":"resize",handle==="mtr"?undefined:handle as ResizeHandle);}} />}</g></svg>:null}
      {shapeDrafts.dialog}
      {shapeDrafts.error?<div role="alert" className="absolute left-4 top-4 z-[100] bg-white p-2 text-red-700">{shapeDrafts.error}</div>:null}

      {
      // The portal reads the anchor ref in its effect; this map only passes it.
      // eslint-disable-next-line react-hooks/refs
      savedInk?.map((ink,index)=>{
        const annotation=annotations[index];if(!annotation||annotation.stroke.pageScale)return null;
        return <PageMarkPortal key={annotation.id} anchorRef={svgRef} id={annotation.id} kind="native" rank={nativePaintRank(annotation,index)}><svg data-native-mark={annotation.id} viewBox={`0 0 ${pageRect.w} ${pageRect.h}`} className="absolute inset-0 h-full w-full" style={{pointerEvents:"none",overflow:"visible"}}>{ink}{shouldPaintAnnotations&&canMutate&&isSelectTool?(()=>{
            if(annotation.stroke.pageScale||annotation.id.startsWith("optimistic-")||annotation.id===textDraft?.annotationId||!wordMarkupTakesPointer(activeTool,annotation.stroke.textMarkup?.kind))return [];
            const stroke=groupPreview?.get(annotation.id)??(transformPreview?.annotationId===annotation.id?transformPreview.stroke:annotation.stroke);
            return strokeHitPaths(stroke,pageRect.w,pageRect.h).map(region=>(
              <g key={`${annotation.id}:${region.index}`} data-stroke-hit-segment={`${annotation.id}:${region.index}`} data-no-pan={activeTool !== "pan" || selectedAnnotationIds.has(annotation.id) ? "" : undefined} style={{cursor:activeTool === "pan" && !selectedAnnotationIds.has(annotation.id) ? "grab" : "move"}}
                onPointerDown={
                  isSelectTool
                    ? (event) => {
                      editEntry.pointer(event.pointerType);
                      if(beginAnnotationArea(event,annotation))return;
                      if(selectedAnnotationIds.size<2 && annotation.stroke.text?.kind === "callout" && calloutLeader(annotation.stroke) && region.index === 0)beginCalloutPart(event,annotation,"box");
                      else beginTransform(event,annotation,"move");
                    }
                    : undefined
                }
                onDoubleClick={event => {
                  if (!isSelectTool || annotation.stroke.locked) return;
                  event.stopPropagation();
                  if(editEntry.justDragged())return;
                  if(annotation.stroke.text){
                    if(!editEntry.canEditText(annotation.id,selectedAnnotationIds.has(annotation.id),activeTool)){onSelectAnnotation(annotation.id);return;}
                    editText(annotation,eventToPercent(event as unknown as ReactPointerEvent<SVGSVGElement>) ?? undefined);
                  }
                  else if(annotation.stroke.shape){onSelectAnnotation(annotation.id);setBboxModeId(annotation.id);}
                }}
                onPointerMove={(event) =>
                  handlePointerMove(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerUp={(event) =>
                  handlePointerUp(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
                onPointerCancel={(event) =>
                  handlePointerCancel(
                    event as unknown as ReactPointerEvent<SVGSVGElement>,
                  )
                }
              >
                <path d={region.path} fill={region.fill?"transparent":"none"} fillRule="evenodd" stroke="transparent" strokeWidth={stroke.widthPx} pointerEvents="painted"/>
                <path d={region.path} fill="none" stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" pointerEvents="stroke"/>
              </g>
            ));
})():null}</svg></PageMarkPortal>;
      })}

      {isSelectTool && canMutate && !textDraft && selectedAnnotation && !selectedAnnotation.stroke.locked && selectedStroke ? <CalloutHandles
        annotation={selectedAnnotation} stroke={selectedStroke} width={pageRect.w} height={pageRect.h} scale={visualScreenToLocalScale}
        onStart={beginCalloutPart}
        onMove={event => handlePointerMove(event as unknown as ReactPointerEvent<SVGSVGElement>)}
        onEnd={event => handlePointerUp(event as unknown as ReactPointerEvent<SVGSVGElement>)}
        onCancel={event => handlePointerCancel(event as unknown as ReactPointerEvent<SVGSVGElement>)} /> : null}

      {isSelectTool&&pageHosts.length?<SelectionQuickBar hosts={pageHosts} root={selectionFrame?.root??null}/>:null}
    </>
  );
}

// Same portal pattern as PinLayer's PortalToPageWrapper. MutationObserver keeps
// the target fresh without polling every animation frame for every PDF page.
function PortalToPageWrapper({
  floorId,
  pageIndex,
  children,
}: {
  floorId: string;
  pageIndex: number;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const key = `${floorId}:${pageIndex}`;
    const selector = `[data-page-key="${CSS.escape(key)}"]`;
    let cancelled = false;
    let current: HTMLElement | null = null;

    function syncTarget() {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(selector);
      if (el !== current) {
        current = el;
        setTarget(el);
      }
    }

    syncTarget();
    const observer = new MutationObserver(syncTarget);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelled = true;
      observer.disconnect();
      setTarget(null);
    };
  }, [floorId, pageIndex]);

  if (!target) return null;
  return createPortal(children, target);
}

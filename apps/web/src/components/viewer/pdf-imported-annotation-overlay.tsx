"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  isWalkthroughPdfAnnotationSelectionPayload,
} from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import { useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";
import {
  PdfImportedAnnotationItem,
  PdfImportedAnnotationSelectionBox,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  clampImportedAnnotationToPage,
  importedAnnotationGeometryChanged,
  importedAnnotationAngleForPoint,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";
import { registerImportedPanAnnotationHits } from "./stroke-layer/pan-annotation-hit";
import {shouldIgnoreViewerHotkeyTarget} from "./viewer-hotkeys";
import {clientPointInSvg,screenToLocalScale} from "./selection/stroke-transform-interaction";
import {visibleSnapTargets} from "./selection/visible-snap-targets";
import {importedAnnotationSnapBox,isSnappableImportedAnnotation,moveImportedSelection} from "./pdf-imported-annotation-snapping";
import {otherPageSnapTargets,usePageSnapTargets} from "./selection/page-snap-targets";
import SnapGuidesLayer from "./survey/view-options/components/SnapGuidesLayer";
import {isAnnotationSnapFree,snapRotationDegrees,snapResizePoint,snapThreshold,buildSnapGuides,type SnapGuides,type SnapBox} from "./survey/view-options/utils/snapGuides";
import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

function mergeImportedAnnotationSelection(
  current: ReadonlySet<string>,
  incoming: string[],
  selectionMode: PdfImportedAnnotationSelectionMode = "replace",
) {
  if (selectionMode === "add") {
    const next = new Set(current);
    for (const id of incoming) next.add(id);
    return Array.from(next);
  }
  if (selectionMode === "subtract") {
    const next = new Set(current);
    for (const id of incoming) next.delete(id);
    return Array.from(next);
  }
  return incoming;
}

function isImportedAnnotationEditKey(key: string) {
  return (
    key === "Delete" ||
    key === "Backspace" ||
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "ArrowUp" ||
    key === "ArrowDown" ||
    key === "[" ||
    key === "]"
  );
}

export function PdfImportedAnnotationOverlay({
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  annotationAppearances = new Map(),
  unsupportedAppearanceIds = new Set(),
  selectedAnnotationId,
  selectedAnnotationIds,
  onSelect,
  onSelectionChange,
  onAnnotationsChange,
}: {
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  annotationAppearances?: ReadonlyMap<
    string,
    PdfImportedAnnotationAppearance
  >;
  unsupportedAppearanceIds?: ReadonlySet<string>;
  selectedAnnotationId?: string | null;
  selectedAnnotationIds?: ReadonlySet<string>;
  onSelect?: (id: string | null) => void;
  onSelectionChange?: (ids: string[]) => void;
  onAnnotationsChange: (annotations: PdfImportedAnnotation[]) => void;
}) {
  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const editScope = useImportedPdfAnnotationEditPageScope(pageKey);
  const ownsActiveViewer =
    activeViewer.isActive && Boolean(activeViewer.walkthroughId);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const panHitFrameRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: ImportedAnnotationDragMode;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startPoint:{x:number;y:number};
    startAnnotation: PdfImportedAnnotation;
    previewAnnotation: PdfImportedAnnotation;
    originals: PdfImportedAnnotation[];
    previews: PdfImportedAnnotation[];
    targets: SnapBox[];
  } | null>(null);
  const [snapGuides,setSnapGuides]=useState<SnapGuides|null>(null);
  const suppressNextLayerClickRef = useRef(false);
  const annotationsRef = useRef(annotations);
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const interactive = ownsActiveViewer && activeTool === "select";
  const safeUserScale = Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  const pageWidth = width / safeUserScale;
  const pageHeight = height / safeUserScale;

  const snapPage=`${activeViewer.walkthroughId}:${pageKey}`;
  const snapTargets=useMemo(()=>annotations.filter(isSnappableImportedAnnotation).map(annotation=>({id:annotation.id,box:importedAnnotationSnapBox(annotation)})),[annotations]);
  usePageSnapTargets(snapPage,"imported",snapTargets);
  const replaceAnnotations=useCallback((replacements:PdfImportedAnnotation[])=>{
    const byId=new Map(replacements.map(annotation=>[annotation.id,annotation]));
    const next=annotationsRef.current.map(annotation=>byId.get(annotation.id)??annotation);
    annotationsRef.current=next;onAnnotationsChange(next);
  },[onAnnotationsChange]);
  const replaceAnnotation = useCallback(
    (nextAnnotation: PdfImportedAnnotation) => {
      const next = annotationsRef.current.map((candidate) =>
        candidate.id === nextAnnotation.id ? nextAnnotation : candidate,
      );
      annotationsRef.current = next;
      onAnnotationsChange(next);
    },
    [onAnnotationsChange],
  );
  const applyPersistedEdits = useCallback(
    (edits: Parameters<typeof applyImportedPdfAnnotationEdits>[1]) => {
      const next = applyImportedPdfAnnotationEdits(
        annotationsRef.current,
        edits,
        pageWidth,
        pageHeight,
      );
      annotationsRef.current = next;
      onAnnotationsChange(next);
    },
    [onAnnotationsChange, pageHeight, pageWidth],
  );
  const editActions = useImportedAnnotationEditActions({
    scope: editScope,
    pageWidth,
    pageHeight,
    rollbackAnnotation: replaceAnnotation,
    applyPersistedEdits,
  });
  const editActionsRef = useRef(editActions);
  useEffect(() => {
    editActionsRef.current = editActions;
  }, [editActions]);
  const keyboardEditQueueRef = useRef<
    Array<{
      annotationId: string;
      apply: (annotation: PdfImportedAnnotation) => PdfImportedAnnotation;
    }>
  >([]);
  const keyboardEditGenerationRef = useRef(0);
  const drainingKeyboardEditsRef = useRef(false);
  const drainKeyboardEdits = useCallback(async () => {
    if (drainingKeyboardEditsRef.current) return;
    const generation = keyboardEditGenerationRef.current;
    drainingKeyboardEditsRef.current = true;
    try {
      while (keyboardEditQueueRef.current.length > 0) {
        if (keyboardEditGenerationRef.current !== generation) break;
        const queued = keyboardEditQueueRef.current.shift()!;
        const before = annotationsRef.current.find(
          (annotation) => annotation.id === queued.annotationId,
        );
        if (!before || before.hidden || unsupportedAppearanceIds.has(before.id)) {
          continue;
        }
        const after = queued.apply(before);
        if (!importedAnnotationGeometryChanged(before, after)) {
          continue;
        }
        replaceAnnotation(after);
        const saved = await editActionsRef.current.commitEdit({ before, after });
        if (
          !saved ||
          keyboardEditGenerationRef.current !== generation
        ) {
          keyboardEditQueueRef.current = [];
          break;
        }
      }
    } finally {
      drainingKeyboardEditsRef.current = false;
    }
  }, [replaceAnnotation, unsupportedAppearanceIds]);
  const canEdit =
    interactive &&
    !isReadonly &&
    editScope !== null &&
    editActions.status !== "saving";
  const keyboardEditOwnershipKey =
    ownsActiveViewer && editScope
      ? [
          editScope.walkthroughId,
          editScope.floorId,
          editScope.assetId,
          editScope.sourceAssetId,
          editScope.pageIndex,
        ].join("\u0000")
      : null;
  useEffect(
    () => () => {
      keyboardEditGenerationRef.current += 1;
      keyboardEditQueueRef.current = [];
    },
    [keyboardEditOwnershipKey],
  );

  useEffect(() => {
    if (canEdit) return;
    const drag = dragRef.current;
    if (drag) replaceAnnotations(drag.originals);
    queueMicrotask(()=>setSnapGuides(null));
    dragRef.current = null;
    suppressNextLayerClickRef.current = false;
  }, [canEdit, replaceAnnotations]);
  const effectiveSelectedAnnotationIds = useMemo(
    () =>
      selectedAnnotationIds ??
      new Set(selectedAnnotationId ? [selectedAnnotationId] : []),
    [selectedAnnotationId, selectedAnnotationIds],
  );
  const visibleAnnotations = useMemo(
    () => annotations.filter((annotation) => !annotation.hidden),
    [annotations],
  );
  useEffect(() => {
    const svg = panHitFrameRef.current;
    if (!svg || pageWidth <= 0 || pageHeight <= 0) return;
    return registerImportedPanAnnotationHits(svg, { width: pageWidth, height: pageHeight, userScale: safeUserScale, annotations: visibleAnnotations });
  }, [pageWidth, pageHeight, safeUserScale, visibleAnnotations]);
  const annotationIdsOnPage = useMemo(
    () => new Set(visibleAnnotations.map((annotation) => annotation.id)),
    [visibleAnnotations],
  );
  const selectedAnnotations = visibleAnnotations.filter((annotation) =>
    effectiveSelectedAnnotationIds.has(annotation.id),
  );
  const primarySelectedAnnotationId =
    selectedAnnotationId ??
    effectiveSelectedAnnotationIds.values().next().value ??
    null;

  const setSelectionFromExternal = useCallback((ids: string[]) => {
    if (onSelectionChange) {
      onSelectionChange(ids);
      return;
    }
    onSelect?.(ids[0] ?? null);
  }, [onSelect, onSelectionChange]);

  const selectImportedAnnotations = useCallback(
    (
      ids: string[],
      detail: {
        subtype?: string | null;
        selectionMode?: PdfImportedAnnotationSelectionMode;
      } = {},
    ) => {
      const walkthroughId = activeViewer.walkthroughId;
      if (!ownsActiveViewer || !walkthroughId) return;
      const { selectionMode = "replace", ...rest } = detail;
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId,
        annotationIds: ids,
        pageKey,
        ...rest,
        ...(selectionMode === "replace" ? {} : { selectionMode }),
      });
    },
    [activeViewer.walkthroughId, ownsActiveViewer, pageKey],
  );

  useEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      if(shouldIgnoreViewerHotkeyTarget(e.target))return;
      if (e.key === "Escape") {
        const drag=dragRef.current;dragRef.current=null;if(drag)replaceAnnotations(drag.originals);setSnapGuides(null);
        selectImportedAnnotations([]);
        return;
      }
      const target = e.target;
      if (
        !canEdit ||
        (target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT"))
      ) {
        return;
      }
      // A pointer drag owns its frozen starting revision until pointer-up.
      if (dragRef.current && isImportedAnnotationEditKey(e.key)) {
        e.preventDefault();
        return;
      }
      const selected = annotationsRef.current.find(
        (annotation) => annotation.id === primarySelectedAnnotationId,
      );
      if (
        !selected ||
        selected.hidden ||
        unsupportedAppearanceIds.has(selected.id)
      ) {
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      let apply:
        | ((annotation: PdfImportedAnnotation) => PdfImportedAnnotation)
        | null = null;
      if (e.key === "Delete" || e.key === "Backspace") {
        apply = (annotation) => ({ ...annotation, hidden: true });
      } else if (e.key === "ArrowLeft") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, -step, 0, pageWidth, pageHeight);
      } else if (e.key === "ArrowRight") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, step, 0, pageWidth, pageHeight);
      } else if (e.key === "ArrowUp") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, 0, -step, pageWidth, pageHeight);
      } else if (e.key === "ArrowDown") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, 0, step, pageWidth, pageHeight);
      } else if (e.key === "[" || e.key === "]") {
        const direction = e.key === "[" ? -step : step;
        apply = (annotation) =>
          clampImportedAnnotationToPage(
            { ...annotation, rotation: annotation.rotation + direction },
            pageWidth,
            pageHeight,
          );
      }
      if (!apply) return;
      e.preventDefault();
      keyboardEditQueueRef.current.push({
        annotationId: selected.id,
        apply,
      });
      void drainKeyboardEdits();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canEdit,
    drainKeyboardEdits,
    replaceAnnotations,
    interactive,
    pageHeight,
    pageWidth,
    primarySelectedAnnotationId,
    selectImportedAnnotations,
    unsupportedAppearanceIds,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer || !activeViewer.walkthroughId) return;
    const walkthroughId = activeViewer.walkthroughId;
    return addWalkthroughEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      (e) => {
        const detail = e.detail;
        if (
          !isWalkthroughPdfAnnotationSelectionPayload(detail) ||
          detail.walkthroughId !== walkthroughId
        ) {
          return;
        }
        if (detail.pageKey && detail.pageKey !== pageKey) {
          if ((detail.selectionMode ?? "replace") === "replace") {
            setSelectionFromExternal([]);
          }
          return;
        }
        const ids = (detail.annotationIds ?? []).filter((id) =>
          annotationIdsOnPage.has(id),
        );
        setSelectionFromExternal(
          mergeImportedAnnotationSelection(
            effectiveSelectedAnnotationIds,
            ids,
            detail.selectionMode ?? "replace",
          ),
        );
      },
    );
  }, [
    annotationIdsOnPage,
    activeViewer.walkthroughId,
    effectiveSelectedAnnotationIds,
    ownsActiveViewer,
    pageKey,
    setSelectionFromExternal,
  ]);

  if (!width || !height || visibleAnnotations.length === 0) return null;

  function localDelta(e: ReactPointerEvent<Element>) {
    const point=localPoint(e),start=dragRef.current?.startPoint??point;
    return {dx:point.x-start.x,dy:point.y-start.y};
  }

  function localPoint(e: ReactPointerEvent<Element>) {
    const svg=panHitFrameRef.current;
    if(svg?.getScreenCTM?.())return clientPointInSvg(svg,e.clientX,e.clientY)??{x:0,y:0};
    const rect=layerRef.current?.getBoundingClientRect();
    return {x:rect?.width?(e.clientX-rect.left)*pageWidth/rect.width:0,y:rect?.height?(e.clientY-rect.top)*pageHeight/rect.height:0};
  }

  function startDrag(
    e: ReactPointerEvent<Element>,
    annotation: PdfImportedAnnotation,
    mode: ImportedAnnotationDragMode,
  ) {
    if (!canEdit || unsupportedAppearanceIds.has(annotation.id)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPoint = localPoint(e);
    const originals=mode === "move" && effectiveSelectedAnnotationIds.has(annotation.id)
      ? annotationsRef.current.filter(candidate=>effectiveSelectedAnnotationIds.has(candidate.id)&&!candidate.hidden&&!unsupportedAppearanceIds.has(candidate.id)) : [annotation];
    const ids=new Set(originals.map(candidate=>candidate.id));
    dragRef.current = {
      originals,previews:originals,targets:visibleSnapTargets(panHitFrameRef.current,[...snapTargets.filter(target=>!ids.has(target.id)).map(target=>target.box),...otherPageSnapTargets(snapPage,"imported")]),
      id: annotation.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPoint,
      startAngle: importedAnnotationAngleForPoint(startPoint, annotation),
      startAnnotation: annotation,
      previewAnnotation: annotation,
    };
    if (!effectiveSelectedAnnotationIds.has(annotation.id)) {
      selectImportedAnnotations([annotation.id], { subtype: annotation.subtype });
    }
  }

  function moveDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    suppressNextLayerClickRef.current = true;
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      let next = rotatedImportedAnnotation(
        drag.startAnnotation,
        drag.startAngle,
        point,
        pageWidth,
        pageHeight,
      );
      next.rotation=snapRotationDegrees(next.rotation,{shift:e.shiftKey,free:e.altKey,magnet:!isAnnotationSnapFree(e)});
      next=clampImportedAnnotationToPage(next,pageWidth,pageHeight);
      drag.previewAnnotation = next;
      drag.previews=[next];
      replaceAnnotation(next);
      return;
    }
    const { dx, dy } = localDelta(e);
    const mode = drag.mode;
    const next = (() => {
      if (mode === "move") {
        const rect=layerRef.current?.getBoundingClientRect();
        const inverseScale=panHitFrameRef.current?.getScreenCTM?.()?screenToLocalScale(panHitFrameRef.current):rect?.width?pageWidth/rect.width:1;
        const moved=moveImportedSelection({annotations:drag.originals,targets:drag.targets,dx,dy,width:pageWidth,height:pageHeight,inverseScale,event:e});
        drag.previews=moved.annotations;setSnapGuides(moved.guides);
        return moved.annotations.find(annotation=>annotation.id===drag.id)!;
      }
      const handle={"resize-n":"mt","resize-ne":"tr","resize-e":"mr","resize-se":"br","resize-s":"mb","resize-sw":"bl","resize-w":"ml","resize-nw":"tl"}[mode];
      const snapped=Math.abs(drag.startAnnotation.rotation%360)<.01 && !isAnnotationSnapFree(e) && !e.shiftKey
        ? snapResizePoint(localPoint(e),handle,drag.targets,snapThreshold(screenToLocalScale(panHitFrameRef.current))) : null;
      const next=resizedImportedAnnotation(mode,drag.startAnnotation,snapped?snapped.x-drag.startPoint.x:dx,snapped?snapped.y-drag.startPoint.y:dy,pageWidth,pageHeight);
      setSnapGuides(snapped?buildSnapGuides(importedAnnotationSnapBox(next),snapped.features,drag.targets):null);
      return next;
    })();
    drag.previewAnnotation = next;
    if(mode!=="move")drag.previews=[next];
    replaceAnnotations(drag.previews);
  }

  function stopDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    setSnapGuides(null);
    if (e.type === "pointercancel") {
      replaceAnnotations(drag.originals);
    } else if (
      Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 0.5 &&
      importedAnnotationGeometryChanged(
        drag.startAnnotation,
        drag.previewAnnotation,
      )
    ) {
      void editActions.commitEdits(drag.originals.map(before=>({before,after:drag.previews.find(annotation=>annotation.id===before.id)!})));
    } else if (drag.previewAnnotation !== drag.startAnnotation) {
      replaceAnnotations(drag.originals);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be gone if the browser canceled the drag.
    }
  }

  return (
    <div
      ref={layerRef}
      data-pdf-imported-annotation-layer
      data-pdf-imported-annotation-count={visibleAnnotations.length}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        pointerEvents: "none",
        zIndex: 60,
        overflow: "hidden",
        contain: "layout style paint",
      }}
      onClickCapture={event=>{
        if(suppressNextLayerClickRef.current){suppressNextLayerClickRef.current=false;event.preventDefault();event.stopPropagation();}
      }}
      onClick={
        interactive
          ? (e) => {
              if (suppressNextLayerClickRef.current) {
                suppressNextLayerClickRef.current = false;
                e.stopPropagation();
                return;
              }
              selectImportedAnnotations([]);
            }
          : undefined
      }
    >
      <svg viewBox={`0 0 ${pageWidth} ${pageHeight}`} style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",overflow:"visible"}}><SnapGuidesLayer guides={snapGuides} inverseScale={screenToLocalScale(panHitFrameRef.current)}/></svg>
      <svg ref={panHitFrameRef} data-pan-imported-annotation-page={pageKey} aria-hidden="true" viewBox={`0 0 ${pageWidth} ${pageHeight}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
      {visibleAnnotations.map((annotation) => (
        <PdfImportedAnnotationItem
          key={annotation.id}
          annotation={annotation}
          appearance={annotationAppearances.get(annotation.id)}
          selected={effectiveSelectedAnnotationIds.has(annotation.id)}
          interactive={
            interactive && !unsupportedAppearanceIds.has(annotation.id)
          }
          canTransform={canEdit && !unsupportedAppearanceIds.has(annotation.id)}
          userScale={userScale}
          pageKey={pageKey}
          onSelect={(id, selectionMode = "replace") => {
            const nextAnnotation = id
              ? annotations.find((candidate) => candidate.id === id)
              : null;
            selectImportedAnnotations(id ? [id] : [], {
              subtype: nextAnnotation?.subtype ?? null,
              selectionMode,
            });
          }}
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ))}
      {canEdit
        ? selectedAnnotations.map((selectedAnnotation) => (
            unsupportedAppearanceIds.has(selectedAnnotation.id) ? null :
            <PdfImportedAnnotationSelectionBox
              key={selectedAnnotation.id}
              selectedAnnotation={selectedAnnotation}
              selectedBox={scaledImportedAnnotationBox(
                selectedAnnotation,
                userScale,
              )}
              startDrag={startDrag}
              moveDrag={moveDrag}
              stopDrag={stopDrag}
            />
          ))
        : null}
      {editScope && editActions.status !== "idle" ? (
        <div
          role="status"
          data-pdf-imported-annotation-save-status={editActions.status}
          style={{ position: "absolute", right: 8, bottom: 8, pointerEvents: "auto" }}
        >
          {editActions.status === "saving"
            ? "Saving imported PDF edit…"
            : editActions.status === "saved"
              ? "Imported PDF edit saved"
              : editActions.message}
          {editActions.canRetry ? (
            <button type="button" onClick={() => void editActions.retry()}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

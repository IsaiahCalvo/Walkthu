"use client";
import {createMarkEditEntry} from "./selection/mark-edit-entry";
import {importedMarkupKind} from "./imported-text-markup";
import {wordMarkupTakesPointer} from "./text-markup/pdf-text-pointer";
import {ImportedFreeTextEditor} from "./imported-free-text-editor";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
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
import { importedAppearanceSelectionFrame,type PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import { useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";
import {
  PdfImportedAnnotationItem,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  clampImportedAnnotationToPage,
  importedAnnotationGeometryChanged,
  importedAnnotationAngleForPoint,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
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
import {PageMarkPortal} from "./selection/page-mark-compositor";
import {importedPaintRank,usePageMarkRecords,usePageMarkDestination} from "./selection/page-mark-stack";
import SVGSelectionOverlay from "./survey/components/SVGSelectionOverlay";
import {type AnnotationMenuTarget} from "./stroke-layer/annotation-context-menu";
import {useSelectedMarkHost,useSelectedMarkHosts,selectionUnion,type SelectedMarkHost} from "./selection/selected-mark-host";
import {useSelectionPageFrame} from "./selection/use-selection-page-frame";
import {beginSelectedMarkTransform} from "./selection/selected-mark-transform";
import {selectedMarkHosts} from "./selection/selected-mark-host";
import {importedMarkSupportsPaint,transformImportedMark} from "./selection/imported-mark-paint";
import {SelectedMarkMenu} from "./selection/selected-mark-menu";
import {SelectionQuickBar} from "./selection/selection-quick-bar";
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
  const [editingTextId,setEditingTextId]=useState<string|null>(null);
  const [editEntry]=useState(createMarkEditEntry);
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
  const [menuTarget,setMenuTarget]=useState<AnnotationMenuTarget|null>(null);
  const [gesture,setGesture]=useState(false);
  const [snapGuides,setSnapGuides]=useState<SnapGuides|null>(null);
  const suppressNextLayerClickRef = useRef(false);
  const annotationsRef = useRef(annotations);
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const interactive = ownsActiveViewer && ["select","pan","text-select"].includes(activeTool);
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
      annotationIds: string[];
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
        const before=annotationsRef.current.filter(annotation=>queued.annotationIds.includes(annotation.id));
        if(!before.length||before.some(annotation=>annotation.hidden||unsupportedAppearanceIds.has(annotation.id)))continue;
        const changes=before.map(annotation=>({before:annotation,after:queued.apply(annotation)})).filter(change=>importedAnnotationGeometryChanged(change.before,change.after));
        if(!changes.length)continue;
        replaceAnnotations(changes.map(change=>change.after));
        const saved=await editActionsRef.current.commitEdits(changes);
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
  }, [replaceAnnotations, unsupportedAppearanceIds]);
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
  const pasteDestination=useMemo(()=>editScope&&canEdit?{scope:editScope,width:pageWidth,height:pageHeight}:null,[editScope,canEdit,pageWidth,pageHeight]);
  usePageMarkDestination(activeViewer.walkthroughId??"",pageKey,pasteDestination);
  const stackRecords=useMemo(()=>visibleAnnotations.map((annotation,index)=>({key:`imported:${annotation.id}`,id:annotation.id,kind:"imported" as const,rank:importedPaintRank(annotation,index),imported:annotation,...(editScope?{scope:editScope}:{}),width:pageWidth,height:pageHeight})),[visibleAnnotations,editScope,pageWidth,pageHeight]);
  usePageMarkRecords(activeViewer.walkthroughId??"",pageKey,"imported",stackRecords);
  const selectedAnnotations = visibleAnnotations.filter((annotation) =>
    effectiveSelectedAnnotationIds.has(annotation.id),
  );
  if (editingTextId && (!interactive || isReadonly || selectedAnnotations.length !== 1 || selectedAnnotations[0]!.id !== editingTextId || selectedAnnotations[0]!.style?.locked)) setEditingTextId(null);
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
      // Survey replaces the whole pick on a new mark; pressing an existing
      // member keeps a mixed selection available for a group move.
      if(selectionMode==="replace"&&ids.length&&!ids.every(id=>effectiveSelectedAnnotationIds.has(id))){
        dispatchWalkthroughEvent("walkthrough.annotations.selection.changed",{walkthroughId,annotationIds:[]});
      }
      ids.forEach(id=>editEntry.pick(id,effectiveSelectedAnnotationIds.has(id)));
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId,
        annotationIds: ids,
        pageKey,
        ...rest,
        ...(selectionMode === "replace" ? {} : { selectionMode }),
      });
    },
    [activeViewer.walkthroughId, ownsActiveViewer, pageKey,editEntry,effectiveSelectedAnnotationIds],
  );

  const pickAfterPan=useEffectEvent((id:string)=>selectImportedAnnotations([id]));
  useEffect(()=>{
    if(!interactive||activeTool!=="pan")return;
    let press:{id:string;pointerId:number;x:number;y:number}|null=null;
    const down=(event:PointerEvent)=>{
      if(event.button!==0)return;
      const hit=event.target instanceof Element?event.target.closest<HTMLElement>('[data-pdf-imported-annotation-id]'):null;
      if(hit?.closest('[data-page-key]')?.getAttribute('data-page-key')!==pageKey)return;
      const id=hit?.dataset.pdfImportedAnnotationId;
      if(id)press={id,pointerId:event.pointerId,x:event.clientX,y:event.clientY};
    };
    const up=(event:PointerEvent)=>{
      const start=press;if(!start||start.pointerId!==event.pointerId)return;press=null;
      if(event.type==='pointerup'&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)pickAfterPan(start.id);
    };
    window.addEventListener('pointerdown',down,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);
    return()=>{window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);};
  },[interactive,activeTool,pageKey]);

  // A native key can arrive in the saved commit before passive effects run.
  // Read that committed state while retaining all edit and ownership gates.
  const onImportedKeyDown = useEffectEvent((e: KeyboardEvent) => {
      if (!interactive) return;
      if(e.defaultPrevented||shouldIgnoreViewerHotkeyTarget(e.target))return;
      if (e.key === "Escape") {
        const drag=dragRef.current;dragRef.current=null;if(drag)replaceAnnotations(drag.originals);setSnapGuides(null);
        if(effectiveSelectedAnnotationIds.size)e.preventDefault();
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
        !selected || selected.style?.locked ||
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
        annotationIds: [...effectiveSelectedAnnotationIds],
        apply,
      });
      void drainKeyboardEdits();
  });
  useEffect(() => {
    if (!interactive) return;
    const onKeyDown = (event: KeyboardEvent) => onImportedKeyDown(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactive]);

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
          annotationsRef.current.some(annotation=>annotation.id===id&&!annotation.hidden),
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

  const deleteSelection=useCallback(()=>{
    if(!canEdit)return;
    const selected=annotationsRef.current.filter(annotation=>effectiveSelectedAnnotationIds.has(annotation.id)&&!annotation.hidden);
    if(!selected.length||selected.some(annotation=>unsupportedAppearanceIds.has(annotation.id)))return;
    const changes=selected.map(before=>({before,after:{...before,hidden:true}}));
    replaceAnnotations(changes.map(change=>change.after));
    void editActionsRef.current.commitEdits(changes);
  },[canEdit,effectiveSelectedAnnotationIds,replaceAnnotations,unsupportedAppearanceIds]);
  const paintFrame=(annotation:PdfImportedAnnotation)=>importedAppearanceSelectionFrame(annotation,annotationAppearances.get(annotation.id)?.paintBounds??annotation.sourceTextFrame?.paintBounds);
  const selectedPaintBoundsKey=JSON.stringify(selectedAnnotations.map(annotation=>annotationAppearances.get(annotation.id)?.paintBounds??annotation.sourceTextFrame?.paintBounds));
  const selectionFrame=useSelectionPageFrame(layerRef,interactive&&selectedAnnotations.length>0);
  const [renderInverseScale,setRenderInverseScale]=useState(1);
  useLayoutEffect(()=>{const request=requestAnimationFrame(()=>setRenderInverseScale(screenToLocalScale(panHitFrameRef.current)));return()=>cancelAnimationFrame(request);},[selectionFrame,pageWidth,pageHeight,width,height,userScale]);
  const host=useMemo<SelectedMarkHost|null>(()=>{
    const rect=selectionFrame?.rect;
    if(isReadonly||!interactive||!activeViewer.walkthroughId||!selectedAnnotations.length||!rect)return null;
    const sx=rect.width/pageWidth,sy=rect.height/pageHeight;
    return {selectionFrame:selectedAnnotations.length===1?paintFrame(selectedAnnotations[0]!):undefined,resizeImported:(event,handle)=>{const annotation=selectedAnnotations[0],mode=({tl:"resize-nw",mt:"resize-n",tr:"resize-ne",mr:"resize-e",br:"resize-se",mb:"resize-s",bl:"resize-sw",ml:"resize-w"} as const)[handle as "tl"];if(annotation&&mode)startDrag(event,annotation,mode,layerRef.current??undefined);},key:`${activeViewer.walkthroughId}:${pageKey}:imported`,walkthroughId:activeViewer.walkthroughId,pageKey,kind:"imported",data:{orderBounds:{min:Math.min(0,...annotations.map((a,i)=>a.style?.order??i*1024)),max:Math.max(0,...annotations.map((a,i)=>a.style?.order??i*1024))},width:pageWidth,height:pageHeight,screenRect:{left:rect.left,top:rect.top,width:rect.width,height:rect.height},imported:editScope?{scope:editScope,annotations:selectedAnnotations,width:pageWidth,height:pageHeight}:undefined},boxes:selectedAnnotations.map(annotation=>{const box=importedAnnotationSnapBox(paintFrame(annotation));return {left:rect.left+box.left*sx,top:rect.top+box.top*sy,width:box.width*sx,height:box.height*sy};}),previewTransform:transform=>{setGesture(Boolean(transform));replaceAnnotations(transform?selectedAnnotations.map(annotation=>transformImportedMark(annotation,transform)):selectedAnnotations);},locked:selectedAnnotations.some(annotation=>Boolean(annotation.style?.locked)),pending:!canEdit,gesture:gesture||selectedAnnotations.some(annotation=>annotation.id===editingTextId),...(selectedAnnotations.every(importedMarkSupportsPaint)?{paint:()=>{}}:{}),duplicate:()=>{},clear:()=>selectImportedAnnotations([]),remove:deleteSelection,more:point=>setMenuTarget({pageKey,ids:[...effectiveSelectedAnnotationIds],x:point.x,y:point.y,touch:false})};
  // The annotation list changes for each geometry preview and confirmed revision.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[interactive,activeViewer.walkthroughId,pageKey,annotations,effectiveSelectedAnnotationIds,canEdit,gesture,editingTextId,pageWidth,pageHeight,selectionFrame,selectedPaintBoundsKey]);
  useSelectedMarkHost(host);
  const hosts=useSelectedMarkHosts(activeViewer.walkthroughId??"",pageKey);
  const importedUnion=selectionUnion(selectedAnnotations.map(annotation=>importedAnnotationSnapBox(paintFrame(annotation))));
  const nativeLayer=selectionFrame?.nativeLayer;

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
    captureTarget?:Element,
  ) {
    if(e.button!==0)return;
    if(mode==="move"&&activeTool==="pan"&&!effectiveSelectedAnnotationIds.has(annotation.id))return;
    if (!canEdit || annotation.style?.locked || importedMarkupKind(annotation.subtype) || unsupportedAppearanceIds.has(annotation.id)) return;
    const hosts=selectedMarkHosts(activeViewer.walkthroughId??"",pageKey);
    if(hosts.reduce((sum,host)=>sum+host.boxes.length,0)>1&&effectiveSelectedAnnotationIds.has(annotation.id)){
      beginSelectedMarkTransform(hosts,e,mode==="move"?"move":mode==="rotate"?"rotate":"resize",({"resize-nw":"tl","resize-n":"mt","resize-ne":"tr","resize-e":"mr","resize-se":"br","resize-s":"mb","resize-sw":"bl","resize-w":"ml"} as Record<string,string>)[mode]);return;
    }
    e.stopPropagation();
    (captureTarget??e.currentTarget).setPointerCapture(e.pointerId);
    const startPoint = localPoint(e);
    const originals=mode === "move" && effectiveSelectedAnnotationIds.has(annotation.id)
      ? annotationsRef.current.filter(candidate=>effectiveSelectedAnnotationIds.has(candidate.id)&&!candidate.hidden&&!importedMarkupKind(candidate.subtype)&&!unsupportedAppearanceIds.has(candidate.id)) : [annotation];
    const ids=new Set(originals.map(candidate=>candidate.id));
    setGesture(true);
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
    setGesture(false);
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
      editEntry.dragged();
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
      onPointerMove={event=>{if(event.target===event.currentTarget)moveDrag(event);}}
      onPointerUp={event=>{if(event.target===event.currentTarget)stopDrag(event);}}
      onPointerCancel={event=>{if(event.target===event.currentTarget)stopDrag(event);}}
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
      onPointerDownCapture={event=>editEntry.pointer(event.pointerType)}
      onDoubleClickCapture={event=>{
        if(!canEdit)return;const element=event.target instanceof Element?event.target.closest<HTMLElement>('[data-pdf-imported-annotation-id]'):null;
        const annotation=annotations.find(a=>a.id===element?.dataset.pdfImportedAnnotationId);
        if(!annotation||annotation.style?.locked||annotation.subtype.toLowerCase()!=='freetext')return;
        event.preventDefault();event.stopPropagation();
        const enter=editEntry.canEditText(annotation.id,effectiveSelectedAnnotationIds.has(annotation.id),activeTool);
        selectImportedAnnotations([annotation.id]);if(enter)setEditingTextId(annotation.id);
      }}
      onContextMenuCapture={event=>{
        if(!interactive)return;
        const element=event.target instanceof Element?event.target.closest<HTMLElement>("[data-pdf-imported-annotation-id]"):null;
        if(!element)return;
        event.preventDefault();event.stopPropagation();
        const id=element.dataset.pdfImportedAnnotationId!;
        const ids=effectiveSelectedAnnotationIds.has(id)?[...effectiveSelectedAnnotationIds]:[id];
        if(!effectiveSelectedAnnotationIds.has(id))selectImportedAnnotations(ids);
        setMenuTarget({pageKey,ids,x:event.clientX,y:event.clientY,touch:false});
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
      <svg viewBox={`0 0 ${pageWidth} ${pageHeight}`} style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",overflow:"visible"}}><SnapGuidesLayer guides={snapGuides} inverseScale={renderInverseScale}/></svg>
      <svg ref={panHitFrameRef} data-pan-imported-annotation-page={pageKey} aria-hidden="true" viewBox={`0 0 ${pageWidth} ${pageHeight}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
      {[...visibleAnnotations].sort((a,b)=>(a.style?.order??annotations.indexOf(a)*1024)-(b.style?.order??annotations.indexOf(b)*1024)).map((annotation) => (
        <PageMarkPortal key={annotation.id} anchorRef={layerRef} id={annotation.id} kind="imported" rank={importedPaintRank(annotation,annotations.indexOf(annotation))}><PdfImportedAnnotationItem
          annotation={annotation}
          hideAppearance={editingTextId===annotation.id&&interactive&&!isReadonly&&selectedAnnotations.length===1&&selectedAnnotations[0]!.id===annotation.id}
          appearance={annotationAppearances.get(annotation.id)??annotationAppearances.get(annotation.copySourceId??"")}
          selected={effectiveSelectedAnnotationIds.has(annotation.id)}
          interactive={
            interactive && !unsupportedAppearanceIds.has(annotation.id)
              && wordMarkupTakesPointer(activeTool, importedMarkupKind(annotation.subtype))
          }
          canTransform={canEdit && !importedMarkupKind(annotation.subtype) && !unsupportedAppearanceIds.has(annotation.id)}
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
        /></PageMarkPortal>
      ))}
      {!nativeLayer&&canEdit&&importedUnion?<svg data-pdf-imported-annotation-selection-box viewBox={`0 0 ${pageWidth} ${pageHeight}`} style={{position:"absolute",inset:0,width:"100%",height:"100%",overflow:"visible",pointerEvents:"none"}} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}>
        <SVGSelectionOverlay padding={0} hostHandleAttributes={handle=>handle==="mtr"?{"data-pdf-imported-annotation-rotation-handle":""}:{"data-pdf-imported-annotation-handle":({tl:"resize-nw",mt:"resize-n",tr:"resize-ne",mr:"resize-e",br:"resize-se",mb:"resize-s",bl:"resize-sw",ml:"resize-w"} as Record<string,string>)[handle]}} bbox={selectedAnnotations.length===1?{...paintFrame(selectedAnnotations[0]!),angle:selectedAnnotations[0]!.rotation}:importedUnion} inverseScale={renderInverseScale} locked={selectedAnnotations.some(annotation=>Boolean(importedMarkupKind(annotation.subtype)))} moveOnly={!canEdit} onHandleDrag={(event,handle)=>{const annotation=selectedAnnotations[0];if(!annotation)return;const mode=({tl:"resize-nw",mt:"resize-n",tr:"resize-ne",mr:"resize-e",br:"resize-se",mb:"resize-s",bl:"resize-sw",ml:"resize-w",mtr:"rotate"} as const)[handle as "tl"];if(selectedAnnotations.length>1)beginSelectedMarkTransform(hosts,event,handle==="mtr"?"rotate":"resize",handle);else if(mode)startDrag(event,annotation,mode);}}/>
      </svg>:null}
      {!nativeLayer&&interactive&&hosts.length?<SelectionQuickBar hosts={hosts} root={selectionFrame?.root??null}/>:null}
      {ownsActiveViewer&&!isReadonly&&activeViewer.walkthroughId&&selectedAnnotations.length===1&&selectedAnnotations[0]!.id===editingTextId&&!selectedAnnotations[0]!.style?.locked?<ImportedFreeTextEditor key={editingTextId} walkthroughId={activeViewer.walkthroughId} annotation={selectedAnnotations[0]!} userScale={userScale} screenScale={renderInverseScale} pageWidth={pageWidth} pageHeight={pageHeight} onClose={()=>setEditingTextId(null)}/>:null}
      {menuTarget?<SelectedMarkMenu hosts={hosts} target={menuTarget} onClose={()=>setMenuTarget(null)}/>:null}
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

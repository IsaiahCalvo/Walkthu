"use client";

import {
  clientPointToLocalFraction,
  screenDeltaToLocal,
  unturnedScreenSize,
  viewRotationOf,
} from "./page-view-rotation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  isWalkthroughPdfAnnotationSelectionPayload,
} from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import { replaceMarkSelection } from "./selection/replace-mark-selection";
import { useSelectionMode } from "./selection/selection-mode";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { importedQuickBarMark, patchImportedPaint } from "./selection/imported-mark-paint";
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
  const dragRef = useRef<{
    id: string;
    mode: ImportedAnnotationDragMode;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startAnnotation: PdfImportedAnnotation;
    previewAnnotation: PdfImportedAnnotation;
  } | null>(null);
  const suppressNextLayerClickRef = useRef(false);
  const [capturedHandle, setCapturedHandle] = useState<ImportedAnnotationDragMode | null>(null);
  const annotationsRef = useRef(annotations);
  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const interactive = ownsActiveViewer && activeTool === "select";
  const safeUserScale = Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  const pageWidth = width / safeUserScale;
  const pageHeight = height / safeUserScale;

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
        if (before.style === after.style && !importedAnnotationGeometryChanged(before, after)) {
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
    if (drag) {
      replaceAnnotation(drag.startAnnotation);
      setCapturedHandle(null);
    }
    dragRef.current = null;
    suppressNextLayerClickRef.current = false;
  }, [canEdit, replaceAnnotation]);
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
  const annotationIdsOnPage = useMemo(
    () => new Set(visibleAnnotations.map((annotation) => annotation.id)),
    [visibleAnnotations],
  );
  const selectedAnnotations = visibleAnnotations.filter((annotation) =>
    effectiveSelectedAnnotationIds.has(annotation.id),
  );
  const { showImportedShape } = useSelectionMode();
  const pickedSubtype = interactive && !isReadonly && selectedAnnotations.length === 1
    ? selectedAnnotations[0]?.subtype.toLowerCase()
    : null;
  const pickedShape = pickedSubtype === "square" ? "shape-rect" : pickedSubtype === "circle" ? "shape-ellipse" : null;
  useLayoutEffect(() => {
    if (!pickedShape) return;
    showImportedShape(pageKey, pickedShape);
    return () => showImportedShape(pageKey, null);
  }, [pageKey, pickedShape, showImportedShape]);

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
      if (ids.length && selectionMode === "replace") {
        replaceMarkSelection(walkthroughId, { importedIds: ids, pageKey, ...rest });
        return;
      }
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
      if (e.key === "Escape") {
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

  // The layer turns with its page, so screen moves map back through the turn.
  function localDelta(e: ReactPointerEvent<Element>) {
    const layer = layerRef.current;
    const rotation = viewRotationOf(layer);
    const rect = layer ? unturnedScreenSize(layer.getBoundingClientRect(), rotation) : null;
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    const drag = dragRef.current;
    const move = screenDeltaToLocal(
      e.clientX - (drag?.startX ?? e.clientX),
      e.clientY - (drag?.startY ?? e.clientY),
      rotation,
    );
    return {
      dx: move.dx / scaleX / safeUserScale,
      dy: move.dy / scaleY / safeUserScale,
    };
  }

  function localPoint(e: ReactPointerEvent<Element>) {
    const layer = layerRef.current;
    if (!layer) return { x: e.clientX / safeUserScale, y: e.clientY / safeUserScale };
    const { u, v } = clientPointToLocalFraction(
      layer.getBoundingClientRect(),
      e.clientX,
      e.clientY,
      viewRotationOf(layer),
    );
    return { x: (u * width) / safeUserScale, y: (v * height) / safeUserScale };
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
    dragRef.current = {
      id: annotation.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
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
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 0.5) return;
    setCapturedHandle(drag.mode);
    suppressNextLayerClickRef.current = true;
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      const next = rotatedImportedAnnotation(
        drag.startAnnotation,
        drag.startAngle,
        point,
        pageWidth,
        pageHeight,
        e.shiftKey,
        e.altKey,
      );
      drag.previewAnnotation = next;
      replaceAnnotation(next);
      return;
    }
    const { dx, dy } = localDelta(e);
    const mode = drag.mode;
    const next = (() => {
      if (mode === "move") {
        return movedImportedAnnotation(
          drag.startAnnotation,
          dx,
          dy,
          pageWidth,
          pageHeight,
        );
      }
      return resizedImportedAnnotation(
        mode,
        drag.startAnnotation,
        dx,
        dy,
        pageWidth,
        pageHeight,
      );
    })();
    drag.previewAnnotation = next;
    replaceAnnotation(next);
  }

  function stopDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    setCapturedHandle(null);
    if (e.type === "pointercancel") {
      replaceAnnotation(drag.startAnnotation);
    } else if (
      Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 0.5 &&
      importedAnnotationGeometryChanged(
        drag.startAnnotation,
        drag.previewAnnotation,
      )
    ) {
      void editActions.commitEdit({
        before: drag.startAnnotation,
        after: drag.previewAnnotation,
      });
    } else if (drag.previewAnnotation !== drag.startAnnotation) {
      replaceAnnotation(drag.startAnnotation);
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
      {interactive && !isReadonly && editScope
        ? selectedAnnotations.map((selectedAnnotation) => (
            unsupportedAppearanceIds.has(selectedAnnotation.id) ? null :
            <PdfImportedAnnotationSelectionBox
              key={selectedAnnotation.id}
              selectedAnnotation={selectedAnnotation}
              selectedBox={scaledImportedAnnotationBox(
                selectedAnnotation,
                userScale,
              )}
              mark={importedQuickBarMark(selectedAnnotation,annotationAppearances.get(selectedAnnotation.id)?.originalPaint)}
              onStyle={patch=>{
                const original=annotationAppearances.get(selectedAnnotation.id)?.originalPaint;
                keyboardEditQueueRef.current.push({annotationId:selectedAnnotation.id,apply:annotation=>patchImportedPaint(annotation,original,patch)});
                void drainKeyboardEdits();
              }}
              capturedHandle={capturedHandle ?? undefined}
              showQuickBar={!capturedHandle}
              onDelete={selectedAnnotations.length === 1 ? () => {
                selectImportedAnnotations([]);
                keyboardEditQueueRef.current.push({
                  annotationId: selectedAnnotation.id,
                  apply: (annotation) => ({ ...annotation, hidden: true }),
                });
                void drainKeyboardEdits();
              } : undefined}
              onAngle={rotation => {
                if(!canEdit) return;
                const after = clampImportedAnnotationToPage({...selectedAnnotation,rotation},pageWidth,pageHeight);
                if (!importedAnnotationGeometryChanged(selectedAnnotation,after)) return;
                replaceAnnotation(after);
                void editActions.commitEdit({before:selectedAnnotation,after});
              }}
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

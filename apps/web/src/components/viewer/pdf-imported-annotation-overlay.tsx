"use client";

import {
  useCallback,
  useEffect,
  useMemo,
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
import {
  ImportedPdfAnnotationLivePaint,
  ImportedPdfAnnotationSourceMask,
  PdfImportedAnnotationItem,
  PdfImportedAnnotationSelectionBox,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  canRepaintImportedAnnotation,
  importedAnnotationAngleForPoint,
  clampImportedAnnotationToPage,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";
import { normalizeImportedPdfAnnotationRotation } from "./pdf-imported-annotation-edits";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";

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

export function PdfImportedAnnotationOverlay({
  walkthroughId,
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  selectedAnnotationId,
  selectedAnnotationIds,
  onSelect,
  onSelectionChange,
  onAnnotationsChange,
  onCommitEdit,
  saveStatus = "idle",
  saveMessage,
  onRetry,
  canRetry = true,
}: {
  walkthroughId?: string;
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  selectedAnnotationId?: string | null;
  selectedAnnotationIds?: ReadonlySet<string>;
  onSelect?: (id: string | null) => void;
  onSelectionChange?: (ids: string[]) => void;
  onAnnotationsChange: (annotations: PdfImportedAnnotation[]) => void;
  onCommitEdit?: (edit: {
    before: PdfImportedAnnotation;
    after: PdfImportedAnnotation;
  }) => void | Promise<boolean>;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  saveMessage?: string | null;
  onRetry?: () => void | Promise<boolean>;
  canRetry?: boolean;
}) {
  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const targetWalkthroughId = walkthroughId ?? activeViewer.walkthroughId;
  const ownsActiveViewer =
    activeViewer.isActive &&
    Boolean(targetWalkthroughId) &&
    activeViewer.walkthroughId === targetWalkthroughId;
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

  const selectionInteractive =
    ownsActiveViewer &&
    !isReadonly &&
    activeTool === "select" &&
    saveStatus !== "saving";
  const canEdit =
    selectionInteractive && Boolean(walkthroughId) && Boolean(onCommitEdit);
  useEffect(() => {
    if (canEdit) return;
    const drag = dragRef.current;
    if (
      drag &&
      annotationGeometryChanged(drag.startAnnotation, drag.previewAnnotation)
    ) {
      onAnnotationsChange(
        annotations.map((annotation) =>
          annotation.id === drag.id ? drag.startAnnotation : annotation,
        ),
      );
    }
    dragRef.current = null;
    suppressNextLayerClickRef.current = false;
  }, [annotations, canEdit, onAnnotationsChange]);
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
  const replacedAnnotations = annotations.filter(
    (annotation) => annotation.hidden || annotationTransformChanged(annotation),
  );
  const repaintedAnnotations = replacedAnnotations.filter(
    (annotation) =>
      !annotation.hidden && canRepaintImportedAnnotation(annotation),
  );
  const safeUserScale =
    Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  const pageWidth = width / safeUserScale;
  const pageHeight = height / safeUserScale;
  const replaceAnnotation = useCallback(
    (id: string, next: PdfImportedAnnotation) => {
      onAnnotationsChange(
        annotations.map((annotation) =>
          annotation.id === id ? next : annotation,
        ),
      );
    },
    [annotations, onAnnotationsChange],
  );

  const setSelectionFromExternal = useCallback(
    (ids: string[]) => {
      if (onSelectionChange) {
        onSelectionChange(ids);
        return;
      }
      onSelect?.(ids[0] ?? null);
    },
    [onSelect, onSelectionChange],
  );

  const selectImportedAnnotations = useCallback(
    (
      ids: string[],
      detail: {
        subtype?: string | null;
        selectionMode?: PdfImportedAnnotationSelectionMode;
      } = {},
    ) => {
      if (!ownsActiveViewer || !targetWalkthroughId) return;
      const { selectionMode = "replace", ...rest } = detail;
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId: targetWalkthroughId,
        annotationIds: ids,
        pageKey,
        ...rest,
        ...(selectionMode === "replace" ? {} : { selectionMode }),
      });
    },
    [ownsActiveViewer, pageKey, targetWalkthroughId],
  );

  useEffect(() => {
    if (!selectionInteractive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        selectImportedAnnotations([]);
        return;
      }
      if (!canEdit) return;
      if (keyboardEventTargetsTextInput(e.target)) return;
      const selected = selectedAnnotations[0];
      if (!selected) return;
      const canTransform = canRepaintImportedAnnotation(selected);
      let next: PdfImportedAnnotation | null = null;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowLeft" && canTransform) {
        next = movedImportedAnnotation(
          selected,
          -step,
          0,
          pageWidth,
          pageHeight,
        );
      } else if (e.key === "ArrowRight" && canTransform) {
        next = movedImportedAnnotation(
          selected,
          step,
          0,
          pageWidth,
          pageHeight,
        );
      } else if (e.key === "ArrowUp" && canTransform) {
        next = movedImportedAnnotation(
          selected,
          0,
          -step,
          pageWidth,
          pageHeight,
        );
      } else if (e.key === "ArrowDown" && canTransform) {
        next = movedImportedAnnotation(
          selected,
          0,
          step,
          pageWidth,
          pageHeight,
        );
      } else if ((e.key === "[" || e.key === "]") && canTransform) {
        const rotationStep = e.shiftKey ? 15 : 1;
        next = clampImportedAnnotationToPage(
          {
            ...selected,
            rotation: normalizeImportedPdfAnnotationRotation(
              selected.rotation +
                (e.key === "[" ? -rotationStep : rotationStep),
            ),
          },
          pageWidth,
          pageHeight,
        );
      } else if (e.key === "Delete" || e.key === "Backspace") {
        next = { ...selected, hidden: true };
      }
      if (!next || !annotationGeometryChanged(selected, next)) return;
      e.preventDefault();
      replaceAnnotation(selected.id, next);
      void onCommitEdit?.({ before: selected, after: next });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canEdit,
    onCommitEdit,
    pageHeight,
    pageWidth,
    replaceAnnotation,
    selectImportedAnnotations,
    selectionInteractive,
    selectedAnnotations,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer || !targetWalkthroughId) return;
    const currentWalkthroughId = targetWalkthroughId;
    return addWalkthroughEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      (e) => {
        const detail = e.detail;
        if (
          !isWalkthroughPdfAnnotationSelectionPayload(detail) ||
          detail.walkthroughId !== currentWalkthroughId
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
    effectiveSelectedAnnotationIds,
    ownsActiveViewer,
    pageKey,
    setSelectionFromExternal,
    targetWalkthroughId,
  ]);

  if (!width || !height || annotations.length === 0) return null;

  function localDelta(e: ReactPointerEvent<Element>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && pageWidth > 0 ? rect.width / pageWidth : 1;
    const scaleY = rect && pageHeight > 0 ? rect.height / pageHeight : 1;
    const drag = dragRef.current;
    return {
      dx: (e.clientX - (drag?.startX ?? e.clientX)) / scaleX,
      dy: (e.clientY - (drag?.startY ?? e.clientY)) / scaleY,
    };
  }

  function localPoint(e: ReactPointerEvent<Element>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && pageWidth > 0 ? rect.width / pageWidth : 1;
    const scaleY = rect && pageHeight > 0 ? rect.height / pageHeight : 1;
    return {
      x: rect ? (e.clientX - rect.left) / scaleX : e.clientX,
      y: rect ? (e.clientY - rect.top) / scaleY : e.clientY,
    };
  }

  function startDrag(
    e: ReactPointerEvent<Element>,
    annotation: PdfImportedAnnotation,
    mode: ImportedAnnotationDragMode,
  ) {
    if (!canEdit || !canRepaintImportedAnnotation(annotation)) return;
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
      selectImportedAnnotations([annotation.id], {
        subtype: annotation.subtype,
      });
    }
  }

  function moveDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    suppressNextLayerClickRef.current = true;
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      const next = rotatedImportedAnnotation(
        drag.startAnnotation,
        drag.startAngle,
        point,
        pageWidth,
        pageHeight,
      );
      drag.previewAnnotation = next;
      replaceAnnotation(drag.id, next);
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
    replaceAnnotation(drag.id, next);
  }

  function stopDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    if (e.type === "pointercancel") {
      replaceAnnotation(drag.id, drag.startAnnotation);
    } else if (
      annotationGeometryChanged(drag.startAnnotation, drag.previewAnnotation)
    ) {
      void onCommitEdit?.({
        before: drag.startAnnotation,
        after: drag.previewAnnotation,
      });
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be gone if the browser canceled the drag.
    }
  }

  return (
    <>
      <div
        data-pdf-imported-annotation-paint-layer
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          overflow: "hidden",
          pointerEvents: "none",
          zIndex: 4,
        }}
      >
        <svg
          width={width}
          height={height}
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        >
          {replacedAnnotations.map((annotation) => (
            <ImportedPdfAnnotationSourceMask
              key={`mask-${annotation.id}`}
              annotation={annotation}
              userScale={safeUserScale}
            />
          ))}
          {repaintedAnnotations.map((annotation) => (
            <ImportedPdfAnnotationLivePaint
              key={`paint-${annotation.id}`}
              annotation={annotation}
              userScale={safeUserScale}
            />
          ))}
        </svg>
      </div>
      <div
        ref={layerRef}
        data-pdf-imported-annotation-layer
        data-pdf-imported-annotation-count={annotations.length}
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
          selectionInteractive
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
          <div key={annotation.id} style={{ display: "contents" }}>
            <PdfImportedAnnotationItem
              annotation={annotation}
              selected={effectiveSelectedAnnotationIds.has(annotation.id)}
              interactive={selectionInteractive}
              canTransform={canEdit && canRepaintImportedAnnotation(annotation)}
              userScale={safeUserScale}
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
          </div>
        ))}
        {canEdit
          ? selectedAnnotations
              .filter(canRepaintImportedAnnotation)
              .map((selectedAnnotation) => (
                <PdfImportedAnnotationSelectionBox
                  key={selectedAnnotation.id}
                  selectedAnnotation={selectedAnnotation}
                  selectedBox={scaledImportedAnnotationBox(
                    selectedAnnotation,
                    safeUserScale,
                  )}
                  startDrag={startDrag}
                  moveDrag={moveDrag}
                  stopDrag={stopDrag}
                />
              ))
          : null}
        {saveMessage && saveStatus !== "idle" ? (
          <div
            role="status"
            aria-live="polite"
            data-pdf-imported-annotation-save-status={saveStatus}
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "5px 8px",
              border: "1px solid rgba(100, 116, 139, 0.45)",
              borderRadius: 6,
              background: "rgba(255, 255, 255, 0.94)",
              color:
                saveStatus === "error" ? "rgb(185, 28, 28)" : "rgb(30, 41, 59)",
              fontSize: 11,
              pointerEvents: "none",
              zIndex: 4,
            }}
          >
            <span>{saveMessage}</span>
            {saveStatus === "error" && onRetry && canRetry && canEdit ? (
              <button
                type="button"
                aria-label="Retry PDF edit"
                onClick={(event) => {
                  event.stopPropagation();
                  void onRetry();
                }}
                style={{
                  border: "1px solid currentColor",
                  borderRadius: 4,
                  padding: "1px 5px",
                  background: "transparent",
                  pointerEvents: "auto",
                }}
              >
                Retry
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

function annotationTransformChanged(
  annotation: PdfImportedAnnotation,
): boolean {
  return (
    annotation.left !== annotation.sourceBox.left ||
    annotation.top !== annotation.sourceBox.top ||
    annotation.width !== annotation.sourceBox.width ||
    annotation.height !== annotation.sourceBox.height ||
    annotation.rotation !== 0
  );
}

function annotationGeometryChanged(
  before: PdfImportedAnnotation,
  after: PdfImportedAnnotation,
): boolean {
  return (
    before.left !== after.left ||
    before.top !== after.top ||
    before.width !== after.width ||
    before.height !== after.height ||
    before.rotation !== after.rotation ||
    Boolean(before.hidden) !== Boolean(after.hidden)
  );
}

function keyboardEventTargetsTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

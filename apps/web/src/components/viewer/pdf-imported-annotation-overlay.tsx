"use client";

import {
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  PdfImportedAnnotationItem,
  PdfImportedAnnotationSelectionBox,
} from "./pdf-imported-annotation-overlay-components";
import {
  importedAnnotationAngleForPoint,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";

export function PdfImportedAnnotationOverlay({
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  selectedAnnotationId,
  onSelect,
  onAnnotationsChange,
}: {
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  selectedAnnotationId: string | null;
  onSelect: (id: string | null) => void;
  onAnnotationsChange: (annotations: PdfImportedAnnotation[]) => void;
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: ImportedAnnotationDragMode;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startAnnotation: PdfImportedAnnotation;
  } | null>(null);
  const suppressNextLayerClickRef = useRef(false);

  const interactive = activeTool === "select";
  const selectedAnnotation =
    annotations.find((annotation) => annotation.id === selectedAnnotationId) ??
    null;

  useEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onSelect(null);
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        annotationIds: [],
      });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactive, onSelect]);

  if (!width || !height || annotations.length === 0) return null;

  function localDelta(e: ReactPointerEvent<HTMLElement>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    const drag = dragRef.current;
    return {
      dx: (e.clientX - (drag?.startX ?? e.clientX)) / scaleX,
      dy: (e.clientY - (drag?.startY ?? e.clientY)) / scaleY,
    };
  }

  function localPoint(e: ReactPointerEvent<HTMLElement>) {
    const rect = layerRef.current?.getBoundingClientRect();
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    return {
      x: rect ? (e.clientX - rect.left) / scaleX : e.clientX,
      y: rect ? (e.clientY - rect.top) / scaleY : e.clientY,
    };
  }

  function updateAnnotation(
    id: string,
    updater: (annotation: PdfImportedAnnotation) => PdfImportedAnnotation,
  ) {
    onAnnotationsChange(
      annotations.map((annotation) =>
        annotation.id === id ? updater(annotation) : annotation,
      ),
    );
  }

  function startDrag(
    e: ReactPointerEvent<HTMLButtonElement>,
    annotation: PdfImportedAnnotation,
    mode: ImportedAnnotationDragMode,
  ) {
    if (!interactive) return;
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
    };
    onSelect(annotation.id);
  }

  function moveDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    suppressNextLayerClickRef.current = true;
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      updateAnnotation(drag.id, () =>
        rotatedImportedAnnotation(drag.startAnnotation, drag.startAngle, point),
      );
      return;
    }
    const { dx, dy } = localDelta(e);
    const mode = drag.mode;
    updateAnnotation(drag.id, () => {
      if (mode === "move") {
        return movedImportedAnnotation(
          drag.startAnnotation,
          dx,
          dy,
          width,
          height,
        );
      }
      return resizedImportedAnnotation(
        mode,
        drag.startAnnotation,
        dx,
        dy,
        width,
        height,
      );
    });
  }

  function stopDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be gone if the browser canceled the drag.
    }
  }

  const selectedBox = selectedAnnotation
    ? scaledImportedAnnotationBox(selectedAnnotation, userScale)
    : null;

  return (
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
        pointerEvents: interactive ? "auto" : "none",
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
              onSelect(null);
              dispatchWalkthroughEvent(
                "walkthrough.pdfAnnotations.selection.changed",
                { annotationIds: [] },
              );
            }
          : undefined
      }
    >
      {annotations.map((annotation) => (
        <PdfImportedAnnotationItem
          key={annotation.id}
          annotation={annotation}
          selected={selectedAnnotationId === annotation.id}
          interactive={interactive}
          userScale={userScale}
          pageKey={pageKey}
          onSelect={onSelect}
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ))}
      {selectedAnnotation && selectedBox && interactive ? (
        <PdfImportedAnnotationSelectionBox
          selectedAnnotation={selectedAnnotation}
          selectedBox={selectedBox}
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ) : null}
    </div>
  );
}

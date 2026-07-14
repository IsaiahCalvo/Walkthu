import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  IMPORTED_ANNOTATION_HANDLE_SIZE,
  importedAnnotationEditSupport,
  scaledImportedAnnotationBox,
  type ImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";
import { PDF_DPI_FACTOR } from "./pdf-render-math";

export type PdfImportedAnnotationSelectionMode = "replace" | "add" | "subtract";

type AnnotationPointerEvent = ReactPointerEvent<Element>;
type AnnotationMouseEvent = ReactMouseEvent<Element>;

type StartDrag = (
  e: AnnotationPointerEvent,
  annotation: PdfImportedAnnotation,
  mode: ImportedAnnotationDragMode,
) => void;

type DragHandler = (e: AnnotationPointerEvent) => void;

const selectionHandles: Array<{
  mode: Exclude<ImportedAnnotationDragMode, "move" | "rotate">;
  cursor: string;
  style: CSSProperties;
}> = [
  {
    mode: "resize-nw",
    cursor: "nwse-resize",
    style: { left: 0, top: 0, transform: "translate(-50%, -50%)" },
  },
  {
    mode: "resize-n",
    cursor: "ns-resize",
    style: { left: "50%", top: 0, transform: "translate(-50%, -50%)" },
  },
  {
    mode: "resize-ne",
    cursor: "nesw-resize",
    style: { right: 0, top: 0, transform: "translate(50%, -50%)" },
  },
  {
    mode: "resize-e",
    cursor: "ew-resize",
    style: { right: 0, top: "50%", transform: "translate(50%, -50%)" },
  },
  {
    mode: "resize-se",
    cursor: "nwse-resize",
    style: { right: 0, bottom: 0, transform: "translate(50%, 50%)" },
  },
  {
    mode: "resize-s",
    cursor: "ns-resize",
    style: { left: "50%", bottom: 0, transform: "translate(-50%, 50%)" },
  },
  {
    mode: "resize-sw",
    cursor: "nesw-resize",
    style: { left: 0, bottom: 0, transform: "translate(-50%, 50%)" },
  },
  {
    mode: "resize-w",
    cursor: "ew-resize",
    style: { left: 0, top: "50%", transform: "translate(-50%, -50%)" },
  },
];

function normalizedCoordinate(value: number, size: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(size) || size <= 0) {
    return "0";
  }
  const normalized = Math.max(0, Math.min(1, value / size));
  return String(Math.round(normalized * 10000) / 10000);
}

function importedAnnotationPointsDataAttribute(
  annotation: PdfImportedAnnotation,
): string | undefined {
  const geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  if (!geometryPaths || geometryPaths.length === 0) return undefined;
  if (annotation.sourceBox.width <= 0 || annotation.sourceBox.height <= 0) {
    return undefined;
  }
  return geometryPaths
    .map((path) =>
      path
        .map(
          (point) =>
            `${normalizedCoordinate(point.x, annotation.sourceBox.width)},${normalizedCoordinate(
              point.y,
              annotation.sourceBox.height,
            )}`,
        )
        .join(" "),
    )
    .join(";");
}

function selectionModeForModifiers(
  event:
    AnnotationPointerEvent | AnnotationMouseEvent | ReactKeyboardEvent<Element>,
  selected: boolean,
): PdfImportedAnnotationSelectionMode {
  if (event.altKey) return "subtract";
  if (event.shiftKey) return selected ? "subtract" : "add";
  return "replace";
}

export function PdfImportedAnnotationItem({
  annotation,
  selected,
  interactive,
  canTransform,
  userScale,
  pageKey,
  onSelect,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  annotation: PdfImportedAnnotation;
  selected: boolean;
  interactive: boolean;
  canTransform: boolean;
  userScale: number;
  pageKey: string;
  onSelect: (
    id: string | null,
    selectionMode?: PdfImportedAnnotationSelectionMode,
  ) => void;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  const support = importedAnnotationEditSupport(annotation.subtype);
  const annotationBox = scaledImportedAnnotationBox(annotation, userScale);
  const inkStrokeWidth = Math.max(annotation.metadata.borderWidth ?? 2, 1);
  const inkPoints = importedAnnotationPointsDataAttribute(annotation);
  const geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  const hasGeometryHitTarget =
    !!geometryPaths?.length && annotation.width > 0 && annotation.height > 0;
  const hitStrokeWidth = Math.max(inkStrokeWidth, 8);

  function selectFromInteraction(
    event:
      | AnnotationPointerEvent
      | AnnotationMouseEvent
      | ReactKeyboardEvent<Element>,
  ) {
    const selectionMode = selectionModeForModifiers(event, selected);
    onSelect(annotation.id, selectionMode);
    console.log("[pdf:annotation:selected]", {
      annotationId: annotation.id,
      pageKey,
      subtype: annotation.subtype,
      selectionMode,
    });
  }

  function onMovePointerDown(e: AnnotationPointerEvent) {
    if (!interactive) return;
    const selectionMode = selectionModeForModifiers(e, selected);
    if (selectionMode !== "replace") {
      e.preventDefault();
      e.stopPropagation();
      onSelect(annotation.id, selectionMode);
      return;
    }
    if (canTransform) startDrag(e, annotation, "move");
  }

  return (
    <div
      style={{
        position: "absolute",
        left: annotationBox.left,
        top: annotationBox.top,
        width: annotationBox.width,
        height: annotationBox.height,
        transform: `rotate(${annotation.rotation}deg)`,
        transformOrigin: "50% 50%",
        pointerEvents: "none",
      }}
    >
      {hasGeometryHitTarget ? (
        <svg
          role="button"
          tabIndex={interactive ? 0 : undefined}
          data-pdf-imported-annotation-id={annotation.id}
          data-pdf-imported-annotation-subtype={annotation.subtype}
          data-pdf-imported-annotation-selected={selected ? "true" : "false"}
          data-pdf-imported-annotation-editable-text={
            support.canEditText ? "true" : "false"
          }
          data-pdf-imported-annotation-points={inkPoints}
          data-pdf-imported-annotation-stroke-width={
            inkPoints ? inkStrokeWidth : undefined
          }
          aria-label={`Select imported PDF annotation: ${annotation.label}`}
          viewBox={`0 0 ${annotation.sourceBox.width} ${annotation.sourceBox.height}`}
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
            pointerEvents: "none",
            cursor: interactive
              ? canTransform
                ? "move"
                : "pointer"
              : "default",
            touchAction: "none",
          }}
          onPointerDown={onMovePointerDown}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onClick={(e) => {
            e.stopPropagation();
            selectFromInteraction(e);
          }}
          onKeyDown={(e) => {
            if (!interactive || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            e.stopPropagation();
            selectFromInteraction(e);
          }}
        >
          <title>{annotation.label}</title>
          {geometryPaths.map((path, index) => (
            <polyline
              key={index}
              data-pdf-imported-annotation-hit-target
              points={path.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke="transparent"
              strokeWidth={hitStrokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              pointerEvents={interactive ? "stroke" : "none"}
            />
          ))}
        </svg>
      ) : (
        <button
          type="button"
          data-pdf-imported-annotation-id={annotation.id}
          data-pdf-imported-annotation-subtype={annotation.subtype}
          data-pdf-imported-annotation-selected={selected ? "true" : "false"}
          data-pdf-imported-annotation-editable-text={
            support.canEditText ? "true" : "false"
          }
          aria-label={`Select imported PDF annotation: ${annotation.label}`}
          title={annotation.label}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            padding: 0,
            border: "0",
            background: "transparent",
            boxSizing: "border-box",
            cursor: interactive
              ? canTransform
                ? "move"
                : "pointer"
              : "default",
            opacity: 1,
            pointerEvents: interactive ? "auto" : "none",
            touchAction: "none",
          }}
          onPointerDown={onMovePointerDown}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onClick={(e) => {
            e.stopPropagation();
            selectFromInteraction(e);
          }}
        />
      )}
    </div>
  );
}

export function ImportedPdfAnnotationSourceMask({
  annotation,
  userScale,
}: {
  annotation: PdfImportedAnnotation;
  userScale: number;
}) {
  const box = scaledImportedAnnotationBox(annotation.sourceBox, userScale);
  const strokeWidth =
    (annotation.metadata.borderWidth ?? 2) * PDF_DPI_FACTOR * userScale;
  const pad = Math.max(3, strokeWidth / 2 + 2);
  return (
    <rect
      data-pdf-imported-annotation-source-mask={annotation.id}
      x={box.left - pad}
      y={box.top - pad}
      width={box.width + pad * 2}
      height={box.height + pad * 2}
      fill="#ffffff"
      pointerEvents="none"
    />
  );
}

export function ImportedPdfAnnotationLivePaint({
  annotation,
  userScale,
}: {
  annotation: PdfImportedAnnotation;
  userScale: number;
}) {
  const box = scaledImportedAnnotationBox(annotation, userScale);
  const centerX = box.left + box.width / 2;
  const centerY = box.top + box.height / 2;
  const paths = annotation.geometryPaths ?? annotation.inkPaths;
  const color = annotation.metadata.color ?? "#b45309";
  const naturalStrokeWidth = Math.max(
    (annotation.metadata.borderWidth ?? 2) * PDF_DPI_FACTOR,
    1,
  );
  const subtype = annotation.subtype.toLowerCase();

  return (
    <g
      data-pdf-imported-annotation-live-paint={annotation.id}
      transform={
        annotation.rotation
          ? `rotate(${annotation.rotation}, ${centerX}, ${centerY})`
          : undefined
      }
      pointerEvents="none"
    >
      {paths?.length ? (
        <svg
          x={box.left}
          y={box.top}
          width={Math.max(box.width, 1)}
          height={Math.max(box.height, 1)}
          viewBox={`0 0 ${annotation.sourceBox.width} ${annotation.sourceBox.height}`}
          preserveAspectRatio="none"
          style={{ overflow: "visible" }}
          pointerEvents="none"
        >
          {paths.map((path, index) =>
            subtype === "polygon" ? (
              <polygon
                key={index}
                points={path.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={naturalStrokeWidth}
                strokeLinejoin="round"
              />
            ) : (
              <polyline
                key={index}
                points={path.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="none"
                stroke={color}
                strokeWidth={naturalStrokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ),
          )}
        </svg>
      ) : subtype === "highlight" ? (
        <rect
          x={box.left}
          y={box.top}
          width={box.width}
          height={box.height}
          fill={annotation.metadata.color ?? "#fde047"}
          fillOpacity={0.35}
        />
      ) : subtype === "circle" ? (
        <ellipse
          cx={centerX}
          cy={centerY}
          rx={box.width / 2}
          ry={box.height / 2}
          fill="none"
          stroke={color}
          strokeWidth={naturalStrokeWidth * userScale}
        />
      ) : (
        <>
          <rect
            x={box.left}
            y={box.top}
            width={box.width}
            height={box.height}
            fill="none"
            stroke={color}
            strokeWidth={naturalStrokeWidth * userScale}
          />
          {subtype === "freetext" && annotation.contents ? (
            <text
              x={box.left + 3 * userScale}
              y={box.top + 3 * userScale}
              dominantBaseline="hanging"
              fill="#111827"
              fontSize={12 * userScale}
              style={{ userSelect: "none" }}
            >
              {annotation.contents}
            </text>
          ) : null}
        </>
      )}
    </g>
  );
}

export function PdfImportedAnnotationEditPatch({
  annotation,
  userScale,
}: {
  annotation: PdfImportedAnnotation;
  userScale: number;
}) {
  const box = scaledImportedAnnotationBox(annotation, userScale);
  const changed =
    annotation.editRevision > 0 ||
    annotation.hidden === true ||
    annotation.left !== annotation.sourceBox.left ||
    annotation.top !== annotation.sourceBox.top ||
    annotation.width !== annotation.sourceBox.width ||
    annotation.height !== annotation.sourceBox.height ||
    annotation.rotation !== 0;
  if (!changed) return null;

  return (
    <div
      aria-hidden="true"
      data-pdf-imported-annotation-edit-patch
      data-pdf-imported-annotation-hidden={annotation.hidden ? "true" : "false"}
      style={{
        position: "absolute",
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        border: annotation.hidden
          ? "1.5px dashed rgba(220, 38, 38, 0.92)"
          : "1.5px dashed rgba(37, 99, 235, 0.78)",
        boxSizing: "border-box",
        pointerEvents: "none",
        transform: `rotate(${annotation.rotation}deg)`,
        transformOrigin: "50% 50%",
        zIndex: 1,
      }}
    >
      <span
        style={{
          position: "absolute",
          left: 0,
          top: -19,
          color: annotation.hidden ? "rgb(185, 28, 28)" : "rgb(29, 78, 216)",
          fontSize: 10,
          lineHeight: "14px",
          fontWeight: 600,
          whiteSpace: "nowrap",
        }}
      >
        {annotation.hidden ? "Hidden PDF annotation" : "Edited PDF annotation"}
      </span>
    </div>
  );
}

export function PdfImportedAnnotationSelectionBox({
  selectedAnnotation,
  selectedBox,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  selectedAnnotation: PdfImportedAnnotation;
  selectedBox: ImportedAnnotationBox;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  return (
    <div
      data-pdf-imported-annotation-selection-box
      style={{
        position: "absolute",
        left: selectedBox.left,
        top: selectedBox.top,
        width: selectedBox.width,
        height: selectedBox.height,
        border: "1.5px dashed rgba(59, 130, 246, 0.95)",
        background: "transparent",
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: 2,
        transform: `rotate(${selectedAnnotation.rotation}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      {selectionHandles.map((handle) => (
        <button
          key={handle.mode}
          type="button"
          aria-label={`Resize imported PDF annotation ${handle.mode}`}
          data-pdf-imported-annotation-handle={handle.mode}
          style={{
            position: "absolute",
            width: IMPORTED_ANNOTATION_HANDLE_SIZE,
            height: IMPORTED_ANNOTATION_HANDLE_SIZE,
            borderRadius: 999,
            border: "1.5px solid rgba(59, 130, 246, 0.95)",
            background: "#ffffff",
            boxShadow: "0 1px 3px rgba(15, 23, 42, 0.22)",
            cursor: handle.cursor,
            pointerEvents: "auto",
            touchAction: "none",
            ...handle.style,
          }}
          onPointerDown={(e) => startDrag(e, selectedAnnotation, handle.mode)}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
        />
      ))}
      <div
        aria-hidden="true"
        data-pdf-imported-annotation-rotation-stem
        style={{
          position: "absolute",
          left: "50%",
          bottom: -24,
          width: 1,
          height: 18,
          background: "rgba(59, 130, 246, 0.95)",
          transform: "translateX(-50%)",
        }}
      />
      <button
        type="button"
        aria-label="Rotate imported PDF annotation"
        data-pdf-imported-annotation-rotation-handle
        title="Rotate imported PDF annotation"
        style={{
          position: "absolute",
          left: "50%",
          bottom: -34,
          width: 14,
          height: 14,
          borderRadius: 999,
          border: "1.5px solid rgba(59, 130, 246, 0.95)",
          background: "#ffffff",
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.22)",
          cursor: "grab",
          pointerEvents: "auto",
          touchAction: "none",
          transform: "translateX(-50%)",
        }}
        onPointerDown={(e) => startDrag(e, selectedAnnotation, "rotate")}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}

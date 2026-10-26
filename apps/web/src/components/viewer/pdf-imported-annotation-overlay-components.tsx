import {importedPdfPaintOverrides} from "@/lib/imported-pdf-paint-overrides";
import {ShapeStrokeView} from "./stroke-layer/shape-render";
import {importedMarkPaintStroke} from "./selection/imported-mark-paint";
import {useRef} from "react";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { PdfRasterCanvasHost } from "./pdf-raster-canvas";
import {
  IMPORTED_ANNOTATION_HANDLE_SIZE,
  importedAnnotationEditSupport,
  scaledImportedAnnotationBox,
  type ImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";

export type PdfImportedAnnotationSelectionMode =
  | "replace"
  | "add"
  | "subtract";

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
  coordinateWidth: number,
  coordinateHeight: number,
): string | undefined {
  let geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  const fill = annotation.style?.fillColor ?? annotation.metadata.fillColor ?? "none";
  if (!geometryPaths?.length && ["square", "circle"].includes(annotation.subtype.toLowerCase()) &&
      (fill === "none" || fill === "transparent" || annotation.style?.fillOpacity === 0)) {
    geometryPaths = [importedMarkPaintStroke(annotation)!.points.map(point => ({ x:point.xPct*coordinateWidth, y:point.yPct*coordinateHeight }))];
  }
  if (!geometryPaths || geometryPaths.length === 0) return undefined;
  if (coordinateWidth <= 0 || coordinateHeight <= 0) return undefined;
  return geometryPaths
    .map((path) =>
      path
        .map(
          (point) =>
            `${normalizedCoordinate(point.x, coordinateWidth)},${normalizedCoordinate(
              point.y,
              coordinateHeight,
            )}`,
        )
        .join(" "),
    )
    .join(";");
}

function selectionModeForModifiers(
  event:
    | AnnotationPointerEvent
    | AnnotationMouseEvent
    | ReactKeyboardEvent<Element>,
  selected: boolean,
): PdfImportedAnnotationSelectionMode {
  if (event.altKey) return "subtract";
  if (event.shiftKey) return selected ? "subtract" : "add";
  return "replace";
}

export function PdfImportedAnnotationItem({
  annotation,
  hideAppearance=false,
  appearance,
  selected,
  interactive,
  canTransform = interactive,
  userScale,
  pageKey,
  onSelect,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  annotation: PdfImportedAnnotation;
  hideAppearance?:boolean;
  appearance?: PdfImportedAnnotationAppearance;
  selected: boolean;
  interactive: boolean;
  canTransform?: boolean;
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
  const suppressSelectionClickRef=useRef(false);
  const support = importedAnnotationEditSupport(annotation.subtype);
  const annotationBox = scaledImportedAnnotationBox(annotation, userScale);
  const paintBounds=appearance?.paintBounds??annotation.sourceTextFrame?.paintBounds;
  const originalFrame=!appearance?.editKey?annotation.sourceTextFrame:undefined;
  const sourceBox=annotation.sourceBox;
  const inkStrokeWidth = Math.max(annotation.style?.widthPx??annotation.metadata.borderWidth ?? 2, 1);
  const overrides=importedPdfPaintOverrides(annotation.style,annotation.sourceOpacity??(annotation.copyOrigin?null:1));
  const styled=[overrides.fillColor,overrides.fillOpacity,overrides.color,overrides.widthPx,overrides.opacity,overrides.lineStyle].some(value=>value!==undefined);
  const painted=styled&&annotation.subtype.toLowerCase()!=="freetext"?importedMarkPaintStroke(annotation):null;
  const coordinateWidth =
    annotation.sourceBox && annotation.sourceBox.width > 0
      ? annotation.sourceBox.width
      : annotation.width;
  const coordinateHeight =
    annotation.sourceBox && annotation.sourceBox.height > 0
      ? annotation.sourceBox.height
      : annotation.height;
  const inkPoints = importedAnnotationPointsDataAttribute(
    annotation,
    coordinateWidth,
    coordinateHeight,
  );
  const geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  const boxShape = annotation.subtype.toLowerCase() === "square" ? "rect" : annotation.subtype.toLowerCase() === "circle" ? "ellipse" : null;
  const fillColor = annotation.style?.fillColor ?? annotation.metadata.fillColor ?? "none";
  const filled = fillColor !== "none" && fillColor !== "transparent" && (annotation.style?.fillOpacity ?? 1) > 0;
  const hasGeometryHitTarget =
    (!!geometryPaths?.length || boxShape !== null) && coordinateWidth > 0 && coordinateHeight > 0;
  const hitStrokeWidth = Math.max(inkStrokeWidth, 8);

  function selectFromInteraction(
    event:
      | AnnotationPointerEvent
      | AnnotationMouseEvent
      | ReactKeyboardEvent<Element>,
  ) {
    if(event.type==="click" && suppressSelectionClickRef.current){suppressSelectionClickRef.current=false;return;}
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
    suppressSelectionClickRef.current=false;
    const selectionMode = selectionModeForModifiers(e, selected);
    if (selectionMode !== "replace") {
      suppressSelectionClickRef.current=true;
      e.preventDefault();
      e.stopPropagation();
      onSelect(annotation.id, selectionMode);
      return;
    }
    if (!canTransform) return;
    startDrag(e, annotation, "move");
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
      {painted?<svg data-pdf-imported-annotation-styled viewBox={`0 0 ${annotation.width} ${annotation.height}`} style={{position:"absolute",inset:0,width:"100%",height:"100%",overflow:"visible",pointerEvents:"none"}}>
        <ShapeStrokeView stroke={painted} width={annotation.width} height={annotation.height}/>
      </svg>:null}
      {appearance&&!painted&&!hideAppearance ? (
        <PdfRasterCanvasHost
          canvas={appearance.canvas}
          data-pdf-imported-annotation-visual
          data-pdf-imported-annotation-appearance-id={annotation.id}
          data-raster-scale={appearance.rasterScale}
          data-pdf-imported-text-edit={appearance.editKey}
          style={{
            position: "absolute",
            left: `${(paintBounds?.left??0)*100}%`,
            top: `${(paintBounds?.top??0)*100}%`,
            width: `${(paintBounds?.width??1)*100}%`,
            height: `${(paintBounds?.height??1)*100}%`,
            ...(originalFrame&&sourceBox?{left:(annotation.width-sourceBox.width)*userScale/2,top:(annotation.height-sourceBox.height)*userScale/2,width:sourceBox.width*userScale,height:sourceBox.height*userScale,transform:`scale(${annotation.width/originalFrame.width},${annotation.height/originalFrame.height}) rotate(${-originalFrame.rotation}deg)`,transformOrigin:'50% 50%'}:{}),
            pointerEvents: "none",
          }}
        />
      ) : null}
      {appearance?.previewError?<span role="status" style={{position:"absolute",top:"100%",fontSize:11,background:"var(--bg-elev-2)",color:"var(--text-1)"}}>Could not show the text change. Reload to retry.</span>:null}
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
          viewBox={`0 0 ${coordinateWidth} ${coordinateHeight}`}
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
            pointerEvents: "none",
            cursor: canTransform ? "move" : interactive ? "pointer" : "default",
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
          {!appearance&&!painted
            ? (geometryPaths ?? []).map((path, index) => (
                <polyline
                  key={`visual-${index}`}
                  data-pdf-imported-annotation-visual
                  points={path
                    .map((point) => `${point.x},${point.y}`)
                    .join(" ")}
                  fill="none"
                  stroke={annotation.metadata.color ?? "#111827"}
                  strokeWidth={inkStrokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              ))
            : null}
          {boxShape === "rect" ? <rect data-pdf-imported-annotation-hit-target x={0} y={0} width={coordinateWidth} height={coordinateHeight} fill={filled ? "transparent" : "none"} stroke="transparent" strokeWidth={hitStrokeWidth} vectorEffect="non-scaling-stroke" pointerEvents={interactive ? filled ? "all" : "stroke" : "none"} /> : boxShape === "ellipse" ? <ellipse data-pdf-imported-annotation-hit-target cx={coordinateWidth/2} cy={coordinateHeight/2} rx={coordinateWidth/2} ry={coordinateHeight/2} fill={filled ? "transparent" : "none"} stroke="transparent" strokeWidth={hitStrokeWidth} vectorEffect="non-scaling-stroke" pointerEvents={interactive ? filled ? "all" : "stroke" : "none"} /> : null}
          {(geometryPaths ?? []).map((path, index) => (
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
            left: `${(paintBounds?.left??0)*100}%`,
            top: `${(paintBounds?.top??0)*100}%`,
            width: `${(paintBounds?.width??1)*100}%`,
            height: `${(paintBounds?.height??1)*100}%`,
            padding: 0,
            border: "0",
            background: "transparent",
            boxSizing: "border-box",
            cursor: canTransform ? "move" : interactive ? "pointer" : "default",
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

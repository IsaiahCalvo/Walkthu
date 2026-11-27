import { useLayoutEffect, useRef, useState } from "react";
import { viewRotationOf, unturnedScreenSize } from "./page-view-rotation";
import {
  RotateGlyph,
  rotateHandleStyle,
  rotateHandleVisualStyle,
  HANDLE_RING,
  HANDLE_RING_WIDTH_PX,
  SELECTION_ROTATE_OFFSET_PX,
} from "./selection/selection-handle-look";
import { handleHitPadSidePx } from "./selection/selection-handle-hit-pad";
import { importedDashArray, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { hasImportedPaint, importedPaintPaths, resolveImportedPaint, supportsImportedPaint } from "./selection/imported-mark-paint";
import { SelectionQuickBar, type QuickBarMark, type QuickBarStylePatch } from "./selection/selection-quick-bar";
import { RotationHandle } from "./selection/rotation-handle";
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
  geometryPaths: PdfImportedAnnotation["geometryPaths"],
  coordinateWidth: number,
  coordinateHeight: number,
): string | undefined {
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
  const support = importedAnnotationEditSupport(annotation.subtype);
  const annotationBox = scaledImportedAnnotationBox(annotation, userScale);
  const paint = supportsImportedPaint(annotation) && hasImportedPaint(annotation.style)
    ? resolveImportedPaint(annotation, appearance?.originalPaint) : null;
  const styled = paint ? importedPaintPaths(annotation,paint) : null;
  const inkStrokeWidth = styled?.strokeWidth ?? Math.max(annotation.metadata.borderWidth ?? 2, 1);
  const coordinateWidth = styled ? annotation.width :
    annotation.sourceBox && annotation.sourceBox.width > 0
      ? annotation.sourceBox.width
      : annotation.width;
  const coordinateHeight = styled ? annotation.height :
    annotation.sourceBox && annotation.sourceBox.height > 0
      ? annotation.sourceBox.height
      : annotation.height;
  const subtype = annotation.subtype.toLowerCase();
  const filled = paint ? paint.fillColor !== "none" && paint.fillOpacity > 0 : (appearance?.centerPainted ?? annotation.metadata.hasInteriorColor);
  let geometryPaths = styled?.hitPaths ?? annotation.geometryPaths ?? annotation.inkPaths;
  if (!geometryPaths && (subtype === "square" || subtype === "circle")) {
    const w = coordinateWidth, h = coordinateHeight;
    geometryPaths = subtype === "square"
      ? [[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h},{x:0,y:0}]]
      : [Array.from({length:49}, (_,i) => ({x:w*(1+Math.cos(i*Math.PI/24))/2,y:h*(1+Math.sin(i*Math.PI/24))/2}))];
  }
  const inkPoints = importedAnnotationPointsDataAttribute(filled ? undefined : geometryPaths, coordinateWidth, coordinateHeight);
  const hasGeometryHitTarget = geometryPaths && geometryPaths.length > 0 && coordinateWidth > 0 && coordinateHeight > 0;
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
      {appearance && !styled ? (
        <PdfRasterCanvasHost
          copy={Boolean(annotation.copySourceId)}
          canvas={appearance.canvas}
          data-pdf-imported-annotation-visual
          data-pdf-imported-annotation-appearance-id={annotation.id}
          data-raster-scale={appearance.rasterScale}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
          }}
        />
      ) : null}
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
            overflow: styled ? "hidden" : "visible",
            pointerEvents: "none",
            cursor: canTransform ? "grab" : interactive ? "pointer" : "default",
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
          {paint && styled ? (
            <g data-pdf-imported-annotation-styled pointerEvents="none">
              <path d={styled.fill} fill={paint.fillColor} fillOpacity={paint.fillOpacity} stroke="none" />
              <path d={styled.outline} fill="none" stroke={paint.color} strokeOpacity={paint.opacity} strokeWidth={styled.strokeWidth}
                strokeLinecap="round" strokeLinejoin="round" strokeDasharray={importedDashArray(paint.lineStyle, styled.strokeWidth, annotation.metadata.viewportScale).join(" ") || undefined} />
            </g>
          ) : null}
          {styled && filled ? <path data-pdf-imported-annotation-hit-target d={styled.fill} fill="transparent" stroke="none" pointerEvents={interactive ? "fill" : "none"} /> : null}
          {!appearance && !styled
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
              pointerEvents={interactive ? (filled && !styled ? "all" : "stroke") : "none"}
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
            cursor: canTransform ? "grab" : interactive ? "pointer" : "default",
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
  onAngle,
  onDelete,
  onComment,
  onDuplicate,
  onMore,
  mark,
  onStyle,
  showQuickBar = false,
  capturedHandle,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  selectedAnnotation: PdfImportedAnnotation;
  selectedBox: ImportedAnnotationBox;
  onAngle: (degrees:number)=>void;
  onDelete?: () => void;
  onComment?: () => void;
  onDuplicate?: () => void;
  onMore?: (point: {x: number; y: number; touch: boolean}) => void;
  mark?: QuickBarMark<ImportedLineStyle>;
  onStyle?: (patch:QuickBarStylePatch<ImportedLineStyle>)=>void;
  showQuickBar?: boolean;
  capturedHandle?: ImportedAnnotationDragMode;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const openRotationEditor = useRef<(() => void) | null>(null);
  const [inverseScale,setInverseScale] = useState(1);
  useLayoutEffect(() => {
    const layer = ref.current?.parentElement;
    if (!layer) return;
    function measure() {
      if (!layer || !layer.offsetWidth) return;
      const width = unturnedScreenSize(layer.getBoundingClientRect(),viewRotationOf(layer)).width;
      if (width > 0) setInverseScale(layer.offsetWidth / width);
    }
    measure();
    const observer = new MutationObserver(measure);
    for(let owner:HTMLElement | null = layer;owner;owner=owner.parentElement) observer.observe(owner,{attributes:true,attributeFilter:["style"]});
    window.addEventListener("resize",measure);
    return () => {observer.disconnect();window.removeEventListener("resize",measure);};
  },[]);
  const shortEdge = Math.min(selectedBox.width,selectedBox.height)/inverseScale;
  // Keep the element holding pointer capture mounted until the drag ends,
  // even if resizing the mark would normally hide that side or corner.
  const handles = selectionHandles.filter(handle =>
    handle.mode === capturedHandle ||
    (shortEdge < 19 ? handle.mode === "resize-se" : shortEdge < 47 ? handle.mode.length === 9 : true),
  );
  return (
    <div
      ref={ref}
      data-pdf-imported-annotation-selection-box
      onClick={event => event.stopPropagation()}
      style={{
        position: "absolute",
        left: selectedBox.left,
        top: selectedBox.top,
        width: selectedBox.width,
        height: selectedBox.height,
        outline: `${2*inverseScale}px dashed ${HANDLE_RING}`,
        outlineOffset: 2*inverseScale,
        background: "transparent",
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: 2,
        transform: `rotate(${selectedAnnotation.rotation}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      {!mark?.locked && handles.map((handle) => (
        <button
          key={handle.mode}
          type="button"
          aria-label={`Resize imported PDF annotation ${handle.mode}`}
          data-pdf-imported-annotation-handle={handle.mode}
          style={{
            position: "absolute",
            width: handleHitPadSidePx(handle.mode.length === 9 ? 11 : 8) * inverseScale,
            height: handleHitPadSidePx(handle.mode.length === 9 ? 11 : 8) * inverseScale,
            padding: 0,
            display: "grid",
            placeItems: "center",
            border: "none",
            background: "transparent",
            cursor: handle.cursor,
            pointerEvents: "auto",
            touchAction: "none",
            ...handle.style,
          }}
          onPointerDown={(e) => startDrag(e, selectedAnnotation, handle.mode)}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
        >
          <span
            style={{
              width: (handle.mode.length === 9 ? 11 : /[ns]$/.test(handle.mode) ? 28 : 8) * inverseScale,
              height: (handle.mode.length === 9 ? 11 : /[ns]$/.test(handle.mode) ? 8 : 28) * inverseScale,
              boxSizing: "border-box",
              borderRadius: handle.mode.length === 9 ? 999 : 4 * inverseScale,
              border: `${HANDLE_RING_WIDTH_PX * inverseScale}px solid ${HANDLE_RING}`,
              background: "#ffffff",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.22)",
              pointerEvents: "none",
            }}
          />
        </button>
      ))}
      {!mark?.locked && <RotationHandle
        openEditorRef={openRotationEditor}
        angle={selectedAnnotation.rotation}
        onAngle={onAngle}
        aria-label="Rotate imported PDF annotation"
        data-pdf-imported-annotation-rotation-handle
        style={{...rotateHandleStyle({x:selectedBox.width/2,y:-SELECTION_ROTATE_OFFSET_PX*inverseScale},inverseScale),cursor:"grab",pointerEvents:"auto",touchAction:"none"}}
        onPointerDown={(e) => startDrag(e, selectedAnnotation, "rotate")}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        <span style={rotateHandleVisualStyle(inverseScale)}><RotateGlyph /></span>
      </RotationHandle>}
      {(onDelete || onMore) && (
        <SelectionQuickBar frameRef={ref} visible={showQuickBar} mark={mark} onStyle={onStyle}
          onComment={onComment} onDuplicate={onDuplicate} onMore={onMore}
          onRotate={mark?.locked ? undefined : () => openRotationEditor.current?.()} onDelete={onDelete} />
      )}
    </div>
  );
}

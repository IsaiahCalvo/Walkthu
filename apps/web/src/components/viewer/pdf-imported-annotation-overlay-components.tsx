import { GLOW_EXTRA_PX, GLOW_MIN_PX, HOVER_GLOW_COLOR, HOVER_GLOW_OPACITY } from "./selection/mark-hover-glow";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { viewRotationOf, unturnedScreenSize } from "./page-view-rotation";
import { resizeHandleCursor, ROTATE_HANDLE_CURSOR } from "./selection/handle-cursors";
import {
  clampHandleScale,
  cornerHandleStyle,
  edgeHandleStyle,
  LockBadgeOverlay,
  RotateGlyph,
  rotateHandleStyle,
  HANDLE_RING,
  PICK_FRAME_FILL,
} from "./selection/selection-handle-look";
import { DEFAULT_LAYER_ID } from "@/lib/annotation-layers";
import { REDACTION_OUTLINE } from "@/lib/text-markup";
import { ptToPagePx } from "./markup-units";
import { useInputKind } from "@/lib/input-kind";
import { usePhoneLayout } from "@/lib/phone-layout";
import { boxDragMoveKind } from "@/vendor/survey-viewer/src/utils/boxDragMove.js";
import { modifierMoveZone } from "./selection/group-transform";
import type { GripPress } from "./selection/handle-pair";
import { MoveGrip } from "./selection/move-grip";
import { getAdaptiveSelectionHandleSpec } from "./selection/selection-handle-visibility";
import { dashCap } from "@/lib/line-dash";
import { importedDashArray, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { hasImportedPaint, importedPaintPaths, resolveImportedPaint, supportsImportedPaint } from "./selection/imported-mark-paint";
import { SelectionQuickBar, type QuickBarMark, type QuickBarStylePatch } from "./selection/selection-quick-bar";
import type { ColourChangeMeta } from "./markup-style-controls";
import { RotationHandle } from "./selection/rotation-handle";
import { ImportedMarkPointHandles, type MarkPointEdits } from "./imported-mark-point-handles";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import { isWaitingRedaction, type PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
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

/** How far a finger may slip and still have tapped. */
const TAP_SLOP_PX = 10;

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
  washed = false,
  interactive,
  canTransform = interactive,
  panning = false,
  paintedByPage = false,
  userScale,
  pageKey,
  onSelect,
  onDoubleClick,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  annotation: PdfImportedAnnotation;
  appearance?: PdfImportedAnnotationAppearance;
  selected: boolean;
  /** One of several picked marks: Survey's blue wash lies over it. */
  washed?: boolean;
  interactive: boolean;
  canTransform?: boolean;
  /** Under Pan a press moves the page, unless it is on what is picked. */
  panning?: boolean;
  /** The page draws its picture; here it is only picked. */
  paintedByPage?: boolean;
  userScale: number;
  pageKey: string;
  onSelect: (
    id: string | null,
    selectionMode?: PdfImportedAnnotationSelectionMode,
  ) => void;
  onDoubleClick?: (event: AnnotationMouseEvent) => void;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  const support = importedAnnotationEditSupport(annotation.subtype);
  const annotationBox = scaledImportedAnnotationBox(annotation, userScale);
  const paint = supportsImportedPaint(annotation) && hasImportedPaint(annotation.style)
    ? resolveImportedPaint(annotation, appearance?.originalPaint) : null;
  const styled = paint ? importedPaintPaths(annotation,paint) : null;
  const box = /^(square|circle)$/i.test(annotation.subtype);
  const onWords = /^(highlight|underline|strikeout|squiggly)$/i.test(annotation.subtype);
  const closed = box || /^polygon$/i.test(annotation.subtype);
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
  // A box's line lies just inside its edge, and the wash goes over the line.
  const boxed = !styled && box;
  const inset = boxed ? Math.min(inkStrokeWidth, coordinateWidth, coordinateHeight) / 2 : 0;
  const washPaths = !washed ? [] : (geometryPaths ?? []).map((path) => inset === 0 ? path : path.map((point) => ({
    x: inset + (point.x * (coordinateWidth - 2 * inset)) / coordinateWidth,
    y: inset + (point.y * (coordinateHeight - 2 * inset)) / coordinateHeight,
  })));
  const inkPoints = importedAnnotationPointsDataAttribute(filled ? undefined : geometryPaths, coordinateWidth, coordinateHeight);
  const hasGeometryHitTarget = geometryPaths && geometryPaths.length > 0 && coordinateWidth > 0 && coordinateHeight > 0;
  const hitStrokeWidth = Math.max(inkStrokeWidth, 8);
  const tapRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);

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
    if (!interactive || (panning && !selected)) return;
    const selectionMode = selectionModeForModifiers(e, selected);
    if (selectionMode !== "replace") {
      // The click applies the modifier once. Selecting on pointer-down too
      // makes Shift immediately undo its own toggle.
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!canTransform) {
      // The page cancels a finger's click, so a mark that can't move is picked on the lift.
      if (e.pointerType === "touch") tapRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    startDrag(e, annotation, "move");
  }

  function onMovePointerEnd(e: AnnotationPointerEvent) {
    const tap = tapRef.current;
    if (tap?.pointerId === e.pointerId) {
      tapRef.current = null;
      if (e.type === "pointerup" && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= TAP_SLOP_PX) selectFromInteraction(e);
    }
    stopDrag(e);
  }

  function onItemClick(e: AnnotationMouseEvent) {
    e.stopPropagation();
    // Under Pan the page reads the click (use-pan-clicks.ts).
    if (!panning) selectFromInteraction(e);
  }

  // What is picked takes the press; under Pan the page keeps every other one.
  const holdsPress = !panning || selected;

  return (
    <div
      data-mark-layer={DEFAULT_LAYER_ID}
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
      {appearance && !styled && !paintedByPage ? (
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
      {isWaitingRedaction(annotation.subtype) && !paintedByPage ? (
        <div
          data-waiting-redaction
          style={{
            position: "absolute",
            inset: 0,
            boxSizing: "border-box",
            border: `${ptToPagePx(REDACTION_OUTLINE.widthPt) * userScale}px solid ${REDACTION_OUTLINE.color}`,
            pointerEvents: "none",
          }}
        />
      ) : null}
      {hasGeometryHitTarget ? (
        <svg
          role="button"
          tabIndex={interactive ? 0 : undefined}
          data-pdf-imported-annotation-id={annotation.id}
          data-pan-interactive={panning && selected ? "true" : undefined}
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
          data-tip=""
          viewBox={`0 0 ${coordinateWidth} ${coordinateHeight}`}
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            // A box's line lies inside its edge. A line's heads and a cloud's crowns reach past theirs.
            overflow: styled && box ? "hidden" : "visible",
            pointerEvents: "none",
            cursor: canTransform ? "grab" : interactive ? "pointer" : "default",
            // The pick's own frame says where the keyboard is.
            outline: selected ? "none" : undefined,
            touchAction: holdsPress ? "none" : undefined,
          }}
          onPointerDown={onMovePointerDown}
          onPointerMove={moveDrag}
          onPointerUp={onMovePointerEnd}
          onPointerCancel={onMovePointerEnd}
          onClick={onItemClick}
          onDoubleClick={onDoubleClick}
          onKeyDown={(e) => {
            if (!interactive || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            e.stopPropagation();
            selectFromInteraction(e);
          }}
        >
          {paint && styled && !paintedByPage ? (
            <g data-pdf-imported-annotation-styled pointerEvents="none">
              {closed ? <path d={styled.fill} fill={paint.fillColor} fillOpacity={paint.fillOpacity} stroke="none" /> : null}
              <path d={styled.outline} fill="none" stroke={paint.color} strokeOpacity={paint.opacity} strokeWidth={styled.strokeWidth}
                strokeLinecap={dashCap(paint.lineStyle, closed)} strokeLinejoin="round" strokeDasharray={importedDashArray(paint.lineStyle, styled.strokeWidth, annotation.metadata.viewportScale).join(" ") || undefined} />
              {styled.hatch ? <path d={styled.hatch} fill="none" stroke={paint.color} strokeOpacity={paint.opacity} strokeWidth={styled.hatchWidth} /> : null}
              {styled.heads ? <path d={styled.heads} fill="none" stroke={paint.color} strokeOpacity={paint.opacity} strokeWidth={styled.strokeWidth} strokeLinecap="butt" strokeLinejoin="miter" /> : null}
              {styled.solid ? <path d={styled.solid} fill={paint.color} fillOpacity={paint.opacity} stroke="none" /> : null}
            </g>
          ) : null}
          {styled && (filled || onWords) ? <path data-pdf-imported-annotation-hit-target d={onWords ? `M 0,0 H ${coordinateWidth} V ${coordinateHeight} H 0 Z` : styled.fill} fill="transparent" stroke="none" pointerEvents={interactive ? "fill" : "none"} /> : null}
          {!appearance && !styled && !paintedByPage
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
          {washPaths.map((path, index) => (
            <polyline
              key={`wash-${index}`}
              data-pdf-imported-annotation-wash
              points={path.map((point) => `${point.x},${point.y}`).join(" ")}
              fill="none"
              stroke={HOVER_GLOW_COLOR}
              strokeOpacity={HOVER_GLOW_OPACITY}
              strokeWidth={Math.max(GLOW_MIN_PX, inkStrokeWidth + GLOW_EXTRA_PX)}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ))}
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
          data-pan-interactive={panning && selected ? "true" : undefined}
          data-pdf-imported-annotation-subtype={annotation.subtype}
          data-pdf-imported-annotation-selected={selected ? "true" : "false"}
          data-pdf-imported-annotation-editable-text={
            support.canEditText ? "true" : "false"
          }
          aria-label={`Select imported PDF annotation: ${annotation.label}`}
          data-tip=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            padding: 0,
            border: "0",
            background: washed ? `color-mix(in srgb, ${HOVER_GLOW_COLOR} ${HOVER_GLOW_OPACITY * 100}%, transparent)` : "transparent",
            boxSizing: "border-box",
            cursor: canTransform ? "grab" : interactive ? "pointer" : "default",
            // The pick's own frame says where the keyboard is.
            outline: selected ? "none" : undefined,
            opacity: 1,
            pointerEvents: interactive ? "auto" : "none",
            touchAction: holdsPress ? "none" : undefined,
          }}
          onPointerDown={onMovePointerDown}
          onPointerMove={moveDrag}
          onPointerUp={onMovePointerEnd}
          onPointerCancel={onMovePointerEnd}
          onClick={onItemClick}
        />
      )}
    </div>
  );
}

/** Page units per screen pixel, for a child of the mark layer. */
function useLayerScale(child: RefObject<HTMLElement | null>) {
  const [inverseScale, setInverseScale] = useState(1);
  useLayoutEffect(() => {
    const layer = child.current?.parentElement;
    if (!layer) return;
    function measure() {
      if (!layer || !layer.offsetWidth) return;
      const width = unturnedScreenSize(layer.getBoundingClientRect(), viewRotationOf(layer)).width;
      if (width > 0) setInverseScale(layer.offsetWidth / width);
    }
    measure();
    const observer = new MutationObserver(measure);
    for (let owner: HTMLElement | null = layer; owner; owner = owner.parentElement) {
      observer.observe(owner, { attributes: true, attributeFilter: ["style"] });
    }
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [child]);
  return inverseScale;
}

/**
 * A finger's Move grip for the PDF's own picked marks that have no rotate
 * handle, as for your own (move-grip.tsx).
 */
export function PdfImportedAnnotationMoveGrip({
  lead,
  frames,
  userScale,
  hidden,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  /** The picked mark the drag starts from. */
  lead: PdfImportedAnnotation;
  /** The picked marks that can move, each as wide as it looks. */
  frames: readonly PdfImportedAnnotation[];
  userScale: number;
  hidden: boolean;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inverseScale = useLayerScale(ref);
  const phone = usePhoneLayout();
  const finger = boxDragMoveKind(useInputKind()) === "grip";
  const bounds = finger
    ? modifierMoveZone(
        frames.map((annotation) => ({ ...scaledImportedAnnotationBox(annotation, userScale), angle: annotation.rotation })),
        inverseScale,
        { minScreenPx: 0, padScreenPx: 0 },
      )
    : null;
  return (
    // The layer lets presses through; the grip takes its own.
    <div ref={ref} style={{ pointerEvents: "auto" }} onClick={(event) => event.stopPropagation()}>
      {bounds ? (
        <MoveGrip
          bounds={bounds}
          scale={inverseScale}
          handleScale={clampHandleScale(inverseScale)}
          phone={phone}
          hidden={hidden}
          onPointerDown={(event) => {
            if (event.button === 0) startDrag(event, lead, "move");
          }}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
        />
      ) : null}
    </div>
  );
}

export function PdfImportedAnnotationSelectionBox({
  selectedAnnotation,
  selectedBox,
  fixed = false,
  onAngle,
  onDelete,
  pickCount,
  onComment,
  onDuplicate,
  onMore,
  onProperties,
  mark,
  onStyle,
  pointEdits,
  userScale = 1,
  showQuickBar = false,
  capturedHandle,
  movable = false,
  startDrag,
  moveDrag,
  stopDrag,
}: {
  selectedAnnotation: PdfImportedAnnotation;
  selectedBox: ImportedAnnotationBox;
  /** It belongs to the words under it: a frame, and no grabbers. */
  fixed?: boolean;
  onAngle: (degrees:number)=>void;
  onDelete?: () => void;
  /** How many are picked in all, when Nodes are picked with this mark. */
  pickCount?: number;
  onComment?: () => void;
  onDuplicate?: () => void;
  onMore?: (point: {x: number; y: number; touch: boolean}) => void;
  onProperties?: () => void;
  mark?: QuickBarMark<ImportedLineStyle>;
  onStyle?: (patch: QuickBarStylePatch<ImportedLineStyle>, meta?: ColourChangeMeta) => void;
  /** A line, polyline or polygon: dots on its points, and no box to resize or turn. */
  pointEdits?: MarkPointEdits;
  userScale?: number;
  showQuickBar?: boolean;
  capturedHandle?: ImportedAnnotationDragMode | "point";
  /** It can move, so a finger gets a Move grip: beside the rotate handle (KAL-1063). */
  movable?: boolean;
  startDrag: StartDrag;
  moveDrag: DragHandler;
  stopDrag: DragHandler;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inverseScale = useLayerScale(ref);
  const phone = usePhoneLayout();
  const visualScale = clampHandleScale(inverseScale);
  const isCloud = mark?.lineStyle === "cloud";
  // Survey: a box, words and a stamp have grabbers on their own edge and no
  // dashed frame; everything else has the frame 2px clear.
  const flush = !isCloud && /^(square|freetext|stamp)$/i.test(selectedAnnotation.subtype);
  const pad = flush ? 0 : 2 * visualScale;
  // A cloud polygon keeps its frame beside its dots.
  const framed = !flush && (!pointEdits || isCloud);
  const boxed = !fixed && !mark?.locked && !pointEdits;
  const handleSpec = getAdaptiveSelectionHandleSpec({
    bboxWidth: selectedBox.width,
    bboxHeight: selectedBox.height,
    screenToLocalScale: inverseScale,
    padding: pad,
    alwaysAllHandles: isCloud,
    phone,
  });
  const held = Boolean(capturedHandle);
  const modeToKey: Record<Exclude<ImportedAnnotationDragMode, "move" | "rotate">, "tl" | "mt" | "tr" | "mr" | "br" | "mb" | "bl" | "ml"> = {
    "resize-nw": "tl",
    "resize-n": "mt",
    "resize-ne": "tr",
    "resize-e": "mr",
    "resize-se": "br",
    "resize-s": "mb",
    "resize-sw": "bl",
    "resize-w": "ml",
  };
  const visibleSet = new Set(handleSpec.resizeHandles);
  // Keep the element holding pointer capture mounted until the drag ends,
  // even if resizing the mark would normally hide that side or corner.
  const handles = selectionHandles.filter(handle =>
    handle.mode === capturedHandle || visibleSet.has(modeToKey[handle.mode]),
  );
  const edgeAsDot = handleSpec.edgeHandleShape === "dot";
  const frameLeft = -pad;
  const frameTop = -pad;
  const frameRight = selectedBox.width + pad;
  const frameBottom = selectedBox.height + pad;
  const midX = selectedBox.width / 2;
  const midY = selectedBox.height / 2;
  const handlePoints: Record<Exclude<ImportedAnnotationDragMode, "move" | "rotate">, { x: number; y: number }> = {
    "resize-nw": { x: frameLeft, y: frameTop },
    "resize-n": { x: midX, y: frameTop - (edgeAsDot ? handleSpec.edgeDotOutset.y : 0) },
    "resize-ne": { x: frameRight, y: frameTop },
    "resize-e": { x: frameRight + (edgeAsDot ? handleSpec.edgeDotOutset.x : 0), y: midY },
    "resize-se": { x: frameRight + handleSpec.loneOutset, y: frameBottom + handleSpec.loneOutset },
    "resize-s": { x: midX, y: frameBottom + (edgeAsDot ? handleSpec.edgeDotOutset.y : 0) },
    "resize-sw": { x: frameLeft, y: frameBottom },
    "resize-w": { x: frameLeft - (edgeAsDot ? handleSpec.edgeDotOutset.x : 0), y: midY },
  };
  const frameW = selectedBox.width + pad * 2;
  const frameH = selectedBox.height + pad * 2;
  const resizeSpacing = (() => {
    const shortest = Math.min(frameW, frameH);
    if (!(shortest > 0)) return undefined;
    if (handleSpec.resizeHandles.length >= 8) return shortest / 2 / visualScale;
    if (handleSpec.resizeHandles.length >= 2) return shortest / visualScale;
    return undefined;
  })();
  const frameLook = { suite: true, spacingPx: resizeSpacing, phone };
  const finger = boxDragMoveKind(useInputKind()) === "grip";
  const grip: GripPress | null = movable && boxed && finger
    ? {
        onPointerDown: (event) => {
          if (event.button === 0) startDrag(event, selectedAnnotation, "move");
        },
        onPointerMove: moveDrag,
        onPointerUp: stopDrag,
        onPointerCancel: stopDrag,
      }
    : null;
  return (
    <div
      ref={ref}
      data-pdf-imported-annotation-selection-box
      data-selection-locked={mark?.locked ? "" : undefined}
      onClick={event => event.stopPropagation()}
      style={{
        position: "absolute",
        left: selectedBox.left,
        top: selectedBox.top,
        width: selectedBox.width,
        height: selectedBox.height,
        background: "transparent",
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: 2,
        transform: `rotate(${selectedAnnotation.rotation}deg)`,
        transformOrigin: "50% 50%",
      }}
    >
      {/* Survey's 2px blue dashed selection frame (4 4). */}
      <svg
        aria-hidden="true"
        overflow="visible"
        width={frameW}
        height={frameH}
        viewBox={`0 0 ${frameW} ${frameH}`}
        style={{
          position: "absolute",
          left: frameLeft,
          top: frameTop,
          pointerEvents: "none",
          overflow: "visible",
          ...(held ? { opacity: 0 } : null),
        }}
      >
        <rect
          x={0}
          y={0}
          width={frameW}
          height={frameH}
          fill={pointEdits ? "none" : PICK_FRAME_FILL}
          stroke={framed ? HANDLE_RING : "none"}
          strokeWidth={2 * inverseScale}
          strokeDasharray={`${4 * inverseScale} ${4 * inverseScale}`}
        />
      </svg>
      {mark?.locked ? (
        <LockBadgeOverlay x={frameRight} y={frameTop} scale={visualScale} />
      ) : null}
      {pointEdits ? (
        <ImportedMarkPointHandles
          edits={pointEdits}
          markId={selectedAnnotation.id}
          box={selectedBox}
          rotation={selectedAnnotation.rotation}
          userScale={userScale}
          inverseScale={inverseScale}
          dragging={held}
          onPointerMove={moveDrag}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
        />
      ) : null}
      {boxed && handles.map((handle) => {
        const isCorner = handle.mode.length === 9;
        const isHorizontalEdge = !isCorner && /[ns]$/.test(handle.mode);
        const point = handlePoints[handle.mode];
        const cursor = resizeHandleCursor(handle.mode, selectedAnnotation.rotation);
        const style =
          !isCorner && !edgeAsDot
            ? edgeHandleStyle(point, isHorizontalEdge ? "h" : "v", visualScale, cursor, frameLook)
            : cornerHandleStyle(point, visualScale, cursor, frameLook);
        return (
          <button
            key={handle.mode}
            type="button"
            aria-label={`Resize imported PDF annotation ${handle.mode}`}
            data-pdf-imported-annotation-handle={handle.mode}
            data-edge-handle-shape={!isCorner && edgeAsDot ? "dot" : undefined}
            data-suite-handle=""
            // Survey: no words on hover.
            data-tip=""
            className="selection-handle-hit"
            style={{
              ...style,
              pointerEvents: "auto",
              ...(held ? { opacity: 0 } : null),
            }}
            onPointerDown={(e) => startDrag(e, selectedAnnotation, handle.mode)}
            onPointerMove={moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
          />
        );
      })}
      {boxed && <RotationHandle
        angle={selectedAnnotation.rotation}
        onAngle={onAngle}
        aria-label="Rotate imported PDF annotation"
        data-pdf-imported-annotation-rotation-handle
        data-suite-handle=""
        data-tip=""
        className="selection-handle-hit"
        placeKey={[selectedBox.left, selectedBox.top, frameW, frameH, selectedAnnotation.rotation, visualScale, held].join()}
        // KAL-968 (Drawboard): it hangs below the frame.
        frame={{
          top: { x: midX, y: frameTop },
          bottom: { x: midX, y: frameBottom },
          offset: handleSpec.rotationOffset,
          scale: inverseScale,
          handleScale: visualScale,
          phone,
          hidden: held,
          turn: selectedAnnotation.rotation ?? 0,
        }}
        grip={grip}
        styleAt={(point) => ({
          ...rotateHandleStyle(
            point,
            visualScale,
            { suite: true, spacingPx: handleSpec.rotationOffset / visualScale, phone },
          ),
          cursor: ROTATE_HANDLE_CURSOR,
          pointerEvents: "auto",
          touchAction: "none",
          ...(held ? { opacity: 0 } : null),
        })}
        onPointerDown={(e) => startDrag(e, selectedAnnotation, "rotate")}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      ><RotateGlyph angle={selectedAnnotation.rotation ?? 0} /></RotationHandle>}
      {(onDelete || onMore) && (
        <SelectionQuickBar frameRef={ref} visible={showQuickBar} count={pickCount} mark={mark} onStyle={onStyle}
          onComment={onComment} onDuplicate={onDuplicate} onMore={onMore}
          onDelete={onDelete} onProperties={onProperties} />
      )}
    </div>
  );
}

import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  importedAnnotationEditSupport,
  scaledImportedAnnotationBox,
} from "./pdf-imported-annotation-overlay-model";
import { PDF_DPI_FACTOR } from "./pdf-render-math";

export type PdfImportedAnnotationSelectionMode =
  | "replace"
  | "add"
  | "subtract";

type AnnotationPointerEvent = ReactPointerEvent<Element>;
type AnnotationMouseEvent = ReactMouseEvent<Element>;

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
  // Paths are captured at load time, so normalize against the SOURCE box —
  // the marquee maps these fractions onto the element's live screen rect.
  const { width, height } = annotation.sourceBox;
  if (width <= 0 || height <= 0) return undefined;
  return geometryPaths
    .map((path) =>
      path
        .map(
          (point) =>
            `${normalizedCoordinate(point.x, width)},${normalizedCoordinate(
              point.y,
              height,
            )}`,
        )
        .join(" "),
    )
    .join(";");
}

export function selectionModeForModifiers(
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
  selected,
  interactive,
  canEdit,
  userScale,
  pageKey,
  onSelect,
  onPointerDownItem,
  onItemClick,
}: {
  annotation: PdfImportedAnnotation;
  selected: boolean;
  interactive: boolean;
  canEdit: boolean;
  userScale: number;
  pageKey: string;
  onSelect: (
    id: string | null,
    selectionMode?: PdfImportedAnnotationSelectionMode,
  ) => void;
  onPointerDownItem: (
    e: AnnotationPointerEvent,
    annotation: PdfImportedAnnotation,
    selected: boolean,
  ) => void;
  /** Returns true when the click was consumed (post-drag suppression). */
  onItemClick: () => boolean;
}) {
  const support = importedAnnotationEditSupport(annotation.subtype);
  const annotationBox = scaledImportedAnnotationBox(annotation, userScale);
  const inkStrokeWidth = Math.max(annotation.metadata.borderWidth ?? 2, 1);
  const inkPoints = importedAnnotationPointsDataAttribute(annotation);
  const geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  const hasGeometryHitTarget =
    !!geometryPaths?.length &&
    annotation.sourceBox.width > 0 &&
    annotation.sourceBox.height > 0;
  const hitStrokeWidth = Math.max(inkStrokeWidth, 8);
  const cursor = interactive ? (canEdit ? "move" : "pointer") : "default";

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

  function handleClick(e: AnnotationMouseEvent) {
    e.stopPropagation();
    if (onItemClick()) return;
    selectFromInteraction(e);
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
            cursor,
            touchAction: "none",
          }}
          onPointerDown={(e) => onPointerDownItem(e, annotation, selected)}
          onClick={handleClick}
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
            cursor,
            opacity: 1,
            pointerEvents: interactive ? "auto" : "none",
            touchAction: "none",
          }}
          onPointerDown={(e) => onPointerDownItem(e, annotation, selected)}
          onClick={handleClick}
        />
      )}
    </div>
  );
}

/**
 * White rect covering the annotation's baked raster copy at its ORIGINAL
 * position. Sits below the live SVG repaint, above every raster layer
 * (cheap page canvas z-1, sharp bitmap z-2, detail tiles z-3) but below the
 * stroke layer (z-5), so an edited annotation can never ghost — the stale
 * pixels are fully occluded — while user strokes, search highlights, and
 * pins stay visible on top.
 */
export function ImportedAnnotationMaskRect({
  annotation,
  userScale,
}: {
  annotation: PdfImportedAnnotation;
  userScale: number;
}) {
  const box = scaledImportedAnnotationBox(annotation.sourceBox, userScale);
  // Ink can anti-alias slightly past the annotation rect; pad by the stroke
  // half-width plus a couple of device pixels.
  const strokeWidth =
    (annotation.metadata.borderWidth ?? 2) * PDF_DPI_FACTOR * userScale;
  const pad = Math.max(3, strokeWidth / 2 + 2);
  return (
    <rect
      data-pdf-imported-annotation-mask={annotation.id}
      x={box.left - pad}
      y={box.top - pad}
      width={box.width + pad * 2}
      height={box.height + pad * 2}
      fill="#ffffff"
      pointerEvents="none"
    />
  );
}

/**
 * Live SVG repaint of one imported annotation at its CURRENT geometry.
 * Path-backed subtypes (Ink/Line/Polygon/PolyLine) redraw their real
 * geometry; box subtypes fall back to a faithful-enough primitive (rect,
 * ellipse, translucent highlight fill, FreeText contents).
 */
export function ImportedAnnotationLivePaint({
  annotation,
  userScale,
}: {
  annotation: PdfImportedAnnotation;
  userScale: number;
}) {
  const box = scaledImportedAnnotationBox(annotation, userScale);
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const geometryPaths = annotation.geometryPaths ?? annotation.inkPaths;
  const color = annotation.metadata.color ?? "#b45309";
  // borderWidth is PDF points; paths are css px (viewport at PDF_DPI_FACTOR).
  const naturalStrokeWidth = Math.max(
    (annotation.metadata.borderWidth ?? 2) * PDF_DPI_FACTOR,
    1,
  );
  const subtype = annotation.subtype.toLowerCase();
  const hasPaths =
    !!geometryPaths?.length &&
    annotation.sourceBox.width > 0 &&
    annotation.sourceBox.height > 0;

  return (
    <g
      data-pdf-imported-annotation-live={annotation.id}
      transform={
        annotation.rotation
          ? `rotate(${annotation.rotation}, ${cx}, ${cy})`
          : undefined
      }
      pointerEvents="none"
    >
      {hasPaths ? (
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
          {geometryPaths.map((path, index) =>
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
          cx={cx}
          cy={cy}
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

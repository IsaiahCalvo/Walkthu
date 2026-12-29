import { visibleLineSegments } from "@/lib/markup-geometry/line-curve";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { pathArrowheads, shaftBetweenHeads } from "@/lib/markup-geometry/arrowheads";
import {
  DEFAULT_CLOUD_INTENSITY,
  cloudCommands,
  cloudFillCommands,
  cloudPathData,
  cloudRing,
  isCloudStroke,
} from "@/lib/markup-geometry/cloud";
import { segmentsToSvgPath } from "./stroke-path";

type DecorStroke = Pick<
  AnnotationStroke,
  "lineStyle" | "shape" | "geometry" | "widthPx" | "color" | "opacity"
>;

// Saved strokes are immutable objects, so their cloud is worked out once per
// page size instead of on every pointer frame.
const cloudCache = new WeakMap<object, { key: string; d: string | null }>();

/**
 * SVG path data for a cloud-styled shape, or null when the stroke is not a
 * cloud. `unitScale` is page drawing units per PDF point, so the scallops
 * keep Survey's size on the sheet.
 */
export function cloudSvgPath(
  stroke: DecorStroke,
  pageWidth: number,
  pageHeight: number,
  unitScale: number,
): string | null {
  if (!isCloudStroke(stroke) || stroke.geometry?.type !== "centerline") return null;
  const key = `${pageWidth}:${pageHeight}:${unitScale}`;
  const cached = cloudCache.get(stroke);
  if (cached?.key === key) return cached.d;
  const d = buildCloudSvgPath(stroke, pageWidth, pageHeight, unitScale);
  cloudCache.set(stroke, { key, d });
  return d;
}

function buildCloudSvgPath(
  stroke: DecorStroke & { shape: { kind: "rect" | "ellipse" | "polygon" | "polyline" } },
  pageWidth: number,
  pageHeight: number,
  unitScale: number,
): string | null {
  if (stroke.geometry?.type !== "centerline") return null;
  const ring = stroke.geometry.segments[0];
  if (!ring || pageWidth <= 0 || pageHeight <= 0) return null;
  const commands = cloudCommands(
    stroke.shape.kind,
    cloudRing(ring, stroke.shape).map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
    stroke.shape.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY,
    stroke.widthPx,
    unitScale,
  );
  return commands ? cloudPathData(commands) : null;
}

/** The inside of a filled cloud, as SVG path data, or null. */
export function cloudFillSvgPath(
  stroke: DecorStroke,
  pageWidth: number,
  pageHeight: number,
  unitScale: number,
): string | null {
  if (!isCloudStroke(stroke) || stroke.geometry?.type !== "centerline") return null;
  const fill = stroke.shape.fillColor;
  if (!fill || fill === "none") return null;
  const key = `fill:${pageWidth}:${pageHeight}:${unitScale}`;
  const cached = cloudFillCache.get(stroke);
  if (cached?.key === key) return cached.d;
  const ring = stroke.geometry.segments[0] ?? [];
  const commands = cloudFillCommands(
    stroke.shape.kind,
    ring.map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
    stroke.shape.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY,
    stroke.widthPx,
    unitScale,
  );
  const d = commands ? cloudPathData(commands) : null;
  cloudFillCache.set(stroke, { key, d });
  return d;
}
const cloudFillCache = new WeakMap<object, { key: string; d: string | null }>();

/**
 * Revision-cloud SVG border path for a text box or callout box, matching
 * Survey's textCloudBorder.js (rect stand-in fed to the shared cloud engine).
 */
export function textBoxCloudSvgPath(
  box: { x: number; y: number; w: number; h: number },
  intensity: number | undefined,
  borderWidth: number,
  unitScale: number,
): string | null {
  if (!(box.w > 0) || !(box.h > 0) || !(borderWidth > 0)) return null;
  const ring = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
    { x: box.x, y: box.y },
  ];
  const commands = cloudCommands(
    "rect",
    ring,
    intensity ?? DEFAULT_CLOUD_INTENSITY,
    borderWidth,
    unitScale,
  );
  return commands ? cloudPathData(commands) : null;
}

export function textBoxCloudFillSvgPath(
  box: { x: number; y: number; w: number; h: number },
  intensity: number | undefined,
  borderWidth: number,
  unitScale: number,
): string | null {
  if (!(box.w > 0) || !(box.h > 0) || !(borderWidth > 0)) return null;
  const ring = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
    { x: box.x, y: box.y },
  ];
  const commands = cloudFillCommands(
    "rect",
    ring,
    intensity ?? DEFAULT_CLOUD_INTENSITY,
    borderWidth,
    unitScale,
  );
  return commands ? cloudPathData(commands) : null;
}

/** Fill paint for a closed shape, or none. */
export function shapeFill(stroke: Pick<AnnotationStroke, "shape">) {
  const fill = stroke.shape?.fillColor;
  return fill && fill !== "none"
    ? { fill, fillOpacity: stroke.shape?.fillOpacity ?? 1 }
    : null;
}

/** True when the line or polyline has an ending to draw. */
export function hasArrowheads(stroke: Pick<AnnotationStroke, "shape">) {
  const shape = stroke.shape;
  return Boolean(
    shape &&
      (shape.kind === "line" || shape.kind === "polyline" || shape.kind === "arrow") &&
      ((shape.arrowheadStyle && shape.arrowheadStyle !== "none") ||
        (shape.startArrowheadStyle && shape.startArrowheadStyle !== "none")),
  );
}

/** An open line's own path, stopped short of its heads; null when it has none. */
export function shaftSvgPath(stroke: DecorStroke, pageWidth: number, pageHeight: number): string | null {
  if (!hasArrowheads(stroke) || stroke.geometry?.type !== "centerline" || stroke.lineStyle === "cloud") return null;
  const [shaft, ...rest] = visibleLineSegments(stroke.geometry.segments, stroke.shape?.midpoint);
  if (!shaft) return null;
  const body = shaftBetweenHeads(
    shaft.map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
    stroke.shape?.startArrowheadStyle,
    stroke.shape?.arrowheadStyle,
    stroke.widthPx,
  ).map((point) => ({ xPct: point.x / pageWidth, yPct: point.y / pageHeight }));
  return segmentsToSvgPath(body.length > 1 ? [body, ...rest] : rest, pageWidth, pageHeight);
}

/** The line endings of one stroke, in page drawing units. */
export function ArrowheadMarks({
  stroke,
  pageWidth,
  pageHeight,
  annotationId,
}: {
  stroke: DecorStroke;
  pageWidth: number;
  pageHeight: number;
  annotationId?: string;
}) {
  if (!hasArrowheads(stroke) || stroke.geometry?.type !== "centerline") return null;
  const shaft = visibleLineSegments(stroke.geometry.segments, stroke.shape?.midpoint)[0] ?? [];
  const points = shaft.map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight }));
  const parts = pathArrowheads(
    points,
    stroke.shape?.startArrowheadStyle,
    stroke.shape?.arrowheadStyle,
    stroke.widthPx,
  );
  if (parts.length === 0) return null;
  return (
    <g
      data-arrowheads-for={annotationId}
      stroke={stroke.color}
      strokeOpacity={stroke.opacity}
      strokeWidth={stroke.widthPx}
      strokeLinecap="butt"
      strokeLinejoin="miter"
      style={{ pointerEvents: "none" }}
    >
      {parts.map((part, index) =>
        part.type === "circle" ? (
          <circle
            key={index}
            data-arrowhead="circle"
            cx={part.cx}
            cy={part.cy}
            r={part.r}
            fill="none"
          />
        ) : (
          <path
            key={index}
            data-arrowhead={part.filled ? "filled" : part.closed ? "closed" : "open"}
            d={`M ${part.points.map((point) => `${point.x} ${point.y}`).join(" L ")}${part.closed ? " Z" : ""}`}
            fill={part.filled ? stroke.color : "none"}
            fillOpacity={part.filled ? stroke.opacity : undefined}
            stroke={part.filled ? "none" : undefined}
          />
        ),
      )}
    </g>
  );
}

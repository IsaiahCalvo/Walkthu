import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { pathArrowheads } from "@/lib/markup-geometry/arrowheads";
import {
  DEFAULT_CLOUD_INTENSITY,
  cloudCommands,
  cloudPathData,
  isCloudStroke,
} from "@/lib/markup-geometry/cloud";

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
    ring.map((point) => ({ x: point.xPct * pageWidth, y: point.yPct * pageHeight })),
    stroke.shape.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY,
    stroke.widthPx,
    unitScale,
  );
  return commands ? cloudPathData(commands) : null;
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
  const shaft = stroke.geometry.segments[0] ?? [];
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
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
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
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <path
            key={index}
            data-arrowhead={part.filled ? "filled" : part.closed ? "closed" : "open"}
            d={`M ${part.points.map((point) => `${point.x} ${point.y}`).join(" L ")}${part.closed ? " Z" : ""}`}
            fill={part.filled ? stroke.color : "none"}
            fillOpacity={part.filled ? stroke.opacity : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ),
      )}
    </g>
  );
}

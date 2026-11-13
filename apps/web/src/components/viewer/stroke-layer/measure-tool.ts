import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  formatMeasureArea,
  formatMeasureLength,
  isValidMeasureScale,
  polygonAreaPt,
  polylineLengthPt,
  polylineMidpoint,
  type MeasureKind,
  type MeasureScale,
  type PtPoint,
} from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import type { StrokePoint } from "./stroke-path";

/**
 * Length and Area measure tools. They draw like Polyline and Polygon (click
 * corners, double-click or Enter to finish) and save a line, polyline or
 * polygon carrying { measure: { kind, scale } }, as Survey does. The page
 * size in PDF points comes from the page element, so a length is the same
 * at any zoom and on any screen.
 */
export const MEASURE_TOOL_IDS = ["measure-length", "measure-area"] as const;
export type MeasureToolId = (typeof MEASURE_TOOL_IDS)[number];

/** Fired by the tool dock's Set scale button; open strokes layers listen. */
export const MEASURE_SET_SCALE_EVENT = "walkthru:measure-set-scale";

export type PageSizePt = { width: number; height: number };

export function isMeasureTool(tool: string): tool is MeasureToolId {
  return (MEASURE_TOOL_IDS as readonly string[]).includes(tool);
}

export function measureKindForTool(tool: MeasureToolId): MeasureKind {
  return tool === "measure-area" ? "area" : "length";
}

/** Reads data-page-width-pt / data-page-height-pt from the page wrapper. */
export function readPageSizePt(element: Element | null): PageSizePt | null {
  const page = element?.closest<HTMLElement>("[data-page-key]");
  const width = Number(page?.dataset.pageWidthPt);
  const height = Number(page?.dataset.pageHeightPt);
  return width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height)
    ? { width, height }
    : null;
}

export function toPtPoints(points: ReadonlyArray<StrokePoint>, size: PageSizePt): PtPoint[] {
  return points.map((point) => ({ x: point.xPct * size.width, y: point.yPct * size.height }));
}

function distinctCount(points: ReadonlyArray<StrokePoint>) {
  return new Set(points.map((point) => `${point.xPct}:${point.yPct}`)).size;
}

/** The saved measurement, or null when the drawing is too small to keep. */
export function measurementStroke({
  kind,
  corners,
  scale,
  color,
  widthPx,
  lineStyle = "solid",
}: {
  kind: MeasureKind;
  corners: StrokePoint[];
  scale: MeasureScale;
  color: string;
  widthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted";
}): AnnotationStroke | null {
  if (!isValidMeasureScale(scale)) return null;
  const distinct = distinctCount(corners);
  let points: StrokePoint[];
  let shapeKind: "line" | "polyline" | "polygon";
  if (kind === "area") {
    if (distinct < 3) return null;
    points = [...corners, corners[0]!];
    shapeKind = "polygon";
  } else {
    if (distinct < 2) return null;
    points = corners;
    shapeKind = corners.length === 2 ? "line" : "polyline";
  }
  const stroke = {
    points,
    geometry: { type: "centerline", segments: [points] },
    color,
    opacity: 1,
    widthPx,
    lineStyle,
    shape: { kind: shapeKind },
    measure: { kind, scale: { ...scale } },
  } satisfies AnnotationStroke;
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.value : null;
}

/** Length (or area) in PDF points of the corners as drawn. */
export function measuredValuePt(
  kind: MeasureKind,
  corners: ReadonlyArray<StrokePoint>,
  size: PageSizePt,
) {
  const pts = toPtPoints(corners, size);
  return kind === "area" ? polygonAreaPt(pts) : polylineLengthPt(pts);
}

export function formatMeasurement(kind: MeasureKind, valuePt: number, scale: MeasureScale | undefined) {
  return kind === "area" ? formatMeasureArea(valuePt, scale) : formatMeasureLength(valuePt, scale);
}

export type MeasurementLabel = {
  text: string;
  /** Position as a fraction of the page, like stroke points. */
  xPct: number;
  yPct: number;
  /** Degrees, kept upright (between -90 and 90). */
  angle: number;
};

/**
 * Where and what to write for a measurement: lengths sit halfway along the
 * run, turned with its middle segment; areas sit at the corners' centre.
 */
export function measurementLabel(
  kind: MeasureKind,
  points: ReadonlyArray<StrokePoint>,
  scale: MeasureScale | undefined,
  size: PageSizePt,
): MeasurementLabel | null {
  if (points.length < 2) return null;
  const pts = toPtPoints(points, size);
  if (kind === "area") {
    const ring =
      pts.length > 1 &&
      pts[0]!.x === pts[pts.length - 1]!.x &&
      pts[0]!.y === pts[pts.length - 1]!.y
        ? pts.slice(0, -1)
        : pts;
    if (ring.length < 3) return null;
    const cx = ring.reduce((sum, point) => sum + point.x, 0) / ring.length;
    const cy = ring.reduce((sum, point) => sum + point.y, 0) / ring.length;
    return {
      text: formatMeasureArea(polygonAreaPt(ring), scale),
      xPct: cx / size.width,
      yPct: cy / size.height,
      angle: 0,
    };
  }
  const mid = polylineMidpoint(pts);
  if (!mid) return null;
  // Turn the label with the segment it sits on.
  const half = polylineLengthPt(pts) / 2;
  let walked = 0;
  let angle = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment > 0 && walked + segment >= half) {
      angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      break;
    }
    walked += segment;
  }
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  return {
    text: formatMeasureLength(polylineLengthPt(pts), scale),
    xPct: mid.x / size.width,
    yPct: mid.y / size.height,
    angle,
  };
}

/** The page's scale: the one on its most recently saved measurement. */
export function pageMeasureScale(annotations: ReadonlyArray<AnnotationRecord>): MeasureScale | null {
  let newest: { at: string; scale: MeasureScale } | null = null;
  for (const annotation of annotations) {
    const scale = annotation.stroke.measure?.scale;
    if (!scale || !isValidMeasureScale(scale)) continue;
    const at = annotation.updated_at ?? "";
    if (!newest || at > newest.at) newest = { at, scale };
  }
  return newest?.scale ?? null;
}

function sameScale(a: MeasureScale | undefined, b: MeasureScale) {
  return Boolean(a && a.ptPerUnit === b.ptPerUnit && a.unit === b.unit && a.label === b.label);
}

/** Every measurement on the page that needs the new scale, re-stamped. */
export function restampMeasurements(
  annotations: ReadonlyArray<AnnotationRecord>,
  scale: MeasureScale,
): Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> {
  const changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> = [];
  for (const annotation of annotations) {
    const measure = annotation.stroke.measure;
    if (!measure || sameScale(measure.scale, scale)) continue;
    if (annotation.id.startsWith("optimistic-")) continue;
    changes.push({
      annotation,
      stroke: {
        ...(annotation.stroke as AnnotationStroke),
        measure: { kind: measure.kind, scale: { ...scale } },
      },
    });
  }
  return changes;
}

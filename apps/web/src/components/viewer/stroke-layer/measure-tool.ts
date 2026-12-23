import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  formatMeasureAngle,
  formatMeasureArea,
  formatMeasureLength,
  isValidMeasureScale,
  measureAngleDegrees,
  measureLabelPt,
  polygonAreaPt,
  polygonPerimeterPt,
  polylineLengthPt,
  type MeasureKind,
  type MeasureScale,
  type PtPoint,
} from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { fillFields } from "./shape-geometry";
import type { StrokePoint } from "./stroke-path";

/**
 * Length, Area, Perimeter, and Angle measure tools, drawn as Survey's: a Length
 * is one line (drag, or two clicks) and an Angle ends on its 3rd click. Area and
 * Perimeter click corners; double-click or Enter ends them. An Area always
 * closes. A Perimeter closes only on its first corner: ended anywhere else it
 * stays open and is saved as a length with several sides. Each saves a line,
 * polyline or polygon carrying { measure: { kind, scale } }.
 */
export const MEASURE_TOOL_IDS = [
  "measure-length",
  "measure-area",
  "measure-perimeter",
  "measure-angle",
] as const;
export type MeasureToolId = (typeof MEASURE_TOOL_IDS)[number];

/** The active page handles the Measure menu’s Page scale command. */
export const MEASURE_SET_SCALE_EVENT = "walkthru:measure-set-scale";

export type PageSizePt = { width: number; height: number };

export function isMeasureTool(tool: string): tool is MeasureToolId {
  return (MEASURE_TOOL_IDS as readonly string[]).includes(tool);
}

export function measureKindForTool(tool: MeasureToolId): MeasureKind {
  if (tool === "measure-area") return "area";
  if (tool === "measure-perimeter") return "perimeter";
  if (tool === "measure-angle") return "angle";
  return "length";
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
  opacity = 1,
  fillColor,
  fillOpacity,
}: {
  kind: MeasureKind;
  corners: StrokePoint[];
  scale?: MeasureScale;
  color: string;
  widthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot";
  /** An area's or a perimeter's border opacity and fill, as Survey's have. */
  opacity?: number;
  fillColor?: string;
  fillOpacity?: number;
}): AnnotationStroke | null {
  if (scale !== undefined && !isValidMeasureScale(scale)) return null;
  const distinct = distinctCount(corners);
  let points: StrokePoint[];
  let shapeKind: "line" | "polyline" | "polygon";
  if (kind === "angle") {
    if (distinct < 3) return null;
    points = corners.slice(0, 3);
    shapeKind = "polyline";
  } else if (kind !== "length") {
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
    opacity: shapeKind === "polygon" ? opacity : 1,
    widthPx,
    lineStyle,
    shape: { kind: shapeKind, ...fillFields(shapeKind, fillColor, fillOpacity) },
    measure: scale ? { kind, scale: { ...scale } } : { kind },
  } satisfies AnnotationStroke;
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.value : null;
}

/** Length (or area, or degrees for angle) in PDF points of the corners as drawn. */
export function measuredValuePt(
  kind: MeasureKind,
  corners: ReadonlyArray<StrokePoint>,
  size: PageSizePt,
) {
  const pts = toPtPoints(corners, size);
  if (kind === "angle") {
    if (pts.length < 3) return 0;
    return measureAngleDegrees(pts[0]!, pts[1]!, pts[2]!) ?? 0;
  }
  if (kind === "area") return polygonAreaPt(pts);
  if (kind === "perimeter") return polygonPerimeterPt(pts);
  return polylineLengthPt(pts);
}

export function formatMeasurement(kind: MeasureKind, valuePt: number, scale: MeasureScale | undefined) {
  if (kind === "angle") return formatMeasureAngle(valuePt);
  return kind === "area" ? formatMeasureArea(valuePt, scale) : formatMeasureLength(valuePt, scale);
}

export type MeasurementLabel = {
  text: string;
  /** Position as a fraction of the page, like stroke points. */
  xPct: number;
  yPct: number;
  /** Degrees, kept upright (between -90 and 90). */
  angle: number;
  /** A run's total sits beside its last side (measure-scale.ts). `extraPct` is of the page's width. */
  above?: { angle: number; extraPct: number };
};

/**
 * Where and what to write for a measurement: a length sits halfway along its
 * line; a run's total beside its last side; areas at the corners' centre.
 */
export function measurementLabel(
  kind: MeasureKind,
  points: ReadonlyArray<StrokePoint>,
  scale: MeasureScale | undefined,
  size: PageSizePt,
): MeasurementLabel | null {
  const label = measureLabelPt(kind, toPtPoints(points, size), scale);
  if (!label) return null;
  return {
    text: label.text,
    xPct: label.x / size.width,
    yPct: label.y / size.height,
    angle: label.angle,
    ...(label.above ? { above: { angle: label.above.angle, extraPct: label.above.extra / size.width } } : {}),
  };
}

/** A page scale set before the first measurement uses the existing DB scale record. */
export function pageScaleStroke(scale: MeasureScale): AnnotationStroke {
  const points = [{ xPct: 0, yPct: 0 }, { xPct: 0, yPct: 0 }];
  return {
    points, geometry: { type: "centerline", segments: [points] },
    color: "#000000", widthPx: 1, opacity: 0, locked: true, pageScale: { ...scale },
  };
}

/** Older sheets keep the page scale on their most recent measurement. */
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

export function sameMeasureScale(a: MeasureScale | undefined, b: MeasureScale) {
  return Boolean(
    a && a.ptPerUnit === b.ptPerUnit && a.unit === b.unit && a.label === b.label &&
    a.display === b.display && a.precision === b.precision,
  );
}

/** Every measurement on the page that needs the new scale, re-stamped. */
export function restampMeasurements(
  annotations: ReadonlyArray<AnnotationRecord>,
  scale: MeasureScale,
): Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> {
  const changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> = [];
  for (const annotation of annotations) {
    const measure = annotation.stroke.measure;
    if (!measure || sameMeasureScale(measure.scale, scale)) continue;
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

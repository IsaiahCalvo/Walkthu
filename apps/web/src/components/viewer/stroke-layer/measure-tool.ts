import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import {
  copyAnnotationMeasure,
  copyMeasureScale,
  isDepthMeasureKind,
  isValidMeasureScale,
  measureAngleDegrees,
  polygonAreaPt,
  polygonPerimeterPt,
  polylineLengthPt,
  type AnnotationMeasure,
  type MeasureKind,
  type MeasureScale,
  type PtPoint,
} from "@/lib/measure/measure-scale";
import { currentMeasure, surveyMeasureMark } from "@/lib/measure/survey-measure";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { convertMeasureDepth } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { SPLINE_STEP, sampleSplinePercent, splineStep } from "./poly-spline";
import { fillFields } from "./shape-geometry";
import { isMarkOnItsWay } from "./stroke-outbox";
import type { StrokePoint } from "./stroke-path";

/**
 * Survey's measure tools. A Length is one line (drag, or two clicks) and an
 * Angle ends on its 3rd click. The others click corners; double-click or Enter
 * ends them. An Area, a Wall area and a Volume always close. A Perimeter closes
 * only on its first corner: ended anywhere else it stays open and is saved as a
 * Polylength. Each saves a line, polyline or polygon carrying
 * { measure: { kind, scale } }, and a Wall area or a Volume its depth.
 */
export const MEASURE_TOOL_IDS = [
  "measure-length",
  "measure-polylength",
  "measure-perimeter",
  "measure-area",
  "measure-wall-area",
  "measure-volume",
  "measure-angle",
] as const;
export type MeasureToolId = (typeof MEASURE_TOOL_IDS)[number];

const KIND_BY_TOOL: Record<MeasureToolId, MeasureKind> = {
  "measure-length": "length",
  "measure-polylength": "polylength",
  "measure-perimeter": "perimeter",
  "measure-area": "area",
  "measure-wall-area": "wallArea",
  "measure-volume": "volume",
  "measure-angle": "angle",
};

/** Opens a toolbar group's own row with nothing armed. */
export const OPEN_TOOL_ROW_EVENT = "walkthru:open-tool-row";
export function openToolRow(row: "measure" | "insert") {
  window.dispatchEvent(new CustomEvent(OPEN_TOOL_ROW_EVENT, { detail: { row } }));
}

/** The active page handles the Measure menu’s Page scale command. */
export const MEASURE_SET_SCALE_EVENT = "walkthru:measure-set-scale";

export type PageSizePt = { width: number; height: number };

export function isMeasureTool(tool: string): tool is MeasureToolId {
  return (MEASURE_TOOL_IDS as readonly string[]).includes(tool);
}

export function measureKindForTool(tool: MeasureToolId): MeasureKind {
  return KIND_BY_TOOL[tool];
}

export function measureToolForKind(kind: MeasureKind): MeasureToolId {
  return MEASURE_TOOL_IDS.find((tool) => KIND_BY_TOOL[tool] === kind)!;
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
  depth,
  color,
  widthPx,
  lineStyle = "solid",
  opacity = 1,
  fillColor,
  fillOpacity,
  curveIn,
}: {
  kind: MeasureKind;
  corners: StrokePoint[];
  scale?: MeasureScale;
  /** A Wall area's height or a Volume's depth, in the scale's unit. */
  depth?: number;
  color: string;
  widthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot";
  /** An area's or a perimeter's border opacity and fill, as Survey's have. */
  opacity?: number;
  fillColor?: string;
  fillOpacity?: number;
  /** A Polylength bends smoothly through its corners; the page in any unit. */
  curveIn?: { width: number; height: number };
}): AnnotationStroke | null {
  if (isDepthMeasureKind(kind) && depth === undefined) return null;
  if (scale !== undefined && !isValidMeasureScale(scale)) return null;
  const distinct = distinctCount(corners);
  let points: StrokePoint[];
  let shapeKind: "line" | "polyline" | "polygon";
  let spline = {};
  if (kind === "angle") {
    if (distinct < 3) return null;
    points = corners.slice(0, 3);
    shapeKind = "polyline";
  } else if (kind === "length" || kind === "polylength") {
    if (distinct < 2) return null;
    shapeKind = kind === "length" ? "line" : "polyline";
    points = kind === "length" ? [corners[0]!, corners[corners.length - 1]!] : corners;
    if (kind === "polylength" && curveIn && distinct >= 3) {
      points = sampleSplinePercent(corners, SPLINE_STEP, curveIn.width, curveIn.height);
      spline = { spline: { step: SPLINE_STEP } };
    }
  } else {
    if (distinct < 3) return null;
    points = [...corners, corners[0]!];
    shapeKind = "polygon";
  }
  const measure: AnnotationMeasure = {
    kind,
    ...(scale ? { scale: copyMeasureScale(scale) } : {}),
    ...(isDepthMeasureKind(kind) ? { depth } : {}),
  };
  const stroke = {
    points,
    geometry: { type: "centerline", segments: [points] },
    color,
    opacity: shapeKind === "polygon" ? opacity : 1,
    widthPx,
    lineStyle,
    shape: { kind: shapeKind, ...spline, ...fillFields(shapeKind, fillColor, fillOpacity) },
    measure: currentMeasure(measure, points.length),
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
  if (kind === "area" || kind === "volume") return polygonAreaPt(pts);
  if (kind === "perimeter" || kind === "wallArea") return polygonPerimeterPt(pts);
  return polylineLengthPt(pts);
}

type MeasuredInk = {
  color: string;
  widthPx: number;
  shape?: { kind?: string; spline?: { step: number } };
  measure?: AnnotationMeasure;
};

/** A saved measurement as Survey's own code reads it, in points. */
export function strokeMeasureMark(
  stroke: MeasuredInk,
  /** The run as shown. */
  points: ReadonlyArray<StrokePoint>,
  size: PageSizePt,
  /** Page px in one point. */
  k: number,
) {
  return stroke.measure
    ? surveyMeasureMark({
        measure: stroke.measure,
        points: toPtPoints(points, size),
        strokeWidthPt: stroke.widthPx / k,
        color: stroke.color,
        splineStep: splineStep(stroke.shape, points.length),
      })
    : null;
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
    const { scale, ownScale } = annotation.stroke.measure ?? {};
    // A measurement on a scale of its own says nothing about the page.
    if (!scale || ownScale || !isValidMeasureScale(scale)) continue;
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

/**
 * Every measurement on the page that needs the new scale, re-stamped. One on a
 * scale of its own keeps it unless `resetOwn`. A wall height or a depth stays
 * the same real size: it is turned into the new scale's unit.
 */
export function restampMeasurements(
  annotations: ReadonlyArray<AnnotationRecord>,
  scale: MeasureScale,
  { resetOwn = false }: { resetOwn?: boolean } = {},
): Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> {
  const changes: Array<{ annotation: AnnotationRecord; stroke: AnnotationStroke }> = [];
  for (const annotation of annotations) {
    const measure = annotation.stroke.measure;
    if (!measure || isMarkOnItsWay(annotation.id)) continue;
    if (measure.ownScale ? !resetOwn : sameMeasureScale(measure.scale, scale)) continue;
    const next = copyAnnotationMeasure({ ...measure, scale });
    delete next.ownScale;
    if (measure.depth !== undefined) next.depth = convertMeasureDepth(measure.depth, measure.scale, scale);
    changes.push({ annotation, stroke: { ...(annotation.stroke as AnnotationStroke), measure: next } });
  }
  return changes;
}

/**
 * A measurement as it lands on a page (a paste, a drag copy, a copy to other
 * pages) reads in that page's scale, as in Survey. The page can take its scale
 * from its newest measurement, so one that kept its old page's scale changed
 * every number there. A mark on a scale of its own keeps it.
 */
export function measureOnLandingScale<T extends { measure?: AnnotationMeasure }>(
  stroke: T,
  scale: MeasureScale | null | undefined,
): T {
  const measure = stroke.measure;
  if (!measure || measure.ownScale || !scale || !isValidMeasureScale(scale)) return stroke;
  const next = copyAnnotationMeasure({ ...measure, scale });
  if (measure.depth !== undefined) next.depth = convertMeasureDepth(measure.depth, measure.scale, scale);
  return { ...stroke, measure: next };
}

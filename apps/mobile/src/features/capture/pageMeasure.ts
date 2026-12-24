import { makeStroke, type MarkPoint, type MarkStroke, type PlanMark } from "./marks";
import { validVertices } from "./vertexPath";
import { isValidAnnotationMeasure, isValidMeasureScale, measureAngleDegrees, polylineLengthPt, scaleFromCalibration,
  type MeasureScale, type MeasureUnit } from "../../../../web/src/lib/measure/measure-scale";
import { currentMeasure, measureReading, surveyMeasureMark } from "../../../../web/src/lib/measure/survey-measure";

export type MeasureKind = "Page scale" | "Length" | "Polylength" | "Angle" | "Perimeter" | "Area";
export type PageScale = { unitsPerWidth: number; unit: MeasureUnit; calibration?: { points: MarkPoint[]; dimension: number } };

// The zoom cancels in height/width. Keeping the known dimension in page
// widths avoids ties to the pixel density or the current zoom.
export function measurePage(kind: MeasureKind, points: MarkPoint[], heightOverWidth: number, unitsPerWidth = 1) {
  if (![heightOverWidth, unitsPerWidth].every(n => n > 0 && Number.isFinite(n))) return null;
  if (kind === "Angle") {
    if (points.length !== 3) return null;
    const [a, vertex, b] = pagePoints(points, { width: 1, height: heightOverWidth });
    return measureAngleDegrees(a!, vertex!, b!);
  }
  const closed = kind === "Perimeter" || kind === "Area";
  if (closed ? points.length < 3 : kind === "Polylength" ? points.length < 2 : points.length !== 2) return null;
  let length = 0, twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    if (!closed && i === points.length - 1) break;
    length += Math.hypot(b.xPct - a.xPct, (b.yPct - a.yPct) * heightOverWidth);
    twiceArea += a.xPct * b.yPct - a.yPct * b.xPct;
  }
  const result = kind === "Area" ? Math.abs(twiceArea) * heightOverWidth * unitsPerWidth ** 2 / 2 : length * unitsPerWidth;
  return Number.isFinite(result) && result > 0 ? result : null;
}

export type PaperSize = { width: number; height: number };

export function paperDimensions(width: unknown, height: unknown): PaperSize | null {
  if (typeof width !== "number" || typeof height !== "number" ||
      !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return { width, height };
}

function pagePoints(points: MarkPoint[], size: PaperSize) {
  return points.map(({ xPct, yPct }) => ({ x: xPct * size.width, y: yPct * size.height }));
}

export function calibratedScale(points: MarkPoint[], size: PaperSize, dimension: number, unit: MeasureUnit) {
  if (points.length !== 2) return null;
  const scale = scaleFromCalibration(polylineLengthPt(pagePoints(points, size)), dimension, unit);
  return isValidMeasureScale(scale) ? scale : null;
}

export function savedPageScale(marks: PlanMark[]) {
  let newest: { at: string; scale: MeasureScale } | undefined;
  for (const mark of marks) {
    if (mark.deleted_at) continue;
    const scale = mark.stroke.pageScale ?? mark.stroke.measure?.scale;
    if (!isValidMeasureScale(scale)) continue;
    const at = mark.updated_at ?? "";
    if (!newest || at >= newest.at) newest = { at, scale };
  }
  return newest?.scale;
}

export function measurementStroke(kind: MeasureKind, points: MarkPoint[], scale?: MeasureScale): MarkStroke | null {
  if (kind === "Angle" || kind === "Polylength") {
    if (!validVertices("polyline", points)) return null;
    if (kind === "Angle" ? measurePage(kind, points, 1) === null : !isValidMeasureScale(scale)) return null;
    const stroke = makeStroke("polyline", points);
    stroke.measure = kind === "Angle" ? { kind: "angle" } : { kind: "polylength", scale };
    return stroke;
  }
  if (kind === "Page scale" || !isValidMeasureScale(scale)) return null;
  const shape = kind === "Length" ? "line" : "polygon";
  if (shape === "line" ? points.length !== 2 || !validVertices("polyline", points) : !validVertices("polygon", points)) return null;
  const stroke = makeStroke(shape, points);
  stroke.measure = currentMeasure(
    { kind: kind === "Length" ? "length" : kind === "Area" ? "area" : "perimeter", scale },
    stroke.points.length,
  );
  return stroke;
}

export function measurementLabel(stroke: MarkStroke, paper: PaperSize) {
  const data = stroke.measure;
  if (!isValidAnnotationMeasure(data, stroke.shape?.kind)) return null;
  const spline = stroke.shape && "spline" in stroke.shape ? (stroke.shape.spline as { step: number }) : undefined;
  const mark = surveyMeasureMark({ measure: data, points: pagePoints(stroke.points, paper), splineStep: spline?.step });
  return mark && measureReading(mark);
}

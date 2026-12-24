import {
  DIMENSION_LEADER_PT,
  type DimensionPoint,
} from "../../vendor/survey-viewer/src/utils/measure/dimensionLine";
import {
  dimensionMarkLayout,
  type DimensionLayout,
} from "../../vendor/survey-viewer/src/utils/measure/dimensionLayout";
import {
  buildMeasureLabel,
  type SurveyMeasureLabel,
  type SurveyMeasureMark,
} from "../../vendor/survey-viewer/src/utils/measure/measureScale";
import {
  measureSegmentCaptions,
  polylengthTotalPlace,
  type SegmentCaption,
} from "../../vendor/survey-viewer/src/utils/measure/segmentCaptions";
import type { AnnotationMeasure } from "./measure-scale";

/**
 * A Walkthru measurement read, laid out and captioned by Survey's own code.
 * Everything is in PDF points, Y down, so the page, the exported PDF and the
 * phone app share it. The phone's bundler doesn't know the web's `@/` paths:
 * keep the imports here relative.
 */
export type MeasureMarkInput = {
  measure: AnnotationMeasure;
  /** The drawn run: a line's two ends, or every corner (a ring may repeat its first). */
  points: ReadonlyArray<DimensionPoint>;
  strokeWidthPt?: number;
  color?: string;
  /** A curved run's samples per clicked side (shape.spline.step). */
  splineStep?: number;
};

const RING_KINDS: readonly string[] = ["area", "perimeter", "wallArea", "volume"];

/**
 * What a measurement saved before Dec 2026 is called now: a Length of several
 * sides is a Polylength, and a straight one draws as a dimension line.
 */
export function currentMeasure(measure: AnnotationMeasure, pointCount: number): AnnotationMeasure {
  if (measure.kind !== "length") return measure;
  if (pointCount > 2) return { ...measure, kind: "polylength" };
  return measure.dim ? measure : { ...measure, dim: { leader: DIMENSION_LEADER_PT } };
}

/** The mark as Survey's measure code takes it, or null when it has no run. */
export function surveyMeasureMark({
  measure: saved,
  points,
  strokeWidthPt = 1,
  color,
  splineStep = 0,
}: MeasureMarkInput): SurveyMeasureMark | null {
  if (points.length < 2) return null;
  const measure = currentMeasure(saved, points.length);
  const look = { left: 0, top: 0, strokeWidth: strokeWidthPt, ...(color ? { stroke: color } : {}) };
  if (measure.kind === "length") {
    const [a, b] = points;
    return { type: "line", ...look, width: 0, height: 0, x1: a!.x, y1: a!.y, x2: b!.x, y2: b!.y, data: { measure } };
  }
  const ring = RING_KINDS.includes(measure.kind);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const closed = ring && points.length > 3 && first.x === last.x && first.y === last.y;
  return {
    type: ring ? "polygon" : "polyline",
    ...look,
    pathOffset: { x: 0, y: 0 },
    points: (closed ? points.slice(0, -1) : points).map(({ x, y }) => ({ x, y })),
    data: { measure, ...(splineStep > 0 ? { spline: { step: splineStep } } : {}) },
  };
}

/** The caption of a measurement and where it goes (a dimension line places its own). */
export function measureReading(mark: SurveyMeasureMark): SurveyMeasureLabel | null {
  const scale = mark.data.measure.scale;
  const label = buildMeasureLabel(mark, scale);
  const total = label ? polylengthTotalPlace(mark, scale) : null;
  return label && total ? { ...label, ...total } : label;
}

/** Each side's own length, on a Polylength or a Perimeter that shows them. */
export function measureSides(mark: SurveyMeasureMark): SegmentCaption[] {
  return measureSegmentCaptions(mark, mark.data.measure.scale);
}

export type MeasureDimensionLayout = DimensionLayout & { geo: NonNullable<DimensionLayout["geo"]> };

/** A straight Length's dimension line, or null for every other measurement. */
export function measureDimension(
  mark: SurveyMeasureMark | null,
  /** Real letter widths, where the caller has them (the PDF). */
  measureText?: (text: string, fontPt: number) => number,
): MeasureDimensionLayout | null {
  if (!mark || mark.data.measure.kind !== "length") return null;
  const { x1, y1, x2, y2 } = mark;
  const layout = dimensionMarkLayout(
    mark,
    { x1: x1!, y1: y1!, x2: x2!, y2: y2! },
    measureText ? { measureText } : {},
  );
  return layout.geo ? { ...layout, geo: layout.geo } : null;
}

/** The plain reading in one line, for lists and facts. */
export function measureReadingText(input: MeasureMarkInput): string | null {
  const mark = surveyMeasureMark(input);
  const label = mark ? buildMeasureLabel(mark, mark.data.measure.scale) : null;
  return label ? label.reading ?? label.text : null;
}

import type { AnnotationMeasure } from "@/lib/measure/measure-scale";
import { getPointOnCurve } from "@/vendor/survey-viewer/src/utils/lineGeometry";

type Spot = { x: number; y: number };

const PARTS = 24;

/**
 * Survey can bend a measured line, and its number is the length of the bend.
 * A measured line here is straight, but a measured polyline isn't: the same
 * bend as short straight parts looks the same and reads the same.
 * `middle` is the spot the bend goes through, in the same units as the ends.
 */
export function bentLineAsPolyline(start: Spot, end: Spot, middle: Spot): Spot[] {
  return Array.from({ length: PARTS + 1 }, (_, at) =>
    at === 0 ? start : at === PARTS ? end : getPointOnCurve(start, end, middle, at / PARTS),
  );
}

/** The measurement of that polyline: its whole length, as the bend's was. */
export function bentLineMeasure({ dim: _dim, ...measure }: AnnotationMeasure): AnnotationMeasure {
  return { ...measure, kind: "polylength" };
}

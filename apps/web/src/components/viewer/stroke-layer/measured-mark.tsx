import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { visibleGeometry, type CanonicalAnnotationStroke } from "./geometry-eraser";
import { MeasureReadings, dimensionDrawing } from "./measure-marks";
import { strokeMeasureMark, type PageSizePt } from "./measure-tool";

type MeasuredStroke = CanonicalAnnotationStroke & Pick<AnnotationStroke, "measure">;

/** A saved measurement as Survey's code reads it, in points; null for any other mark. */
export function savedMeasureMark(stroke: MeasuredStroke, size: PageSizePt, pageWidth: number) {
  if (!stroke.measure || !(pageWidth > 0)) return null;
  const geometry = visibleGeometry(stroke);
  const run = geometry?.type === "centerline" ? geometry.segments[0] : null;
  return run ? strokeMeasureMark(stroke, run, size, pageWidth / size.width) : null;
}

/** A straight Length's dimension line, or null for every other mark. */
export function strokeDimension(stroke: MeasuredStroke, size: PageSizePt | null, pageWidth: number) {
  return size && stroke.measure?.kind === "length"
    ? dimensionDrawing(savedMeasureMark(stroke, size, pageWidth), pageWidth / size.width)
    : null;
}

/** A saved measurement's words, drawn over every mark as in Survey. */
export function MeasuredReadings({
  id,
  stroke,
  size,
  pageWidth,
  screenToLocal,
}: {
  id?: string;
  stroke: MeasuredStroke;
  size: PageSizePt;
  pageWidth: number;
  /** Page px in one screen px. */
  screenToLocal: number;
}) {
  const mark = savedMeasureMark(stroke, size, pageWidth);
  return mark ? (
    <MeasureReadings id={id} mark={mark} size={size} k={pageWidth / size.width} color={stroke.color} screenToLocal={screenToLocal} />
  ) : null;
}

import {
  DIMENSION_CAPTION_PT,
  DIMENSION_EXTENSION_PT,
  dimensionCaptionPt,
  dimensionCaptionWidth,
  dimensionLineGeometry,
  type DimensionGeometry,
} from "@/vendor/survey-viewer/src/utils/measure/dimensionLine.js";
import {
  formatMeasureLength,
  polylineLengthPt,
  type MeasureKind,
  type MeasureScale,
  type PtPoint,
} from "./measure-scale";

/**
 * How a Length is drawn, as Survey draws it: a straight one is a dimension
 * line (thin arrows, its words on the line), and a run of several sides
 * writes each side's own length on that side. All in PDF points, Y down, so
 * the page and the exported PDF share it.
 */
export { DIMENSION_EXTENSION_PT };

/** Survey's line height for a dimension line's words (dimensionLayout.js). */
const CAPTION_LINE_EM = 1.35;

export type DimensionLine = { text: string; fontPt: number; geo: DimensionGeometry };

export function isDimensionLine(kind: MeasureKind | undefined, points: ReadonlyArray<unknown>) {
  return kind === "length" && points.length === 2;
}

export function dimensionLine(
  points: ReadonlyArray<PtPoint>,
  strokeWidthPt: number,
  scale: MeasureScale | undefined,
  /** Real letter widths, where the caller has them (the PDF). */
  measureText?: (text: string, fontPt: number) => number,
): DimensionLine | null {
  const [a, b] = points;
  if (!a || !b) return null;
  const text = formatMeasureLength(polylineLengthPt([a, b]), scale);
  const fontPt = dimensionCaptionPt({ strokeWidth: strokeWidthPt });
  const geo = dimensionLineGeometry(
    { x1: a.x, y1: a.y, x2: b.x, y2: b.y },
    {
      captionWidth: Math.max(dimensionCaptionWidth(text, fontPt), measureText?.(text, fontPt) ?? 0),
      captionHeight: fontPt * CAPTION_LINE_EM,
    },
  );
  return geo ? { text, fontPt, geo } : null;
}

export type SideCaption = { x: number; y: number; angle: number; text: string; fontPt: number };

/** Each side's own length, on the side and never upside down. */
export function sideCaptions(points: ReadonlyArray<PtPoint>, scale: MeasureScale | undefined): SideCaption[] {
  const out: SideCaption[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(length > 1e-6)) continue;
    let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (angle >= 90) angle -= 180;
    else if (angle < -90) angle += 180;
    out.push({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      angle,
      text: formatMeasureLength(length, scale),
      fontPt: DIMENSION_CAPTION_PT,
    });
  }
  return out;
}

/** The centre of a level total set beside the last side, clear of that side's words. */
export function runTotalOffset(
  above: { angle: number; extra: number },
  size: { width: number; height: number },
  gap: number,
): { dx: number; dy: number } {
  const rad = (above.angle * Math.PI) / 180;
  const across = (Math.abs(size.height * Math.cos(rad)) + Math.abs(size.width * Math.sin(rad))) / 2;
  const offset = across + gap + above.extra;
  return { dx: Math.sin(rad) * offset, dy: -Math.cos(rad) * offset };
}

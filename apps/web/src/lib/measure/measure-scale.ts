/**
 * Measure scale math. The number formats and the typed lengths are Survey's
 * own code (vendor/survey-viewer), so a length reads the same in both apps.
 *
 * A scale is { ptPerUnit, unit, label }: how many PDF points (1/72 in on
 * paper) one real unit spans on the sheet. Lengths are worked out in PDF
 * points from the page's real paper size, so zoom and screen size never
 * enter. "Set page scale" adds how to write the numbers (display, precision)
 * and what was typed for a custom scale. Every measurement stores the scale it
 * was drawn with; the page scale is read back from the newest measurement on
 * the page.
 *
 * The phone app imports this file too, and its bundler doesn't know the web's
 * `@/` paths, so what it loads is named by relative path.
 */
import {
  formatMeasureArea as surveyMeasureArea,
  formatMeasureLength as surveyMeasureLength,
  polygonAreaPt as surveyPolygonArea,
} from "../../vendor/survey-viewer/src/utils/measure/measureScale";
import { parseRealLength as surveyRealLength } from "../../vendor/survey-viewer/src/utils/measure/realLength";

export const MEASURE_UNITS = {
  in: { inches: 1, label: "in", area: "sq in" },
  ft: { inches: 12, label: "ft", area: "sq ft" },
  yd: { inches: 36, label: "yd", area: "sq yd" },
  mm: { inches: 1 / 25.4, label: "mm", area: "mm²" },
  cm: { inches: 1 / 2.54, label: "cm", area: "cm²" },
  m: { inches: 1 / 0.0254, label: "m", area: "m²" },
} as const;

export type MeasureUnit = keyof typeof MEASURE_UNITS;
/** How the numbers are written: fractional inches, feet and inches, or decimals of a unit. */
const FRACTION_DISPLAYS = ["infrac", "ftin"] as const;
const DECIMAL_DISPLAYS = ["in", "ft", "yd", "mi", "mm", "cm", "m", "km"] as const;
export type MeasureDisplay = (typeof FRACTION_DISPLAYS)[number] | (typeof DECIMAL_DISPLAYS)[number];
export type PaperUnit = "in" | "mm" | "cm";
export type MeasureScale = {
  ptPerUnit: number;
  unit: MeasureUnit;
  label: string;
  display?: MeasureDisplay;
  /** The inch step's denominator for fractions, else decimal places. */
  precision?: number;
  /** What was typed for a custom scale, so the dialog reopens on it. */
  custom?: { paper: string; paperUnit: PaperUnit; real: string; title?: string };
};
export const MEASURE_KINDS = ["length", "area", "perimeter", "angle"] as const;
export type MeasureKind = (typeof MEASURE_KINDS)[number];
export type AnnotationMeasure = { kind: MeasureKind; scale?: MeasureScale };

export function isMeasureKind(value: unknown): value is MeasureKind {
  return typeof value === "string" && (MEASURE_KINDS as readonly string[]).includes(value);
}

export const PT_PER_INCH = 72;
const MAX_LABEL_LENGTH = 160;

/** Paper inches per one real unit: 1/4" = 1' is 0.25 paper inch per foot. */
export const MEASURE_PRESETS = [
  { id: "1/16", label: '1/16" = 1\'', paperIn: 1 / 16, unit: "ft" },
  { id: "1/8", label: '1/8" = 1\'', paperIn: 1 / 8, unit: "ft" },
  { id: "3/16", label: '3/16" = 1\'', paperIn: 3 / 16, unit: "ft" },
  { id: "1/4", label: '1/4" = 1\'', paperIn: 1 / 4, unit: "ft" },
  { id: "3/8", label: '3/8" = 1\'', paperIn: 3 / 8, unit: "ft" },
  { id: "1/2", label: '1/2" = 1\'', paperIn: 1 / 2, unit: "ft" },
  { id: "3/4", label: '3/4" = 1\'', paperIn: 3 / 4, unit: "ft" },
  { id: "1", label: '1" = 1\'', paperIn: 1, unit: "ft" },
  { id: "1:1", label: "1:1", paperIn: 1, unit: "in" },
  { id: "1:50", label: "1:50", paperIn: (1 / 25.4 / 50) * 1000, unit: "m" },
  { id: "1:100", label: "1:100", paperIn: (1 / 25.4 / 100) * 1000, unit: "m" },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  paperIn: number;
  unit: MeasureUnit;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isMeasureUnit(value: unknown): value is MeasureUnit {
  return typeof value === "string" && Object.hasOwn(MEASURE_UNITS, value);
}

const MAX_TYPED_LENGTH = 60;
const SCALE_KEYS = ["ptPerUnit", "unit", "label", "display", "precision", "custom"];

function isValidScaleFormat({ display, precision, custom }: Record<string, unknown>) {
  if (display === undefined && precision === undefined && custom === undefined) return true;
  const steps: readonly unknown[] = (FRACTION_DISPLAYS as readonly unknown[]).includes(display)
    ? [1, 2, 4, 8, 16]
    : (DECIMAL_DISPLAYS as readonly unknown[]).includes(display)
      ? [0, 1, 2, 3, 4]
      : [];
  if (!steps.includes(precision)) return false;
  if (custom === undefined) return true;
  return (
    isRecord(custom) &&
    ["paper", "paperUnit", "real"].every((key) => Object.hasOwn(custom, key)) &&
    Object.entries(custom).every(
      ([key, value]) =>
        ["paper", "paperUnit", "real", "title"].includes(key) &&
        typeof value === "string" &&
        value.length <= MAX_TYPED_LENGTH,
    ) &&
    ["in", "mm", "cm"].includes(custom.paperUnit as string)
  );
}

/** Mirrors the database check: these keys only, sane values. */
export function isValidMeasureScale(value: unknown): value is MeasureScale {
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => SCALE_KEYS.includes(key)) &&
    typeof value.ptPerUnit === "number" &&
    Number.isFinite(value.ptPerUnit) &&
    value.ptPerUnit > 0 &&
    value.ptPerUnit <= 1e12 &&
    isMeasureUnit(value.unit) &&
    typeof value.label === "string" &&
    value.label.length <= MAX_LABEL_LENGTH &&
    isValidScaleFormat(value)
  );
}

export function copyMeasureScale(scale: MeasureScale): MeasureScale {
  return {
    ptPerUnit: scale.ptPerUnit,
    unit: scale.unit,
    label: scale.label,
    ...(scale.display === undefined ? {} : { display: scale.display, precision: scale.precision }),
    ...(scale.custom === undefined ? {} : { custom: { ...scale.custom } }),
  };
}

export function scaleFromPreset(presetId: string): MeasureScale | null {
  const preset = MEASURE_PRESETS.find((candidate) => candidate.id === presetId);
  if (!preset) return null;
  return {
    ptPerUnit: preset.paperIn * PT_PER_INCH,
    unit: preset.unit,
    label: preset.label,
  };
}

function formatNumber(value: number) {
  return String(Math.round(value * 100) / 100);
}

/** Calibrate: a line `lengthPt` PDF points long is `realLength` units. */
export function scaleFromCalibration(
  lengthPt: number,
  realLength: number,
  unit: MeasureUnit,
): MeasureScale | null {
  if (
    !isMeasureUnit(unit) ||
    !(lengthPt > 0) ||
    !(realLength > 0) ||
    !Number.isFinite(lengthPt) ||
    !Number.isFinite(realLength)
  ) {
    return null;
  }
  return {
    ptPerUnit: lengthPt / realLength,
    unit,
    label: `${formatNumber(realLength)} ${MEASURE_UNITS[unit].label} (calibrated)`,
  };
}

export function formatMeasureLength(lengthPt: number, scale: MeasureScale | undefined) {
  return surveyMeasureLength(lengthPt, isValidMeasureScale(scale) ? scale : undefined);
}

export function formatMeasureArea(areaPt2: number, scale: MeasureScale | undefined) {
  return surveyMeasureArea(areaPt2, isValidMeasureScale(scale) ? scale : undefined);
}

export type PtPoint = { x: number; y: number };

export function polylineLengthPt(points: ReadonlyArray<PtPoint>) {
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) {
    sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  }
  return sum;
}

/** Survey includes the implicit closing edge of a polygon. */
export function polygonPerimeterPt(points: ReadonlyArray<PtPoint>) {
  if (points.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

/** The point halfway along an open run, where its label sits. */
export function polylineMidpoint(points: ReadonlyArray<PtPoint>): PtPoint | null {
  if (points.length === 0) return null;
  const half = polylineLengthPt(points) / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment > 0 && walked + segment >= half) {
      const t = (half - walked) / segment;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    walked += segment;
  }
  return { ...points[0]! };
}

export type MeasureLabelPt = {
  text: string;
  /** Where the label sits, in the points' own space. */
  x: number;
  y: number;
  /** Degrees in a Y-down space, kept upright (between -90 and 90). */
  angle: number;
  /**
   * A run's total stays level and sits beside its last side: that side's
   * angle, and the room its own words take (points).
   */
  above?: { angle: number; extra: number };
};

/** Half of a side's own 9 pt words (Survey's segmentCaptions.js). */
const SIDE_CAPTION_ROOM_PT = 4.5;

/**
 * What to write for a measurement and where, from its points in PDF points
 * (Y-down, as the page is shown): a length sits halfway along its line,
 * turned with it; a run's total sits level beside its last side; an area
 * sits at its corners' centre.
 * Shared by the viewer and the PDF export so both read the same.
 */
export function measureLabelPt(
  kind: MeasureKind,
  pts: ReadonlyArray<PtPoint>,
  scale: MeasureScale | undefined,
): MeasureLabelPt | null {
  if (pts.length < 2) return null;
  if (kind === "angle") {
    if (pts.length < 3) return null;
    const [a, v, b] = pts;
    const degrees = measureAngleDegrees(a!, v!, b!);
    if (degrees === null) return null;
    const pos = angleLabelPosition(a!, v!, b!);
    return { text: formatMeasureAngle(degrees), x: pos.x, y: pos.y, angle: 0 };
  }
  if (kind === "area" || kind === "perimeter") {
    const first = pts[0]!;
    const last = pts[pts.length - 1]!;
    const ring = first.x === last.x && first.y === last.y ? pts.slice(0, -1) : pts;
    if (ring.length < 3) return null;
    const x = ring.reduce((sum, point) => sum + point.x, 0) / ring.length;
    const y = ring.reduce((sum, point) => sum + point.y, 0) / ring.length;
    const text = kind === "area"
      ? formatMeasureArea(polygonAreaPt(ring), scale)
      : formatMeasureLength(polygonPerimeterPt(ring), scale);
    return { text, x, y, angle: 0 };
  }
  if (pts.length > 2) {
    let i = pts.length - 1;
    while (i > 1 && pts[i]!.x === pts[i - 1]!.x && pts[i]!.y === pts[i - 1]!.y) i -= 1;
    const a = pts[i - 1]!;
    const b = pts[i]!;
    let along = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    if (along >= 90) along -= 180;
    else if (along < -90) along += 180;
    return {
      text: formatMeasureLength(polylineLengthPt(pts), scale),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      angle: 0,
      above: { angle: along, extra: SIDE_CAPTION_ROOM_PT },
    };
  }
  const mid = polylineMidpoint(pts);
  if (!mid) return null;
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
  return { text: formatMeasureLength(polylineLengthPt(pts), scale), x: mid.x, y: mid.y, angle };
}

function unitVector(p: PtPoint, from: PtPoint): PtPoint {
  const dx = p.x - from.x;
  const dy = p.y - from.y;
  const len = Math.hypot(dx, dy);
  return len < 1e-9 ? { x: 0, y: 0 } : { x: dx / len, y: dy / len };
}

/**
 * The angle at corner `v` between the arms to `a` and `b`, 0-180 degrees
 * (null when an arm has no length).
 */
export function measureAngleDegrees(a: PtPoint, v: PtPoint, b: PtPoint): number | null {
  const ax = a.x - v.x;
  const ay = a.y - v.y;
  const bx = b.x - v.x;
  const by = b.y - v.y;
  if (Math.hypot(ax, ay) < 1e-9 || Math.hypot(bx, by) < 1e-9) return null;
  const radians = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
  return (radians * 180) / Math.PI;
}

/** An angle as Drawboard writes it: one decimal place and a degree sign. */
export function formatMeasureAngle(degrees: number): string {
  const n = Math.round((Number(degrees) || 0) * 10) / 10;
  return `${n.toFixed(1)}°`;
}

/** Where the angle caption sits: just inside corner `v`, along the line that halves it. */
export function angleLabelPosition(a: PtPoint, v: PtPoint, b: PtPoint): PtPoint {
  const ua = unitVector(a, v);
  const ub = unitVector(b, v);
  let bx = ua.x + ub.x;
  let by = ua.y + ub.y;
  const len = Math.hypot(bx, by);
  if (len < 1e-6) {
    bx = -ua.y;
    by = ua.x;
  } else {
    bx /= len;
    by /= len;
  }
  const reach = Math.min(Math.hypot(a.x - v.x, a.y - v.y), Math.hypot(b.x - v.x, b.y - v.y)) * 0.35;
  return { x: v.x + bx * reach, y: v.y + by * reach };
}

/** Area of a ring; one that crosses itself adds up its loops, as Survey's does. */
export function polygonAreaPt(points: ReadonlyArray<PtPoint>) {
  return surveyPolygonArea(points);
}

/**
 * The typed real length in `unit`, or null. Takes what plans are written
 * in: 20', 20' 6", 20'-6", 20-6 (feet), 12 1/2", 6 m, 450 mm, or a plain
 * number in the picked unit.
 */
export function parseRealLength(input: string, unit: MeasureUnit): number | null {
  return surveyRealLength(input, unit);
}

/** Mirrors the database check for a stroke's `measure` field. */
export function isValidAnnotationMeasure(
  value: unknown,
  shapeKind: string | undefined,
): value is AnnotationMeasure {
  if (!isRecord(value)) return false;
  if (!Object.keys(value).every((key) => key === "kind" || key === "scale")) return false;
  const fits =
    (value.kind === "length" && (shapeKind === "line" || shapeKind === "polyline")) ||
    ((value.kind === "area" || value.kind === "perimeter") && shapeKind === "polygon") ||
    (value.kind === "angle" && shapeKind === "polyline");
  return fits && (value.scale === undefined || isValidMeasureScale(value.scale));
}

/**
 * A scale bar for the page: a round real length (1, 2 or 5 times a power of
 * ten) that lands near `targetPx` screen pixels. `unitsPerPx` is page points
 * in one screen pixel.
 */
export function measureScaleBar(scale: MeasureScale, unitsPerPx = 1, targetPx = 120) {
  if (!isValidMeasureScale(scale)) return null;
  const target = (targetPx * (unitsPerPx > 0 ? unitsPerPx : 1)) / scale.ptPerUnit;
  const power = 10 ** Math.floor(Math.log10(target));
  let step = power;
  for (const times of [1, 2, 5, 10]) if (times * power <= target) step = times * power;
  const real = Number(step.toPrecision(6));
  const text = scale.unit === "ft" && real >= 1 ? `${real}'` : `${real} ${MEASURE_UNITS[scale.unit].label}`;
  return { real, lengthPt: real * scale.ptPerUnit, text };
}

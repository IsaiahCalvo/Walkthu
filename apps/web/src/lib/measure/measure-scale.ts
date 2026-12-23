/**
 * Measure scale math, ported from Survey (src/utils/measure/measureScale.js
 * and realLength.js) so a length reads the same in both apps.
 *
 * A scale is { ptPerUnit, unit, label }: how many PDF points (1/72 in on
 * paper) one real unit spans on the sheet. Lengths are worked out in PDF
 * points from the page's real paper size, so zoom and screen size never
 * enter. Every measurement stores the scale it was drawn with (the database
 * shape since 20261024190000_survey_shape_measure_validation); the page
 * scale is read back from the newest measurement on the page.
 */

export const MEASURE_UNITS = {
  in: { inches: 1, label: "in", area: "sq in" },
  ft: { inches: 12, label: "ft", area: "sq ft" },
  yd: { inches: 36, label: "yd", area: "sq yd" },
  mm: { inches: 1 / 25.4, label: "mm", area: "mm²" },
  cm: { inches: 1 / 2.54, label: "cm", area: "cm²" },
  m: { inches: 1 / 0.0254, label: "m", area: "m²" },
} as const;

export type MeasureUnit = keyof typeof MEASURE_UNITS;
export type MeasureScale = { ptPerUnit: number; unit: MeasureUnit; label: string };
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

/** Mirrors the database check: exactly these three keys, sane values. */
export function isValidMeasureScale(value: unknown): value is MeasureScale {
  return (
    isRecord(value) &&
    Object.keys(value).length === 3 &&
    typeof value.ptPerUnit === "number" &&
    Number.isFinite(value.ptPerUnit) &&
    value.ptPerUnit > 0 &&
    value.ptPerUnit <= 1e12 &&
    isMeasureUnit(value.unit) &&
    typeof value.label === "string" &&
    value.label.length <= MAX_LABEL_LENGTH
  );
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
  if (!scale || !isValidMeasureScale(scale)) {
    return `${formatNumber(lengthPt / PT_PER_INCH)} in (no scale)`;
  }
  const real = lengthPt / scale.ptPerUnit;
  if (scale.unit === "ft") {
    // Plans are read in feet and inches: 12' 6".
    let feet = Math.floor(real);
    let inches = Math.round((real - feet) * 12);
    if (inches === 12) {
      feet += 1;
      inches = 0;
    }
    return `${feet}' ${inches}"`;
  }
  return `${real.toFixed(2)} ${MEASURE_UNITS[scale.unit].label}`;
}

export function formatMeasureArea(areaPt2: number, scale: MeasureScale | undefined) {
  if (!scale || !isValidMeasureScale(scale)) {
    return `${formatNumber(areaPt2 / (PT_PER_INCH * PT_PER_INCH))} sq in (no scale)`;
  }
  const real = areaPt2 / (scale.ptPerUnit * scale.ptPerUnit);
  return `${real.toFixed(2)} ${MEASURE_UNITS[scale.unit].area}`;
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

/** Shoelace area of a ring; a repeated closing point adds nothing. */
export function polygonAreaPt(points: ReadonlyArray<PtPoint>) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

const NUM = String.raw`(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)`;

function readNumber(text: string) {
  const value = text.trim();
  const mixed = value.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    return Number(mixed[3]) ? Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]) : NaN;
  }
  const fraction = value.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[2]) ? Number(fraction[1]) / Number(fraction[2]) : NaN;
  return Number(value);
}

/**
 * The typed real length in `unit`, or null. Takes what plans are written
 * in: 20', 20' 6", 20'-6", 20-6 (feet), 12 1/2", 6 m, 450 mm, or a plain
 * number in the picked unit.
 */
export function parseRealLength(input: string, unit: MeasureUnit): number | null {
  if (!isMeasureUnit(unit)) return null;
  const text = String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/[’′‘`]/g, "'")
    .replace(/[”″“]|''/g, '"');
  if (!text) return null;
  const withUnit = text.match(
    /^(\d+(?:\.\d+)?|\.\d+)\s*(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|m|met(?:er|re)s?|yds?|yards?)\.?$/,
  );
  if (withUnit) {
    const word = withUnit[2]!;
    const from: MeasureUnit =
      word.startsWith("mm") || word.startsWith("milli")
        ? "mm"
        : word.startsWith("c")
          ? "cm"
          : word.startsWith("y")
            ? "yd"
            : "m";
    const value =
      (Number(withUnit[1]) * MEASURE_UNITS[from].inches) / MEASURE_UNITS[unit].inches;
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const feet = text.match(new RegExp(`${NUM}\\s*(?:'|ft\\.?|feet|foot)`));
  const rest = feet ? text.replace(feet[0], " ") : text;
  const inch = rest.match(new RegExp(`${NUM}\\s*(?:"|in\\.?|inch(?:es)?)`));
  let inches: number | null = null;
  if (feet || inch) {
    const leftover = (inch ? rest.replace(inch[0], " ") : rest).replace(/[-\s,]+/g, "");
    let bare = 0;
    if (leftover) {
      // 20' 6: inches with no mark after a foot mark.
      if (!feet || inch) return null;
      bare = readNumber(leftover);
      if (!Number.isFinite(bare)) return null;
    }
    inches =
      (feet ? readNumber(feet[1]!) * 12 : 0) + (inch ? readNumber(inch[1]!) : 0) + bare;
  } else if (unit === "ft") {
    // 20-6: architectural feet-inches with a dash.
    const dash = text.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)$/);
    if (dash) inches = readNumber(dash[1]!) * 12 + readNumber(dash[2]!);
  }
  const value = inches !== null ? inches / MEASURE_UNITS[unit].inches : readNumber(text);
  return Number.isFinite(value) && value > 0 ? value : null;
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

import { normalizeTextMarkup, type TextMarkup } from "@/lib/text-markup";
import { DEFAULT_LAYER_ID, LAYER_ID_PATTERN } from "@/lib/annotation-layers";
import { isStrokeImage, type StrokeImage } from "@/lib/inserted-image";
import { normalizeTextFormat, type TextFormat } from "@/lib/text-format";
import { isMarkNote, isMarkSubject } from "@/lib/mark-words";
import { isHatchPattern, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { isPenType, type PenType } from "@/lib/markup-geometry/pen-types";
import {
  copyMarkAudio,
  copyMarkCounter,
  copyMarkLink,
  isMarkAudio,
  isMarkCounter,
  isMarkLink,
  type MarkAudio,
  type MarkCounter,
  type MarkLink,
} from "@/lib/survey-tool-marks";
import {
  copyAnnotationMeasure,
  isValidAnnotationMeasure,
  type AnnotationMeasure,
  type MeasureScale,
  copyMeasureScale,
  isValidMeasureScale,
} from "@/lib/measure/measure-scale";

export const ANNOTATION_MUTATION_LIMITS = {
  maxOperations: 50,
  maxSegmentsPerStroke: 64,
  maxPolygonsPerStroke: 32,
  maxRingsPerPolygon: 32,
  maxRingsPerStroke: 128,
  maxPointsPerStroke: 10_000,
  maxPointsPerBatch: 20_000,
  /** A picture and its recording can fill one save; the database holds the same limit. */
  maxJsonBytes: 1024 * 1024,
  maxColorLength: 16,
  maxWidthPx: 200,
  /** Text and callout boxes; the database holds the same limit. */
  maxTextLength: 4_000,
  maxPageIndex: 2_147_483_647,
  maxRevision: 2_147_483_647,
  maxExpectedRevision: 2_147_483_646,
} as const;

export type AnnotationPoint = { xPct: number; yPct: number };

export type CanonicalAnnotationStroke = {
  points: AnnotationPoint[];
  geometry:
    | { type: "centerline"; segments: AnnotationPoint[][] }
    | { type: "outline"; polygons: AnnotationPoint[][][] };
  color: string;
  opacity: number;
  widthPx: number;
  /** Survey's pen type: Basic (fixed), Pro (pressure/speed), Calligraphy (direction). */
  penType?: PenType;
  /** Per-point width factors (matching points.length) for Pro and Calligraphy pen strokes. */
  penWidths?: number[];
  /** "cloud" draws scallops; only rect, ellipse, polygon and polyline. */
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
  text?: {
    kind: "text" | "callout" | "stamp";
    value: string;
    fontSizePx: number;
    format?: TextFormat;
  };
  shape?: {
    kind: "line" | "arrow" | "rect" | "ellipse" | "polyline" | "polygon";
    /** Point on a quadratic line halfway along its parameter. */
    midpoint?: AnnotationPoint;
    /** Scallop size for a cloud, 1-20 (Survey's "Bump"). */
    cloudIntensity?: number;
    /** End caps of a line, arrow or polyline. */
    arrowheadStyle?: ArrowheadStyle;
    startArrowheadStyle?: ArrowheadStyle;
    /** Inside colour of a rect, ellipse or polygon (#rgb or #rrggbb). */
    fillColor?: string;
    fillOpacity?: number;
    /** A rect that is a sticky note placed in Survey, so it goes on to the other apps as one. */
    sticky?: true;
    /** Survey's Hatch fill: a line pattern inside a rect, ellipse or polygon, in the border colour. */
    hatch?: HatchPattern;
    /** Survey's Curved polyline: points are the drawn curve; clicked corner j is points[j * step]. */
    spline?: { step: number };
  };
  measure?: AnnotationMeasure;
  pageScale?: MeasureScale;
  textMarkup?: TextMarkup;
  /**
   * Draw order on its page (Survey's Bring to front / Send to back): higher
   * draws on top; marks without one count as 0 and keep their saved order.
   */
  stackOrder?: number;
  /** Rotation of the selection frame; the saved points are already turned. */
  rotationDeg?: number;
  /** Survey's Lock: the mark can't be moved, changed, erased or deleted until unlocked. */
  locked?: boolean;
  /** Survey's Group: marks with one group id pick and move together. */
  groupId?: string;
  /** Survey's Layers: the layer the mark is on; none means the default layer. */
  layerId?: string;
  /** Survey's Images on a page: a picture drawn inside a rect mark. */
  image?: StrokeImage;
  /** Survey's Hyperlink: a box on the page that opens a web address, a page or a spot on one. */
  link?: MarkLink;
  /** Survey's Audio note: the recording a speaker picture plays. */
  audio?: MarkAudio;
  /** Survey's Counter: a numbered pin of a series, held on an ellipse. */
  counter?: MarkCounter;
  /** Its own Subject and Note, as Survey's (mark-words.ts). Left out when blank. */
  subject?: string;
  note?: string;
};

/**
 * True when a change may reach a mark: any change to an unlocked mark, and
 * for a locked one only its lock (to unlock it) or its draw order.
 */
export function lockedChangeAllowed(
  before: { locked?: boolean; [key: string]: unknown },
  after: { locked?: boolean; [key: string]: unknown } | null,
): boolean {
  if (!before.locked) return true;
  if (!after) return false;
  // The locked, invisible page-scale record can change its scale alone.
  if (isValidMeasureScale(before.pageScale) && isValidMeasureScale(after.pageScale)) {
    return JSON.stringify({ ...before, pageScale: undefined }) === JSON.stringify({ ...after, pageScale: undefined });
  }
  const rest = (stroke: object) => {
    const { locked: _locked, stackOrder: _order, ...others } = stroke as Record<string, unknown>;
    void _locked;
    void _order;
    return JSON.stringify(others);
  };
  return rest(before) === rest(after);
}

/** Largest stack order the database accepts, either sign. */
export const MAX_STACK_ORDER = 1_000_000_000;

/**
 * The stack order that puts a mark on top of (or under) every other mark on
 * its page. Null when nothing else is on the page or the order would run out.
 */
export function restackedOrder(
  marks: readonly { id: string; stroke: { stackOrder?: number } }[],
  id: string,
  to: "front" | "back",
): number | null {
  const others = marks.filter((mark) => mark.id !== id).map((mark) => mark.stroke.stackOrder ?? 0);
  if (others.length === 0) return null;
  const next = to === "front" ? Math.max(...others) + 1 : Math.min(...others) - 1;
  return Math.abs(next) > MAX_STACK_ORDER ? null : next;
}

export type RestackMove = "front" | "back" | "forward" | "backward";

/**
 * New stack orders for picked marks on one page (Survey's Bring forward,
 * Bring to front, Send backward, Send to back, for the whole pick). Forward
 * and backward step past the nearest unpicked mark. Only marks whose order
 * changes are returned; when ties leave no room between neighbours, the page
 * is numbered afresh. With `overlaps`, one mark on its own steps past the next
 * mark it overlaps, so each press changes what you see (Survey, Figma).
 */
export function restackSelection<T extends { id: string; stroke: { stackOrder?: number } }>(
  marks: readonly T[],
  picked: ReadonlySet<string>,
  move: RestackMove,
  overlaps?: (a: T, b: T) => boolean,
): Array<{ id: string; stackOrder: number }> {
  const sorted = sortByStackOrder(marks);
  const order = sorted.map((mark) => mark.id);
  if (!order.some((id) => picked.has(id)) || order.every((id) => picked.has(id))) return [];
  if (move === "front" || move === "back") {
    const chosen = order.filter((id) => picked.has(id));
    const rest = order.filter((id) => !picked.has(id));
    order.splice(0, order.length, ...(move === "front" ? [...rest, ...chosen] : [...chosen, ...rest]));
  } else if (overlaps && picked.size === 1) {
    const from = sorted.findIndex((mark) => picked.has(mark.id));
    const step = move === "forward" ? 1 : -1;
    let to = from + step;
    while (sorted[to] && !overlaps(sorted[from]!, sorted[to]!)) to += step;
    if (!sorted[to]) return [];
    order.splice(to, 0, ...order.splice(from, 1));
  } else if (move === "forward") {
    for (let i = order.length - 2; i >= 0; i -= 1) {
      if (picked.has(order[i]!) && !picked.has(order[i + 1]!)) {
        [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
      }
    }
  } else {
    for (let i = 1; i < order.length; i += 1) {
      if (picked.has(order[i]!) && !picked.has(order[i - 1]!)) {
        [order[i], order[i - 1]] = [order[i - 1]!, order[i]!];
      }
    }
  }
  const current = new Map(sorted.map((mark) => [mark.id, mark.stroke.stackOrder ?? 0]));
  if (order.every((id, index) => id === sorted[index]!.id)) return [];
  // Unpicked marks keep their order; picked ones take room between them.
  const next = new Map<string, number>();
  let ok = true;
  for (let i = 0; i < order.length && ok; ) {
    if (!picked.has(order[i]!)) {
      next.set(order[i]!, current.get(order[i]!)!);
      i += 1;
      continue;
    }
    let j = i;
    while (j < order.length && picked.has(order[j]!)) j += 1;
    const below = i > 0 ? next.get(order[i - 1]!)! : null;
    const above = j < order.length ? current.get(order[j]!)! : null;
    const count = j - i;
    for (let k = 0; k < count; k += 1) {
      const value =
        below === null
          ? above! - (count - k)
          : above === null
            ? below + k + 1
            : below + ((above - below) * (k + 1)) / (count + 1);
      if ((below !== null && value <= below) || (above !== null && value >= above)) ok = false;
      next.set(order[i + k]!, value);
    }
    i = j;
  }
  if (!ok || [...next.values()].some((value) => Math.abs(value) > MAX_STACK_ORDER)) {
    next.clear();
    order.forEach((id, index) => next.set(id, index + 1));
  }
  return order.flatMap((id) =>
    next.get(id) === current.get(id) ? [] : [{ id, stackOrder: next.get(id)! }],
  );
}

/** Sorts marks into draw order, bottom first. Ties keep their given order. */
export function sortByStackOrder<T extends { stroke: { stackOrder?: number } }>(
  marks: readonly T[],
): T[] {
  if (!marks.some((mark) => mark.stroke.stackOrder)) return marks as T[];
  return [...marks].sort((a, b) => (a.stroke.stackOrder ?? 0) - (b.stroke.stackOrder ?? 0));
}

/** Line endings the database accepts (Survey's set). */
export const ARROWHEAD_STYLES = [
  "none",
  "solidTriangle",
  "openTriangle",
  "openCircle",
  "vShape",
  "rOpenArrow",
  "rClosedArrow",
  "horizontalLine",
  "diamond",
  "square",
  "slash",
] as const;
export type ArrowheadStyle = (typeof ARROWHEAD_STYLES)[number];

/** Shapes that can wear the Cloud line style. */
export const CLOUD_SHAPE_KINDS = ["rect", "ellipse", "polygon", "polyline"] as const;
/** Shapes that can be filled. */
export const FILL_SHAPE_KINDS = ["rect", "ellipse", "polygon"] as const;
/** Shapes that can carry line endings. */
export const ARROWHEAD_SHAPE_KINDS = ["line", "arrow", "polyline"] as const;

function isArrowheadStyle(value: unknown): value is ArrowheadStyle {
  return typeof value === "string" && (ARROWHEAD_STYLES as readonly string[]).includes(value);
}

export type AnnotationMutationOperation =
  | {
      type: "create";
      annotationId: string;
      floorId: string | null;
      pageIndex: number;
      kind: "pen" | "highlighter";
      stroke: CanonicalAnnotationStroke;
    }
  | {
      type: "update";
      annotationId: string;
      expectedRevision: number;
      stroke: CanonicalAnnotationStroke;
    }
  | {
      type: "delete";
      annotationId: string;
      expectedRevision: number;
    }
  | {
      type: "restore";
      annotationId: string;
      expectedRevision: number;
    };

export type CanonicalAnnotationMutation = {
  walkthroughId: string;
  mutationId: string;
  operations: AnnotationMutationOperation[];
};

export type AnnotationMutationRow = {
  id: string;
  revision: number;
  updatedAt: string;
  deletedAt: string | null;
  stroke?: CanonicalAnnotationStroke;
};

export type AnnotationMutationResult =
  | { ok: true; mutationId: string; annotations: AnnotationMutationRow[] }
  | { ok: false; reason: string };

type ValidationResult =
  | { ok: true; value: CanonicalAnnotationMutation }
  | { ok: false; reason: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(
  value: Record<string, unknown>,
  allowed: string[],
): boolean {
  const allowedKeys = new Set(allowed);
  return Object.keys(value).every((key) => allowedKeys.has(key));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function canonicalUuid(value: string): string {
  return value.toLowerCase();
}

export function isValidAnnotationRevision(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    Number(value) > 0 &&
    Number(value) <= ANNOTATION_MUTATION_LIMITS.maxRevision
  );
}

function validPoint(value: unknown): value is AnnotationPoint {
  if (!isRecord(value) || !hasOnlyKeys(value, ["xPct", "yPct"])) return false;
  return (
    Number.isFinite(value.xPct) &&
    Number.isFinite(value.yPct) &&
    Number(value.xPct) >= 0 &&
    Number(value.xPct) <= 1 &&
    Number(value.yPct) >= 0 &&
    Number(value.yPct) <= 1
  );
}

function samePoints(
  left: AnnotationPoint[],
  right: AnnotationPoint[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (point, index) =>
        point.xPct === right[index]?.xPct && point.yPct === right[index]?.yPct,
    )
  );
}

function distinctPointCount(points: AnnotationPoint[]): number {
  return new Set(points.map((point) => `${point.xPct}:${point.yPct}`)).size;
}

function samePoint(
  left: AnnotationPoint | undefined,
  right: AnnotationPoint | undefined,
) {
  return Boolean(
    left && right && left.xPct === right.xPct && left.yPct === right.yPct,
  );
}

/** Shoelace sum over a closed ring, as the database validator computes it. */
function ringArea(ring: AnnotationPoint[]) {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    area += ring[i]!.xPct * ring[i + 1]!.yPct - ring[i + 1]!.xPct * ring[i]!.yPct;
  }
  return area;
}

function validShape(
  value: unknown,
  geometry: CanonicalAnnotationStroke["geometry"],
): value is NonNullable<CanonicalAnnotationStroke["shape"]> {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, [
      "kind",
      "cloudIntensity",
      "arrowheadStyle",
      "startArrowheadStyle",
      "fillColor",
      "fillOpacity",
      "sticky",
      "hatch",
      "spline",
      "midpoint",
    ]) ||
    geometry.type !== "centerline"
  ) {
    return false;
  }
  if (
    value.cloudIntensity !== undefined &&
    (typeof value.cloudIntensity !== "number" ||
      !Number.isFinite(value.cloudIntensity) ||
      value.cloudIntensity < 1 ||
      value.cloudIntensity > 20)
  ) {
    return false;
  }
  if (value.fillColor !== undefined || value.fillOpacity !== undefined) {
    if (!(FILL_SHAPE_KINDS as readonly unknown[]).includes(value.kind)) return false;
    if (
      value.fillColor !== undefined &&
      (typeof value.fillColor !== "string" ||
        (value.fillColor !== "none" && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.fillColor)))
    ) {
      return false;
    }
    if (
      value.fillOpacity !== undefined &&
      (typeof value.fillOpacity !== "number" ||
        !Number.isFinite(value.fillOpacity) ||
        value.fillOpacity < 0 ||
        value.fillOpacity > 1)
    ) {
      return false;
    }
  }
  if (value.sticky !== undefined && (value.sticky !== true || value.kind !== "rect")) return false;
  if (
    value.hatch !== undefined &&
    (!isHatchPattern(value.hatch) || !(FILL_SHAPE_KINDS as readonly unknown[]).includes(value.kind))
  ) {
    return false;
  }
  if (value.spline !== undefined) {
    const spline = value.spline;
    const step = isRecord(spline) && hasOnlyKeys(spline, ["step"]) ? spline.step : undefined;
    const count = geometry.segments[0]?.length ?? 0;
    if (
      value.kind !== "polyline" ||
      typeof step !== "number" ||
      !Number.isInteger(step) ||
      step < 2 ||
      step > 32 ||
      count < step + 1 ||
      (count - 1) % step !== 0
    ) {
      return false;
    }
  }
  for (const key of ["arrowheadStyle", "startArrowheadStyle"] as const) {
    if (value[key] === undefined) continue;
    if (
      !isArrowheadStyle(value[key]) ||
      !(ARROWHEAD_SHAPE_KINDS as readonly unknown[]).includes(value.kind)
    ) {
      return false;
    }
  }
  const segments = geometry.segments;
  if (value.midpoint !== undefined &&
      (!validPoint(value.midpoint) || !hasOnlyKeys(value.midpoint, ["xPct", "yPct"]) || (value.kind !== "line" && value.kind !== "arrow"))) return false;
  if (value.kind === "line") {
    return (
      segments.length === 1 &&
      segments[0]?.length === 2 &&
      distinctPointCount(segments[0]) === 2
    );
  }
  if (value.kind === "arrow") {
    const shaft = segments[0];
    const head = segments[1];
    if (segments.length === 1 && value.arrowheadStyle !== undefined) {
      return shaft?.length === 2 && distinctPointCount(shaft) === 2;
    }
    return (
      segments.length === 2 &&
      shaft?.length === 2 &&
      head?.length === 3 &&
      distinctPointCount(shaft) === 2 &&
      distinctPointCount(head) === 3 &&
      samePoint(shaft[1], head[1])
    );
  }
  if (value.kind === "rect") {
    const segment = segments[0];
    return (
      segments.length === 1 &&
      segment?.length === 5 &&
      samePoint(segment[0], segment[4]) &&
      distinctPointCount(segment) === 4
    );
  }
  if (value.kind === "polyline") {
    const segment = segments[0];
    return segments.length === 1 && distinctPointCount(segment ?? []) >= 2;
  }
  if (value.kind === "polygon") {
    const segment = segments[0] ?? [];
    return (
      segments.length === 1 &&
      segment.length >= 4 &&
      samePoint(segment[0], segment[segment.length - 1]) &&
      distinctPointCount(segment) >= 3 &&
      Math.abs(ringArea(segment)) > 1e-10
    );
  }
  if (value.kind === "ellipse") {
    const segment = segments[0];
    return (
      segments.length === 1 &&
      Boolean(segment && segment.length >= 4) &&
      samePoint(segment?.[0], segment?.[segment.length - 1]) &&
      distinctPointCount(segment ?? []) >= 3
    );
  }
  return false;
}

export function normalizeAnnotationStroke(
  value: unknown,
):
  | { ok: true; value: CanonicalAnnotationStroke; points: number }
  | { ok: false } {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, [
      "points",
      "geometry",
      "color",
      "opacity",
      "widthPx",
      "penType",
      "penWidths",
      "lineStyle",
      "text",
      "shape",
      "measure",
      "pageScale",
      "textMarkup",
      "stackOrder",
      "rotationDeg",
      "locked",
      "groupId",
      "layerId",
      "image",
      "link",
      "audio",
      "counter",
      "subject",
      "note",
    ]) ||
    !Array.isArray(value.points)
  ) {
    return { ok: false };
  }

  if (value.rotationDeg !== undefined && (typeof value.rotationDeg !== "number" || !Number.isFinite(value.rotationDeg) || value.rotationDeg < 0 || value.rotationDeg >= 360)) return {ok:false};
  const points = value.points;
  if (
    points.length === 0 ||
    points.length > ANNOTATION_MUTATION_LIMITS.maxPointsPerStroke ||
    !points.every(validPoint)
  ) {
    return { ok: false };
  }
  let pointCount = 0;
  let geometry: CanonicalAnnotationStroke["geometry"];
  if (value.geometry === undefined) {
    geometry = {
      type: "centerline",
      segments: [points as AnnotationPoint[]],
    };
    pointCount = points.length;
  } else if (
    isRecord(value.geometry) &&
    value.geometry.type === "centerline" &&
    hasOnlyKeys(value.geometry, ["type", "segments"]) &&
    Array.isArray(value.geometry.segments) &&
    value.geometry.segments.length > 0 &&
    value.geometry.segments.length <=
      ANNOTATION_MUTATION_LIMITS.maxSegmentsPerStroke
  ) {
    const segments: AnnotationPoint[][] = [];
    for (const rawSegment of value.geometry.segments) {
      if (!Array.isArray(rawSegment) || rawSegment.length === 0)
        return { ok: false };
      if (!rawSegment.every(validPoint)) return { ok: false };
      pointCount += rawSegment.length;
      if (pointCount > ANNOTATION_MUTATION_LIMITS.maxPointsPerStroke) {
        return { ok: false };
      }
      segments.push(rawSegment as AnnotationPoint[]);
    }
    if (!samePoints(points as AnnotationPoint[], segments[0]!))
      return { ok: false };
    geometry = { type: "centerline", segments };
  } else if (
    isRecord(value.geometry) &&
    value.geometry.type === "outline" &&
    hasOnlyKeys(value.geometry, ["type", "polygons"]) &&
    Array.isArray(value.geometry.polygons) &&
    value.geometry.polygons.length > 0 &&
    value.geometry.polygons.length <=
      ANNOTATION_MUTATION_LIMITS.maxPolygonsPerStroke
  ) {
    let ringCount = 0;
    const polygons: AnnotationPoint[][][] = [];
    for (const rawPolygon of value.geometry.polygons) {
      if (
        !Array.isArray(rawPolygon) ||
        rawPolygon.length === 0 ||
        rawPolygon.length > ANNOTATION_MUTATION_LIMITS.maxRingsPerPolygon
      ) {
        return { ok: false };
      }
      ringCount += rawPolygon.length;
      if (ringCount > ANNOTATION_MUTATION_LIMITS.maxRingsPerStroke) {
        return { ok: false };
      }
      const polygon: AnnotationPoint[][] = [];
      for (const rawRing of rawPolygon) {
        if (!Array.isArray(rawRing) || !rawRing.every(validPoint))
          return { ok: false };
        const ring = rawRing as AnnotationPoint[];
        if (ring.length < 3 || distinctPointCount(ring) < 3)
          return { ok: false };
        pointCount += ring.length;
        if (pointCount > ANNOTATION_MUTATION_LIMITS.maxPointsPerStroke) {
          return { ok: false };
        }
        polygon.push(ring);
      }
      polygons.push(polygon);
    }
    if (!samePoints(points as AnnotationPoint[], polygons[0]![0]!)) {
      return { ok: false };
    }
    geometry = { type: "outline", polygons };
  } else {
    return { ok: false };
  }
  if (
    typeof value.color !== "string" ||
    value.color.length > ANNOTATION_MUTATION_LIMITS.maxColorLength ||
    !COLOR_PATTERN.test(value.color) ||
    !Number.isFinite(value.opacity) ||
    Number(value.opacity) < 0 ||
    Number(value.opacity) > 1 ||
    !Number.isFinite(value.widthPx) ||
    Number(value.widthPx) <= 0 ||
    Number(value.widthPx) > ANNOTATION_MUTATION_LIMITS.maxWidthPx
  ) {
    return { ok: false };
  }

  let penType: PenType | undefined;
  if (value.penType !== undefined) {
    if (!isPenType(value.penType)) return { ok: false };
    penType = value.penType;
  }
  let penWidths: number[] | undefined;
  if (value.penWidths !== undefined) {
    if (
      !Array.isArray(value.penWidths) ||
      geometry.type !== "centerline" ||
      value.penWidths.length !== geometry.segments[0]?.length ||
      !value.penWidths.every(
        (factor) => typeof factor === "number" && Number.isFinite(factor) && factor > 0 && factor <= 5,
      )
    ) {
      return { ok: false };
    }
    penWidths = value.penWidths as number[];
  }

  if (value.pageScale !== undefined && (
    !isValidMeasureScale(value.pageScale) || value.locked !== true || value.opacity !== 0 ||
    value.shape !== undefined || value.text !== undefined || value.textMarkup !== undefined ||
    value.measure !== undefined || value.image !== undefined || geometry.type !== "centerline" ||
    geometry.segments.length !== 1 || geometry.segments[0]?.length !== 2
  )) return { ok: false };
  if (value.shape !== undefined && !validShape(value.shape, geometry)) {
    return { ok: false };
  }
  if (
    value.measure !== undefined &&
    (value.text !== undefined ||
      !isValidAnnotationMeasure(
        value.measure,
        isRecord(value.shape) ? String(value.shape.kind) : undefined,
      ))
  ) {
    return { ok: false };
  }
  if (
    value.lineStyle !== undefined &&
    value.lineStyle !== "solid" &&
    value.lineStyle !== "dashed" &&
    value.lineStyle !== "dotted" &&
    value.lineStyle !== "longDash" &&
    value.lineStyle !== "dashDot" &&
    value.lineStyle !== "cloud"
  ) {
    return { ok: false };
  }
  if (
    value.lineStyle === "cloud" &&
    (!isRecord(value.shape) ||
      !(CLOUD_SHAPE_KINDS as readonly unknown[]).includes(value.shape.kind) ||
      value.measure !== undefined)
  ) {
    return { ok: false };
  }
  if (
    value.stackOrder !== undefined &&
    (typeof value.stackOrder !== "number" ||
      !Number.isFinite(value.stackOrder) ||
      Math.abs(value.stackOrder) > MAX_STACK_ORDER)
  ) {
    return { ok: false };
  }
  if (value.locked !== undefined && typeof value.locked !== "boolean") return { ok: false };
  if (value.subject !== undefined && !isMarkSubject(value.subject)) return { ok: false };
  if (value.note !== undefined && !isMarkNote(value.note)) return { ok: false };
  if (value.groupId !== undefined && !isUuid(value.groupId)) return { ok: false };
  if (
    value.layerId !== undefined &&
    (typeof value.layerId !== "string" || !LAYER_ID_PATTERN.test(value.layerId))
  ) {
    return { ok: false };
  }
  if (
    value.image !== undefined &&
    (!isStrokeImage(value.image) ||
      !isRecord(value.shape) ||
      value.shape.kind !== "rect" ||
      geometry.type !== "centerline" ||
      geometry.segments.length !== 1 ||
      geometry.segments[0]?.length !== 5 ||
      value.text !== undefined ||
      value.measure !== undefined ||
      value.textMarkup !== undefined)
  ) {
    return { ok: false };
  }
  if ([value.link, value.audio, value.counter].filter((part) => part !== undefined).length > 1) return { ok: false };
  if (value.link !== undefined || value.counter !== undefined) {
    const wanted = value.link !== undefined ? "rect" : "ellipse";
    if (
      !(value.link !== undefined ? isMarkLink(value.link) : isMarkCounter(value.counter)) ||
      !isRecord(value.shape) ||
      value.shape.kind !== wanted ||
      value.text !== undefined ||
      value.measure !== undefined ||
      value.textMarkup !== undefined ||
      value.image !== undefined
    ) {
      return { ok: false };
    }
  }
  if (value.audio !== undefined && (!isMarkAudio(value.audio) || value.image === undefined)) return { ok: false };
  if (isRecord(value.shape) && (value.shape.hatch !== undefined || value.shape.midpoint !== undefined) && value.measure !== undefined) {
    return { ok: false };
  }
  let textMarkup: TextMarkup | null = null;
  if (value.textMarkup !== undefined) {
    textMarkup = normalizeTextMarkup(value.textMarkup);
    if (
      !textMarkup ||
      value.text !== undefined ||
      value.shape !== undefined ||
      value.measure !== undefined
    ) {
      return { ok: false };
    }
  }
  let textFormat: TextFormat | null = null;
  if (value.text !== undefined) {
    if (isRecord(value.text) && value.text.format !== undefined) {
      textFormat = normalizeTextFormat(value.text.format);
      if (!textFormat) return { ok: false };
    }
    if (
      !isRecord(value.text) ||
      !hasOnlyKeys(value.text, ["kind", "value", "fontSizePx", "format"]) ||
      (value.text.kind !== "text" && value.text.kind !== "callout" && value.text.kind !== "stamp") ||
      typeof value.text.value !== "string" ||
      value.text.value.trim().length === 0 ||
      value.text.value.length > ANNOTATION_MUTATION_LIMITS.maxTextLength ||
      !Number.isFinite(value.text.fontSizePx) ||
      Number(value.text.fontSizePx) < 6 ||
      Number(value.text.fontSizePx) > 200 ||
      geometry.type !== "centerline" ||
      // A callout may carry a leader: [tip, knee, anchor].
      !(
        geometry.segments.length === 1 ||
        (value.text.kind === "callout" &&
          geometry.segments.length === 2 &&
          geometry.segments[1]?.length === 3)
      ) ||
      geometry.segments[0]?.length !== 5 ||
      !samePoint(geometry.segments[0][0], geometry.segments[0][4])
    ) {
      return { ok: false };
    }
  }

  return {
    ok: true,
    value: {
      points: points as AnnotationPoint[],
      geometry,
      color: value.color,
      opacity: Number(value.opacity),
      widthPx: Number(value.widthPx),
      ...(penType && penType !== "basic" ? { penType } : {}),
      ...(penWidths ? { penWidths: [...penWidths] } : {}),
      ...(value.lineStyle && value.lineStyle !== "solid"
        ? { lineStyle: value.lineStyle }
        : {}),
      ...(value.text
        ? {
            text: {
              kind: value.text.kind as "text" | "callout" | "stamp",
              value: String(value.text.value),
              fontSizePx: Number(value.text.fontSizePx),
              ...(textFormat && Object.keys(textFormat).length > 0 ? { format: textFormat } : {}),
            },
          }
        : {}),
      ...(value.shape === undefined
        ? {}
        : {
            shape: copyShape(
              value.shape as NonNullable<CanonicalAnnotationStroke["shape"]>,
            ),
          }),
      ...(value.pageScale === undefined ? {} : { pageScale: copyMeasureScale(value.pageScale as MeasureScale) }),
      ...(value.measure === undefined
        ? {}
        : { measure: copyAnnotationMeasure(value.measure as AnnotationMeasure) }),
      ...(textMarkup ? { textMarkup } : {}),
      ...(typeof value.rotationDeg === "number" && value.rotationDeg !== 0 ? {rotationDeg:value.rotationDeg} : {}),
      // A 0 is sent as it is: the database keeps the old order when none is given.
      ...(typeof value.stackOrder === "number" ? { stackOrder: value.stackOrder } : {}),
      ...(value.locked === true ? { locked: true } : {}),
      ...(typeof value.groupId === "string" ? { groupId: value.groupId.toLowerCase() } : {}),
      ...(typeof value.layerId === "string" && value.layerId !== DEFAULT_LAYER_ID
        ? { layerId: value.layerId }
        : {}),
      ...(typeof value.subject === "string" ? { subject: value.subject } : {}),
      ...(typeof value.note === "string" ? { note: value.note } : {}),
      ...(value.image === undefined
        ? {}
        : {
            image: {
              src: (value.image as StrokeImage).src,
              width: (value.image as StrokeImage).width,
              height: (value.image as StrokeImage).height,
            },
          }),
      ...(value.link === undefined ? {} : { link: copyMarkLink(value.link as MarkLink) }),
      ...(value.audio === undefined ? {} : { audio: copyMarkAudio(value.audio as MarkAudio) }),
      ...(value.counter === undefined ? {} : { counter: copyMarkCounter(value.counter as MarkCounter) }),
    },
    points: pointCount,
  };
}

function copyShape(
  shape: NonNullable<CanonicalAnnotationStroke["shape"]>,
): NonNullable<CanonicalAnnotationStroke["shape"]> {
  return {
    kind: shape.kind,
    ...(shape.cloudIntensity === undefined ? {} : { cloudIntensity: shape.cloudIntensity }),
    // A two-point arrow uses its explicit end style to distinguish it from a legacy three-point head.
    ...(shape.arrowheadStyle && (shape.arrowheadStyle !== "none" || shape.kind === "arrow")
      ? { arrowheadStyle: shape.arrowheadStyle }
      : {}),
    ...(shape.startArrowheadStyle && shape.startArrowheadStyle !== "none"
      ? { startArrowheadStyle: shape.startArrowheadStyle }
      : {}),
    // No fill is the default, so "none" and an orphan opacity are dropped.
    ...(shape.fillColor && shape.fillColor !== "none"
      ? {
          fillColor: shape.fillColor,
          ...(shape.fillOpacity === undefined ? {} : { fillOpacity: shape.fillOpacity }),
        }
      : {}),
    ...(shape.hatch ? { hatch: shape.hatch } : {}),
    ...(shape.midpoint ? { midpoint: { ...shape.midpoint } } : {}),
    ...(shape.sticky ? { sticky: true as const } : {}),
    ...(shape.spline ? { spline: { step: shape.spline.step } } : {}),
  };
}

export function normalizeAnnotationMutation(input: unknown): ValidationResult {
  if (
    !isRecord(input) ||
    !hasOnlyKeys(input, ["walkthroughId", "mutationId", "operations"]) ||
    !isUuid(input.walkthroughId) ||
    !isUuid(input.mutationId) ||
    !Array.isArray(input.operations) ||
    input.operations.length === 0 ||
    input.operations.length > ANNOTATION_MUTATION_LIMITS.maxOperations
  ) {
    return { ok: false, reason: "Invalid annotation mutation." };
  }

  let json: string;
  try {
    json = JSON.stringify(input);
  } catch {
    return { ok: false, reason: "Invalid annotation mutation." };
  }
  if (
    new TextEncoder().encode(json).byteLength >
    ANNOTATION_MUTATION_LIMITS.maxJsonBytes
  ) {
    return { ok: false, reason: "Annotation mutation is too large." };
  }

  const seen = new Set<string>();
  const operations: AnnotationMutationOperation[] = [];
  let totalPoints = 0;

  for (const rawOperation of input.operations) {
    if (
      !isRecord(rawOperation) ||
      !isUuid(rawOperation.annotationId) ||
      seen.has(canonicalUuid(rawOperation.annotationId))
    ) {
      return { ok: false, reason: "Invalid annotation mutation." };
    }
    const annotationId = canonicalUuid(rawOperation.annotationId);
    seen.add(annotationId);

    if (rawOperation.type === "create") {
      if (
        !hasOnlyKeys(rawOperation, [
          "type",
          "annotationId",
          "floorId",
          "pageIndex",
          "kind",
          "stroke",
        ]) ||
        !(rawOperation.floorId === null || isUuid(rawOperation.floorId)) ||
        !Number.isInteger(rawOperation.pageIndex) ||
        Number(rawOperation.pageIndex) < 0 ||
        Number(rawOperation.pageIndex) >
          ANNOTATION_MUTATION_LIMITS.maxPageIndex ||
        (rawOperation.kind !== "pen" && rawOperation.kind !== "highlighter")
      ) {
        return { ok: false, reason: "Invalid annotation mutation." };
      }
      const normalized = normalizeAnnotationStroke(rawOperation.stroke);
      if (!normalized.ok) {
        return { ok: false, reason: "Invalid annotation stroke." };
      }
      totalPoints += normalized.points;
      if (totalPoints > ANNOTATION_MUTATION_LIMITS.maxPointsPerBatch) {
        return { ok: false, reason: "Annotation mutation is too large." };
      }
      operations.push({
        type: "create",
        annotationId,
        floorId:
          rawOperation.floorId === null
            ? null
            : canonicalUuid(rawOperation.floorId),
        pageIndex: Number(rawOperation.pageIndex),
        kind: rawOperation.kind,
        stroke: normalized.value,
      });
      continue;
    }

    if (
      !isValidAnnotationRevision(rawOperation.expectedRevision) ||
      rawOperation.expectedRevision >
        ANNOTATION_MUTATION_LIMITS.maxExpectedRevision
    ) {
      return { ok: false, reason: "Invalid annotation mutation." };
    }

    if (rawOperation.type === "delete") {
      if (
        !hasOnlyKeys(rawOperation, ["type", "annotationId", "expectedRevision"])
      ) {
        return { ok: false, reason: "Invalid annotation mutation." };
      }
      operations.push({
        type: "delete",
        annotationId,
        expectedRevision: rawOperation.expectedRevision,
      });
      continue;
    }

    if (rawOperation.type === "restore") {
      if (
        !hasOnlyKeys(rawOperation, ["type", "annotationId", "expectedRevision"])
      ) {
        return { ok: false, reason: "Invalid annotation mutation." };
      }
      operations.push({
        type: "restore",
        annotationId,
        expectedRevision: rawOperation.expectedRevision,
      });
      continue;
    }

    if (
      rawOperation.type !== "update" ||
      !hasOnlyKeys(rawOperation, [
        "type",
        "annotationId",
        "expectedRevision",
        "stroke",
      ])
    ) {
      return { ok: false, reason: "Invalid annotation mutation." };
    }
    const normalized = normalizeAnnotationStroke(rawOperation.stroke);
    if (!normalized.ok) {
      return { ok: false, reason: "Invalid annotation stroke." };
    }
    totalPoints += normalized.points;
    if (totalPoints > ANNOTATION_MUTATION_LIMITS.maxPointsPerBatch) {
      return { ok: false, reason: "Annotation mutation is too large." };
    }
    operations.push({
      type: "update",
      annotationId,
      expectedRevision: rawOperation.expectedRevision,
      stroke: normalized.value,
    });
  }

  return {
    ok: true,
    value: {
      walkthroughId: canonicalUuid(input.walkthroughId),
      mutationId: canonicalUuid(input.mutationId),
      operations,
    },
  };
}

/**
 * Equal whatever order the keys come in: the stroke is stored as jsonb, which
 * gives an object's keys back in its own order.
 */
function sameJsonValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => sameJsonValue(value, right[index]))
    );
  }
  if (isRecord(left) && isRecord(right)) {
    const keys = (record: Record<string, unknown>) =>
      Object.keys(record).filter((key) => record[key] !== undefined);
    const leftKeys = keys(left);
    return (
      leftKeys.length === keys(right).length &&
      leftKeys.every((key) => sameJsonValue(left[key], right[key]))
    );
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

export function parseAnnotationMutationResult(
  mutation: CanonicalAnnotationMutation,
  value: unknown,
): AnnotationMutationResult {
  if (
    !isRecord(value) ||
    value.mutationId !== mutation.mutationId ||
    !Array.isArray(value.annotations) ||
    value.annotations.length !== mutation.operations.length
  ) {
    return { ok: false, reason: "Save failed." };
  }

  const annotations: AnnotationMutationRow[] = [];
  for (const [index, rawRow] of value.annotations.entries()) {
    const operation = mutation.operations[index]!;
    if (
      !isRecord(rawRow) ||
      rawRow.id !== operation.annotationId ||
      !isValidAnnotationRevision(rawRow.revision) ||
      rawRow.revision !==
        (operation.type === "create" ? 1 : operation.expectedRevision + 1) ||
      typeof rawRow.updatedAt !== "string" ||
      !Number.isFinite(Date.parse(rawRow.updatedAt)) ||
      !(
        rawRow.deletedAt === null ||
        (typeof rawRow.deletedAt === "string" &&
          Number.isFinite(Date.parse(rawRow.deletedAt)))
      )
    ) {
      return { ok: false, reason: "Save failed." };
    }

    if (
      operation.type === "create" ||
      operation.type === "update" ||
      operation.type === "restore"
    ) {
      if (rawRow.deletedAt !== null) {
        return { ok: false, reason: "Save failed." };
      }
      const stroke = normalizeAnnotationStroke(rawRow.stroke);
      if (
        !stroke.ok ||
        ((operation.type === "create" || operation.type === "update") &&
          !sameJsonValue(stroke.value, operation.stroke))
      ) {
        return { ok: false, reason: "Save failed." };
      }
      annotations.push({
        id: rawRow.id,
        revision: rawRow.revision,
        updatedAt: rawRow.updatedAt,
        deletedAt: rawRow.deletedAt,
        stroke: stroke.value,
      });
    } else {
      if (typeof rawRow.deletedAt !== "string") {
        return { ok: false, reason: "Save failed." };
      }
      annotations.push({
        id: rawRow.id,
        revision: rawRow.revision,
        updatedAt: rawRow.updatedAt,
        deletedAt: rawRow.deletedAt,
      });
    }
  }

  return { ok: true, mutationId: mutation.mutationId, annotations };
}

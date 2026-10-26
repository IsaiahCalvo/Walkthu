import {validShapeStyle, validMeasure, validMeasureScale} from "./annotation-shape";
import { validTextMarkup, type AnnotationTextMarkup } from "@/lib/annotation-text-markup";
import { validTextFormat, type AnnotationText } from "./annotation-text";

export const ANNOTATION_MUTATION_LIMITS = {
  maxOperations: 50,
  maxSegmentsPerStroke: 64,
  maxPolygonsPerStroke: 32,
  maxRingsPerPolygon: 32,
  maxRingsPerStroke: 128,
  maxPointsPerStroke: 10_000,
  maxPointsPerBatch: 20_000,
  maxJsonBytes: 512 * 1024,
  maxColorLength: 16,
  maxWidthPx: 200,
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
  lineStyle?: "solid" | "dashed" | "dotted" | "cloud";
  locked?: boolean;
  order?: number;
  stackOrder?:number;
  text?: AnnotationText;
  textMarkup?: AnnotationTextMarkup;
  shape?: import("@/lib/annotation-shape").AnnotationShape;
  measure?: import("@/lib/annotation-shape").AnnotationMeasure;
  pageScale?: import("@/lib/annotation-shape").MeasureScale;
};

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

function validShape(
  value: unknown,
  geometry: CanonicalAnnotationStroke["geometry"],
): value is NonNullable<CanonicalAnnotationStroke["shape"]> {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["kind", "fillColor", "fillOpacity", "startArrowheadStyle", "arrowheadStyle", "cloudIntensity", "midpoint"]) || !validShapeStyle(value) ||
    geometry.type !== "centerline"
  ) {
    return false;
  }
  if(value.midpoint!==undefined&&(!['line','arrow'].includes(String(value.kind))||!validPoint(value.midpoint)))return false;
  const segments = geometry.segments;
  const closed = ["rect", "ellipse", "polygon"].includes(String(value.kind));
  if (!closed && (value.fillColor !== undefined || value.fillOpacity !== undefined)) return false;
  if (closed && (value.startArrowheadStyle !== undefined || value.arrowheadStyle !== undefined)) return false;
  if (value.kind === "polyline" || value.kind === "polygon") {
    const points = segments[0];
    if (segments.length !== 1 || !points || distinctPointCount(points) < (closed ? 3 : 2)) return false;
    if (!closed) return true;
    const area = points.reduce((sum,p,i) => {const next=points[(i+1)%points.length]!;return sum+p.xPct*next.yPct-next.xPct*p.yPct;},0);
    return points.length >= 4 && samePoint(points[0], points.at(-1)) && Math.abs(area)>1e-10;
  }
  if (value.kind === "line") {
    return (
      segments.length === 1 &&
      segments[0]?.length === 2 &&
      distinctPointCount(segments[0]) === 2
    );
  }
  if (value.kind === "arrow") {
    const shaft = segments[0];
    if (value.arrowheadStyle !== undefined && segments.length === 1) return shaft?.length === 2 && distinctPointCount(shaft) === 2;
    const head = segments[1];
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
      "lineStyle",
      "text",
      "textMarkup",
      "shape",
      "measure",
      "pageScale",
      "locked",
      "order",
      "stackOrder",
    ]) ||
    !Array.isArray(value.points)
  ) {
    return { ok: false };
  }

  if(value.stackOrder!==undefined&&(!Number.isFinite(value.stackOrder)||Math.abs(Number(value.stackOrder))>1_000_000_000))return {ok:false};
  if ((value.locked !== undefined && typeof value.locked !== "boolean") ||
      (value.order !== undefined && (!Number.isSafeInteger(value.order) || Math.abs(Number(value.order)) > 1_000_000_000))) return { ok: false };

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

  if (value.textMarkup !== undefined && (!validTextMarkup(value.textMarkup) || value.text !== undefined || value.shape !== undefined)) return { ok: false };

  if(value.measure!==undefined&&!validMeasure(value.measure,value.shape as CanonicalAnnotationStroke["shape"])) return {ok:false};
  if(value.pageScale!==undefined&&(!validMeasureScale(value.pageScale)||value.shape!==undefined||value.text!==undefined||value.textMarkup!==undefined||value.measure!==undefined||geometry.type!=="centerline"||geometry.segments.length!==1||geometry.segments[0]?.length!==2||value.opacity!==0||value.locked!==true))return {ok:false};
  if(value.lineStyle==="cloud"&&!value.text&&(!value.shape||!["rect","ellipse","polygon","polyline"].includes(String((value.shape as Record<string,unknown>).kind))))return {ok:false};
  if (value.shape !== undefined && !validShape(value.shape, geometry)) {
    return { ok: false };
  }
  if (
    value.lineStyle !== undefined &&
    value.lineStyle !== "solid" &&
    value.lineStyle !== "dashed" &&
    value.lineStyle !== "dotted" &&
    value.lineStyle !== "cloud"
  ) {
    return { ok: false };
  }
  if (value.text !== undefined) {
    if (
      value.shape !== undefined ||
      !isRecord(value.text) ||
      !hasOnlyKeys(value.text, ["kind", "value", "fontSizePx", "format"]) ||
      (value.text.format !== undefined && !validTextFormat(value.text.format)) ||
      (value.text.kind !== "text" && value.text.kind !== "callout") ||
      typeof value.text.value !== "string" ||
      value.text.value.trim().length === 0 ||
      value.text.value.length > 4_000 ||
      !Number.isFinite(value.text.fontSizePx) ||
      Number(value.text.fontSizePx) < 6 ||
      Number(value.text.fontSizePx) > 200 ||
      geometry.type !== "centerline" ||
      (geometry.segments.length !== 1 && !(value.text.kind === "callout" && geometry.segments.length === 2 && geometry.segments[1]?.length === 3)) ||
      geometry.segments[0]?.length !== 5 ||
      !samePoint(geometry.segments[0][0], geometry.segments[0][4])
    ) {
      return { ok: false };
    }
  }

  return {
    ok: true,
    value: {
      ...(value.textMarkup === undefined ? {} : {textMarkup: structuredClone(value.textMarkup as AnnotationTextMarkup)}),
      ...(value.measure === undefined ? {} : {measure: structuredClone(value.measure as import("./annotation-shape").AnnotationMeasure)}),
      ...(value.pageScale === undefined ? {} : {pageScale: structuredClone(value.pageScale as import("./annotation-shape").MeasureScale)}),
      points: points as AnnotationPoint[],
      geometry,
      ...(value.locked === undefined ? {} : {locked: value.locked}),
      ...(value.stackOrder===undefined?{}:{stackOrder:Number(value.stackOrder)}),
      ...(value.order === undefined ? {} : {order: Number(value.order)}),
      color: value.color,
      opacity: Number(value.opacity),
      widthPx: Number(value.widthPx),
      ...(value.lineStyle && value.lineStyle !== "solid"
        ? { lineStyle: value.lineStyle }
        : {}),
      ...(value.text
        ? {
            text: {
              kind: value.text.kind as "text" | "callout",
              value: String(value.text.value),
              fontSizePx: Number(value.text.fontSizePx),
              ...(value.text.format === undefined ? {} : { format: { ...value.text.format } }),
            },
          }
        : {}),
      ...(value.shape === undefined
        ? {}
        : {
            shape: {...value.shape as NonNullable<CanonicalAnnotationStroke["shape"]>},
          }),
    },
    points: pointCount,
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

// JSONB preserves values and array order, but canonicalizes object-key order.
// Comparing serialized strings rejects successful saves with formatted text.
function samePersistedJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && Array.isArray(right) && left.length !== right.length) return false;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every(key => Object.hasOwn(right, key) && samePersistedJson(
    (left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key],
  ));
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
          !samePersistedJson(stroke.value, operation.stroke))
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

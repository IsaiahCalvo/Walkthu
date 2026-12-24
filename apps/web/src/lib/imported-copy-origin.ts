import type { PdfImportedAnnotation } from "@/components/viewer/pdf-imported-annotations";
import { importedPathKind } from "./imported-mark-shape";

type Snapshot = Pick<PdfImportedAnnotation, "id" | "subtype" | "label" | "contents" | "left" | "top" |
  "width" | "height" | "rotation" | "originalRect" | "metadata"> & {
  /** A pen mark's or a line's path, from the corner of its box. */
  geometryPaths?: Path[];
  /** Only for a pen that presses harder: its middle line. geometryPaths is then its filled outline. */
  inkPaths?: Path[];
};
type Path = Array<{ x: number; y: number }>;

export type CopyScope = { walkthroughId: string; floorId: string; assetId: string; sourceAssetId: string };
export type ImportedCopyOrigin = CopyScope & { sourcePageIndex: number; annotation: Snapshot };

export function samePdf(a: CopyScope, b: CopyScope) {
  return a.walkthroughId === b.walkthroughId && a.floorId === b.floorId &&
    a.assetId === b.assetId && a.sourceAssetId === b.sourceAssetId;
}

const MAX_PATHS = 64;
/** The database takes more, but one save may hold no more than 128 KB. */
const MAX_POINTS = 3000;

/** The paths in the mark's box as it is now, with no more points than a save can hold. */
function savedPaths(shape: PdfImportedAnnotation, paths: readonly Path[], points: number): Path[] | undefined {
  if (paths.length === 0 || paths.length > MAX_PATHS) return undefined;
  const box = shape.sourceBox;
  const sx = box && box.width > 0 ? shape.width / box.width : 1;
  const sy = box && box.height > 0 ? shape.height / box.height : 1;
  const placed = paths.map((path) => path.map(({ x, y }) => ({ x: x * sx, y: y * sy })));
  const round = (value: number) => Math.round(value * 100) / 100;
  for (let gap = 0; ; gap = gap ? gap * 1.5 : 0.25) {
    const kept = placed.map((path) => path.filter((point, i) => {
      if (i === 0 || i === path.length - 1 || gap === 0) return true;
      const last = path[i - 1]!;
      // Whole steps along the path, so a slow stretch loses its extra points and a corner stays.
      return Math.floor(lengthTo(path, i) / gap) !== Math.floor((lengthTo(path, i) - Math.hypot(point.x - last.x, point.y - last.y)) / gap);
    }));
    if (kept.reduce((sum, path) => sum + path.length, 0) <= points) {
      return kept.map((path) => path.map(({ x, y }) => ({ x: round(x), y: round(y) })));
    }
  }
}

const lengths = new WeakMap<Path, number[]>();
function lengthTo(path: Path, index: number) {
  let sums = lengths.get(path);
  if (!sums) {
    let sum = 0;
    sums = path.map((point, i) => (sum += i === 0 ? 0 : Math.hypot(point.x - path[i - 1]!.x, point.y - path[i - 1]!.y)));
    lengths.set(path, sums);
  }
  return sums[index]!;
}

function savedGeometry(shape: PdfImportedAnnotation) {
  const kind = importedPathKind(shape.subtype);
  if (/^(square|circle)$/i.test(shape.subtype)) return {};
  if (!kind || kind === "markup") return null;
  const middle = savedPaths(shape, shape.geometryPaths ?? [], MAX_POINTS / 2);
  if (!middle) return null;
  const filled = kind === "ink" ? shape.drawn : undefined;
  const outline = filled && savedPaths(shape, filled.parts.flatMap((part) => part.runs.map(({ points }) => points)), MAX_POINTS);
  return outline
    ? { geometryPaths: outline, inkPaths: middle, metadata: { borderWidth: filled.widthPt } }
    : { geometryPaths: middle };
}

/**
 * What a copy on another page keeps of its source: which mark it was, and its
 * shape. The edit owns the resolved paint and destination geometry, including
 * after a second copy. Undefined for a mark that can't leave its page, such as
 * a stamp: it is drawn from its own page's picture.
 */
export function copyOrigin(scope: CopyScope & { pageIndex: number }, shape: PdfImportedAnnotation): ImportedCopyOrigin | undefined {
  if (shape.copyOrigin) return shape.copyOrigin;
  const geometry = savedGeometry(shape);
  if (!geometry) return undefined;
  const { walkthroughId, floorId, assetId, sourceAssetId, pageIndex } = scope;
  const { subtype, label, contents, left, top, width, height, rotation, originalRect } = shape;
  return { walkthroughId, floorId, assetId, sourceAssetId, sourcePageIndex: pageIndex,
    annotation: { id: shape.copySourceId ?? shape.id, subtype, label, contents, left, top,
      width, height, rotation, originalRect, metadata: {}, ...geometry } };
}

/** The mark a saved copy came from, ready to be drawn. */
export function copiedShape({ annotation }: ImportedCopyOrigin): PdfImportedAnnotation {
  const { left, top, width, height, geometryPaths, inkPaths } = annotation;
  if (!geometryPaths) return annotation;
  const ends = { start: "none", end: "none" } as const;
  return {
    ...annotation,
    sourceBox: { left, top, width, height },
    geometryPaths: inkPaths ?? geometryPaths,
    ...(inkPaths ? {
      drawn: {
        parts: [{ runs: geometryPaths.map((points) => ({ points, closed: true })), stroke: false, fill: true, main: false }],
        widthPt: annotation.metadata.borderWidth || 1, lineStyle: "solid", ends,
      },
    } : {}),
  };
}

function validPaths(value: unknown) {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_PATHS &&
    value.reduce((sum, path) => sum + (Array.isArray(path) ? path.length : Infinity), 0) <= 20_000 &&
    value.every((path) => path.length > 0 && path.every((point: unknown) => {
      if (!point || typeof point !== "object" || Object.keys(point).length !== 2) return false;
      const { x, y } = point as { x: unknown; y: unknown };
      return [x, y].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e9);
    }));
}

export function validCopyOrigin(raw: ImportedCopyOrigin, source: string | undefined, uuid: (v: unknown) => boolean) {
  const bounded = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e9;
  if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 6 ||
      ![raw.walkthroughId, raw.floorId, raw.assetId, raw.sourceAssetId].every(uuid) ||
      !Number.isInteger(raw.sourcePageIndex) || raw.sourcePageIndex < 0 || raw.sourcePageIndex > 9999) return false;
  const a = raw.annotation;
  if (!a || typeof a !== "object") return false;
  const { geometryPaths, inkPaths, ...rest } = a;
  const box = a.subtype === "Square" || a.subtype === "Circle";
  const drawn = ["Ink", "Line", "PolyLine", "Polygon"].includes(a.subtype) && validPaths(geometryPaths) &&
    (inkPaths === undefined || (a.subtype === "Ink" && validPaths(inkPaths)));
  if (box ? geometryPaths !== undefined || inkPaths !== undefined : !drawn) return false;
  return Object.keys(rest).length === 11 && !!source && a.id === source &&
    [a.label, a.contents].every(v => typeof v === "string" && v.length <= 65536 && !v.includes("\0")) &&
    [a.left, a.top, a.width, a.height, a.rotation].every(bounded) &&
    a.width > 0 && a.width <= 100000 && a.height > 0 && a.height <= 100000 &&
    Array.isArray(a.originalRect) && a.originalRect.length === 4 && a.originalRect.every(bounded) &&
    !!a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata) &&
    Object.entries(a.metadata).every(([key, value]) => inkPaths !== undefined && key === "borderWidth" &&
      typeof value === "number" && value > 0 && value <= 1000);
}

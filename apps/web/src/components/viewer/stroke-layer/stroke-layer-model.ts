import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import type { PenType } from "@/lib/markup-geometry/pen-types";
import type { LivePenSample } from "@/lib/markup-geometry/pen-width";
import type { ToolId } from "../viewer-toolbar";
import { isShapeTool, type ShapeToolId } from "./shape-geometry";
import { isClickPathTool } from "./path-tool";
import type { StrokePoint } from "./stroke-path";

// Style defaults — keep in sync with tiptap-drawing-canvas-tools.ts so users
// see the same look in both surfaces.
export const PEN_DEFAULT = {
  color: "#000000",
  opacity: 1,
  widthPx: 2,
} as const;
export const HIGHLIGHTER_DEFAULT = {
  color: "#fde047",
  opacity: 0.4,
  widthPx: 12,
} as const;

// Rate-limit `[draw:canvas:stroke-point]` logs — every 10th point only,
// per the diagnostic seam contract in the plan brief.
export const POINT_LOG_EVERY_N = 10;

export type StrokeKind = "pen" | "highlighter";

export type LiveStroke = {
  // We keep a tiny floor-plan-coord stroke in state per page; only the page
  // whose pointerdown fired gets a non-null entry.
  pageKey: string;
  floorId: string;
  pageIndex: number;
  kind: StrokeKind;
  points: StrokePoint[];
  pointerId: number;
  /** Captured pointer timing/pressure/type per point for Pro & Calligraphy pens. */
  penSamples?: LivePenSample[];
  /** Pen nib style chosen when this stroke started. */
  penType?: PenType;
  /** Finalized per-point width factors (computed on pointerup for variable pens). */
  penWidths?: number[];
  shapeTool?: ShapeToolId | "hyperlink" | "area-redact";
  shapeStroke?: AnnotationStroke;
};

export type StrokeLayerPage = {
  floorId: string;
  pageIndex: number;
  pageKey: string;
};

export type SavedAnnotation = {
  id: string;
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
  kind: StrokeKind;
  stroke: AnnotationStroke;
  revision: number;
  updatedAt: string;
};

export type OptimisticAnnotationPatch = Pick<
  AnnotationRecord,
  "stroke" | "revision" | "updated_at"
>;

export function isDrawingTool(tool: ToolId): tool is StrokeKind {
  return tool === "pen" || tool === "highlighter";
}

export function isStrokeLayerTool(tool: ToolId): boolean {
  return (
    isDrawingTool(tool) ||
    tool === "eraser" ||
    tool === "text" ||
    tool === "callout" ||
    tool === "stamp" ||
    tool === "counter" ||
    tool === "hyperlink" ||
    tool === "text-highlight" ||
    tool === "area-redact" ||
    isShapeTool(tool) ||
    isClickPathTool(tool)
  );
}

export function annotationPageKey(annotation: AnnotationRecord): string {
  return pageKeyFor(annotation.floor_id, annotation.pageIndex);
}

export function pageKeyFor(floorId: string | null, pageIndex: number): string {
  return `${floorId ?? "all"}:${pageIndex}`;
}

export function pageAnnotationsApiUrl({
  walkthroughId,
  floorId,
  pageIndex,
}: {
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
}): string {
  const searchParams = new URLSearchParams({
    floorId: floorId ?? "all",
    pageIndex: String(pageIndex),
  });
  return `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/annotations?${searchParams.toString()}`;
}

export function allAnnotationsApiUrl(walkthroughId: string): string {
  return `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/annotations/all`;
}

// Enumerate all (floorId, pageIndex) pairs. Same as PinLayer.
export function enumerateStrokeLayerPages(
  floors: ReadonlyArray<Pick<FloorRecord, "id">>,
  pageCount: Record<string, number>,
  addedPages: readonly { floorId: string; pageIndex: number }[] = [],
): StrokeLayerPage[] {
  const result: StrokeLayerPage[] = [];
  for (const f of floors) {
    const count = pageCount[f.id] ?? 1;
    for (let i = 0; i < count; i++) {
      result.push({
        floorId: f.id,
        pageIndex: i,
        pageKey: pageKeyFor(f.id, i),
      });
    }
    // Blank pages take marks like any page.
    for (const page of addedPages) {
      if (page.floorId !== f.id) continue;
      result.push({ floorId: f.id, pageIndex: page.pageIndex, pageKey: pageKeyFor(f.id, page.pageIndex) });
    }
  }
  return result;
}

// Merge server-fetched annotations + optimistic adds, minus tombstones.
const isUnsaved = (mark: AnnotationRecord) => mark.id.startsWith("optimistic-");

/**
 * A page's marks in the order the server gives them, the later one on top, so
 * two people see the same mark over the other. A mark not saved yet is on top.
 * Marks saved in one go keep the order they came in.
 */
function inSavedOrder(marks: AnnotationRecord[]): AnnotationRecord[] {
  // The server's own times are all written one way, so they compare as text.
  const later = (a: AnnotationRecord, b: AnnotationRecord) => {
    if (isUnsaved(a) || isUnsaved(b)) return Number(isUnsaved(a)) - Number(isUnsaved(b));
    if (!a.createdAt || !b.createdAt || a.createdAt === b.createdAt) return 0;
    return a.createdAt > b.createdAt ? 1 : -1;
  };
  return marks.every((mark, index) => index === 0 || later(marks[index - 1]!, mark) <= 0)
    ? marks
    : [...marks].sort(later);
}

export function mergeEffectiveAnnotations(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  optimisticAdded: ReadonlyMap<string, AnnotationRecord>,
  optimisticDeleted: ReadonlySet<string>,
  optimisticUpdated: ReadonlyMap<string, OptimisticAnnotationPatch> = new Map(),
): Record<string, AnnotationRecord[]> {
  if (
    optimisticAdded.size === 0 &&
    optimisticDeleted.size === 0 &&
    optimisticUpdated.size === 0
  ) {
    return annotationsByPage;
  }
  const merged: Record<string, AnnotationRecord[]> = {};
  for (const [pageKey, list] of Object.entries(annotationsByPage)) {
    const filtered = optimisticDeleted.size
      ? list.filter((a) => !optimisticDeleted.has(a.id))
      : list;
    merged[pageKey] = filtered.map((annotation) => {
      const patch = optimisticUpdated.get(annotation.id);
      return patch ? { ...annotation, ...patch } : annotation;
    });
  }
  const grown = new Set<string>();
  for (const a of optimisticAdded.values()) {
    // Also one not sent yet, whose Undo knows it by the id it will be saved under.
    if (optimisticDeleted.has(a.id) || optimisticDeleted.has(savedMarkId(a.id))) continue;
    const pageKey = annotationPageKey(a);
    const pageAnnotations = (merged[pageKey] ??= []);
    if (!pageAnnotations.some((existing) => existing.id === a.id)) {
      const patch = optimisticUpdated.get(a.id);
      pageAnnotations.push(patch ? { ...a, ...patch } : a);
      grown.add(pageKey);
    }
  }
  for (const pageKey of grown) merged[pageKey] = inSavedOrder(merged[pageKey]!);
  return merged;
}

/** How marks were before a change, by the id they are saved under. Null: not there yet. */
export type UndoneMarks = ReadonlyMap<string, AnnotationRecord | null>;

/** The id a mark is saved under, also while it is still on its way. */
export const savedMarkId = (id: string) => id.replace(/^optimistic-/, "");

/** One mark, whether its first save has been answered between the two or not. */
export const isSameMark = (a: string | null | undefined, b: string | null | undefined) =>
  Boolean(a && b) && savedMarkId(a!) === savedMarkId(b!);

/** The marks as they were before `changes`, which are in the order they were undone. */
export function withUndoneMarks(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  changes: readonly UndoneMarks[],
): Record<string, AnnotationRecord[]> {
  if (changes.length === 0) return annotationsByPage;
  const before = new Map(changes.flatMap((marks) => [...marks]));
  const back = new Set(before.keys());
  const next: Record<string, AnnotationRecord[]> = {};
  for (const [pageKey, list] of Object.entries(annotationsByPage)) {
    next[pageKey] = list.flatMap((mark) => {
      const old = before.get(savedMarkId(mark.id));
      if (old === undefined) return mark;
      back.delete(savedMarkId(mark.id));
      return old ? { ...mark, stroke: old.stroke } : [];
    });
  }
  for (const id of back) {
    const old = before.get(id);
    if (!old) continue;
    const pageKey = annotationPageKey(old);
    next[pageKey] = inSavedOrder([...(next[pageKey] ?? []), old]);
  }
  return next;
}

export function mergeFetchedAnnotationsByPage(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  pageKey: string,
  annotations: AnnotationRecord[],
): Record<string, AnnotationRecord[]> {
  return {
    ...annotationsByPage,
    [pageKey]: annotations,
  };
}

/** The marks as loaded, with rows read since put over their older copies. */
export function mergeLiveMarks(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  marks: readonly AnnotationRecord[],
): Record<string, AnnotationRecord[]> {
  let next = annotationsByPage;
  for (const mark of marks) {
    const pageKey = annotationPageKey(mark);
    const list = next[pageKey] ?? [];
    const index = list.findIndex(({ id }) => id === mark.id);
    if (index >= 0 && (list[index]!.revision ?? 0) >= (mark.revision ?? 0)) continue;
    next = { ...next, [pageKey]: index < 0 ? inSavedOrder([...list, mark]) : list.map((old) => (old.id === mark.id ? mark : old)) };
  }
  return next;
}

export function annotationIdsForAvailableEvent(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): string[] {
  return Object.values(annotationsByPage).flatMap((annotations) =>
    annotations.filter((annotation) => !annotation.stroke.pageScale).map((annotation) => annotation.id),
  );
}

export function annotationHydrationSummary(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): { totalStrokes: number; pages: number } {
  return {
    totalStrokes: Object.values(annotationsByPage).reduce(
      (n, arr) => n + arr.length,
      0,
    ),
    pages: Object.keys(annotationsByPage).length,
  };
}

export function strokePayloadForLiveStroke(
  stroke: LiveStroke,
  styleOverride?: { color: string; widthPx: number; opacity?: number },
): AnnotationStroke {
  if (stroke.shapeStroke) return stroke.shapeStroke;
  const style = stroke.kind === "pen" ? PEN_DEFAULT : HIGHLIGHTER_DEFAULT;
  const points = stroke.points.map((p) => ({
    xPct: round4(p.xPct),
    yPct: round4(p.yPct),
  }));
  const variablePen =
    stroke.kind === "pen" &&
    (stroke.penType === "pro" || stroke.penType === "calligraphy") &&
    Array.isArray(stroke.penWidths) &&
    stroke.penWidths.length === points.length;
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color: styleOverride?.color ?? style.color,
    opacity: styleOverride?.opacity ?? style.opacity,
    widthPx: styleOverride?.widthPx ?? style.widthPx,
    ...(variablePen ? { penType: stroke.penType, penWidths: stroke.penWidths } : {}),
    lineStyle: "solid",
  };
}

export function optimisticAnnotationRecord({
  id,
  walkthroughId,
  stroke,
  payload,
  updatedAt,
}: {
  id: string;
  walkthroughId: string;
  stroke: LiveStroke;
  payload: AnnotationStroke;
  updatedAt: string;
}): AnnotationRecord {
  return {
    id,
    walkthrough_id: walkthroughId,
    floor_id: stroke.floorId,
    pageIndex: stroke.pageIndex,
    kind: stroke.kind,
    stroke: payload,
    updated_at: updatedAt,
    authorId: OWN_AUTHOR,
    createdAt: updatedAt,
  };
}

/** The saved copy of a mark just drawn here. */
export function savedAnnotationToRecord(
  annotation: SavedAnnotation,
): AnnotationRecord {
  return {
    id: annotation.id,
    walkthrough_id: annotation.walkthroughId,
    floor_id: annotation.floorId,
    pageIndex: annotation.pageIndex,
    kind: annotation.kind,
    stroke: annotation.stroke,
    revision: annotation.revision,
    updated_at: annotation.updatedAt,
    authorId: OWN_AUTHOR,
    createdAt: annotation.updatedAt,
  };
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

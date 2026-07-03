import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord, FloorRecord } from "@/lib/walkthroughs";
import type { ToolId } from "../viewer-toolbar";
import {
  isShapeTool,
  shapeKindForTool,
  type ShapeKind,
} from "./shape-geometry";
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

// Tool opacity is fixed per kind (pen solid, highlighter translucent);
// color and width are user-adjustable via the toolbar pickers.
export function toolOpacityForKind(kind: StrokeKind): number {
  return kind === "highlighter" ? HIGHLIGHTER_DEFAULT.opacity : PEN_DEFAULT.opacity;
}

export type LiveStrokeStyle = {
  color: string;
  widthPx: number;
};

export type LiveStroke = {
  // We keep a tiny floor-plan-coord stroke in state per page; only the page
  // whose pointerdown fired gets a non-null entry.
  pageKey: string;
  floorId: string;
  pageIndex: number;
  // Persistence kind. Shapes persist under "pen" (see `shape` below); the
  // shape marker in the payload is the discriminator at render/read time.
  kind: StrokeKind;
  // For freehand strokes: the accumulated centerline. For shapes: exactly two
  // points — the drag origin and the live cursor — from which the anchor
  // frame is derived (shapeDraftPoints).
  points: StrokePoint[];
  pointerId: number;
  // Captured from the style store at pointerdown so mid-stroke picker
  // changes don't retroactively restyle the in-progress ink.
  style: LiveStrokeStyle;
  // Present when this live stroke is a shape drag (rect/ellipse/line/arrow).
  shape?: ShapeKind;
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
  updatedAt: string;
};

export function isDrawingTool(tool: ToolId): tool is StrokeKind {
  return tool === "pen" || tool === "highlighter";
}

// Shape tools engage the stroke overlay's pointer capture like a drawing tool,
// but produce a click-drag shape rather than a freehand centerline.
export function isShapeLayerTool(tool: ToolId): boolean {
  return isShapeTool(tool);
}

export function isStrokeLayerTool(tool: ToolId): boolean {
  return isDrawingTool(tool) || tool === "eraser" || isShapeLayerTool(tool);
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

// Enumerate all (floorId, pageIndex) pairs. Same as PinLayer.
export function enumerateStrokeLayerPages(
  floors: ReadonlyArray<Pick<FloorRecord, "id">>,
  pageCount: Record<string, number>,
): StrokeLayerPage[] {
  const result: StrokeLayerPage[] = [];
  for (const f of floors) {
    const count = pageCount[f.id] ?? 1;
    for (let i = 0; i < count; i++) {
      result.push({ floorId: f.id, pageIndex: i, pageKey: pageKeyFor(f.id, i) });
    }
  }
  return result;
}

// Merge server-fetched annotations + optimistic adds, minus tombstones.
export function mergeEffectiveAnnotations(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  optimisticAdded: ReadonlyMap<string, AnnotationRecord>,
  optimisticDeleted: ReadonlySet<string>,
): Record<string, AnnotationRecord[]> {
  if (optimisticAdded.size === 0 && optimisticDeleted.size === 0) {
    return annotationsByPage;
  }
  const merged: Record<string, AnnotationRecord[]> = {};
  for (const [pageKey, list] of Object.entries(annotationsByPage)) {
    const filtered = optimisticDeleted.size
      ? list.filter((a) => !optimisticDeleted.has(a.id))
      : list;
    merged[pageKey] = filtered;
  }
  for (const a of optimisticAdded.values()) {
    if (optimisticDeleted.has(a.id)) continue;
    const pageKey = annotationPageKey(a);
    const pageAnnotations = (merged[pageKey] ??= []);
    if (!pageAnnotations.some((existing) => existing.id === a.id)) {
      pageAnnotations.push(a);
    }
  }
  return merged;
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

export function annotationIdsForAvailableEvent(
  annotationsByPage: Record<string, AnnotationRecord[]>,
): string[] {
  return Object.values(annotationsByPage).flatMap((annotations) =>
    annotations.map((annotation) => annotation.id),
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
): AnnotationStroke {
  const fallback = stroke.kind === "pen" ? PEN_DEFAULT : HIGHLIGHTER_DEFAULT;
  const color =
    typeof stroke.style?.color === "string" && stroke.style.color
      ? stroke.style.color
      : fallback.color;
  const widthPx =
    Number.isFinite(stroke.style?.widthPx) && stroke.style.widthPx > 0
      ? stroke.style.widthPx
      : fallback.widthPx;
  const base = {
    points: stroke.points.map((p) => ({
      xPct: round4(p.xPct),
      yPct: round4(p.yPct),
    })),
    color,
    opacity: toolOpacityForKind(stroke.kind),
    widthPx,
  };
  // Shape drags carry their finished anchor frame in `points`; stamp the shape
  // marker so the payload persists (under kind='pen') as a shape stroke.
  if (stroke.shape) {
    return { ...base, opacity: 1, shape: { kind: stroke.shape } };
  }
  return base;
}

// Shape live-stroke factory: shapes only track the drag origin + current
// cursor; the anchor frame is derived at render/finalize via shapeDraftPoints.
export function liveStrokeForShapeTool(
  tool: ToolId,
  base: Omit<LiveStroke, "kind" | "shape">,
): LiveStroke | null {
  const shape = shapeKindForTool(tool);
  if (!shape) return null;
  // Persist under "pen"; the shape marker discriminates the payload.
  return { ...base, kind: "pen", shape };
}

// --- Outline (post-erase) helpers -----------------------------------------
//
// The read-model's AnnotationRecord["stroke"] type predates the outline
// variant, but the JSONB passes through the mapper untouched, so at render
// time we narrow the raw payload here instead of widening the read-model
// type (that module has a separate owner).

export function strokeOutlineRings(
  stroke: AnnotationRecord["stroke"],
): StrokePoint[][] | null {
  const outline = (stroke as AnnotationStroke).outline;
  if (!outline || !Array.isArray(outline.rings) || outline.rings.length === 0) {
    return null;
  }
  const rings = outline.rings.filter(
    (ring) => Array.isArray(ring) && ring.length >= 3,
  );
  return rings.length > 0 ? rings : null;
}

export function fragmentStrokePayload({
  source,
  points,
  rings,
}: {
  source: AnnotationRecord["stroke"];
  points: StrokePoint[];
  rings: StrokePoint[][];
}): AnnotationStroke {
  return {
    points,
    color: source.color,
    opacity: source.opacity,
    widthPx: source.widthPx,
    outline: { rings },
  };
}

export function fragmentAnnotationRecord({
  id,
  source,
  stroke,
  updatedAt,
}: {
  id: string;
  source: AnnotationRecord;
  stroke: AnnotationStroke;
  updatedAt: string;
}): AnnotationRecord {
  return {
    id,
    walkthrough_id: source.walkthrough_id,
    floor_id: source.floor_id,
    pageIndex: source.pageIndex,
    kind: source.kind,
    stroke: stroke as AnnotationRecord["stroke"],
    updated_at: updatedAt,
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
  };
}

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
    updated_at: annotation.updatedAt,
  };
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { canonicalGeometry } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

export type AnnotationClipboard = {
  annotations: AnnotationRecord[];
  width: number;
  height: number;
  cut: boolean;
};
let clipboard: AnnotationClipboard | null = null;
const listeners = new Set<() => void>();
export const annotationClipboardStore = {
  getSnapshot: () => clipboard,
  getServerSnapshot: () => null,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set: (value: AnnotationClipboard | null) => {
    clipboard = value ? structuredClone(value) : null;
    listeners.forEach((listener) => listener());
  },
};

export function positionedCopies(
  source: AnnotationClipboard,
  width: number,
  height: number,
  center: { x: number; y: number } | null,
  offset = 16,
): AnnotationStroke[] | null {
  if (!(source.width > 0 && source.height > 0 && width > 0 && height > 0))
    return null;
  const geometries = source.annotations.map((annotation) =>
    canonicalGeometry(annotation.stroke),
  );
  if (geometries.some((g) => !g)) return null;
  const points = geometries.flatMap((g) =>
    g!.type === "centerline" ? g!.segments.flat() : g!.polygons.flat(2),
  );
  if (!points.length || points.length > 20_000 || source.annotations.length > 50) return null;
  const left = Math.min(...points.map((p) => p.xPct * source.width)),
    right = Math.max(...points.map((p) => p.xPct * source.width));
  const top = Math.min(...points.map((p) => p.yPct * source.height)),
    bottom = Math.max(...points.map((p) => p.yPct * source.height));
  const scale = Math.min(
    1,
    width / Math.max(1, right - left),
    height / Math.max(1, bottom - top),
  );
  const targetLeft = Math.max(
    0,
    Math.min(
      width - (right - left) * scale,
      center ? center.x - ((right - left) * scale) / 2 : left + offset,
    ),
  );
  const targetTop = Math.max(
    0,
    Math.min(
      height - (bottom - top) * scale,
      center ? center.y - ((bottom - top) * scale) / 2 : top + offset,
    ),
  );
  const map = (p: StrokePoint) => ({
    xPct: Math.max(
      0,
      Math.min(
        1,
        (targetLeft + (p.xPct * source.width - left) * scale) / width,
      ),
    ),
    yPct: Math.max(
      0,
      Math.min(
        1,
        (targetTop + (p.yPct * source.height - top) * scale) / height,
      ),
    ),
  });
  return source.annotations.map((annotation, index) => {
    const g = geometries[index]!;
    const geometry =
      g.type === "centerline"
        ? {
            type: "centerline" as const,
            segments: g.segments.map((s) => s.map(map)),
          }
        : {
            type: "outline" as const,
            polygons: g.polygons.map((p) => p.map((r) => r.map(map))),
          };
    const mirror =
      geometry.type === "centerline"
        ? geometry.segments[0]!
        : geometry.polygons[0]![0]!;
    return {
      ...structuredClone(annotation.stroke),
      geometry,
      points: mirror,
      locked: false,
    };
  });
}

const handled = new WeakMap<KeyboardEvent, ReadonlySet<string>>();
export function markAnnotationKeyHandled(event: KeyboardEvent, ids: string[]) {
  handled.set(event, new Set(ids));
}
export function annotationKeyWasHandled(event: KeyboardEvent, id: string) {
  return handled.get(event)?.has(id) ?? false;
}

export function rankedAnnotations(annotations: readonly AnnotationRecord[]) {
  return annotations
    .map((annotation, index) => ({
      annotation,
      rank: annotation.stroke.order ?? index * 1024,
    }))
    .sort((a, b) => a.rank - b.rank);
}

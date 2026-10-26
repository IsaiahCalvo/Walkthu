import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { selectionBBox } from "../selection/stroke-selection-model";
import { drawSnapEventOptions, resolveDrawSnap, type SnapEvent, type SnapPoint } from "../survey/view-options/utils/drawSnap";
import { isAnnotationSnapFree, type SnapBox } from "../survey/view-options/utils/snapGuides";
import { calloutBoxStroke } from "./callout-geometry";
import { canonicalGeometry } from "./geometry-eraser";
import type { StrokePoint } from "./stroke-path";

type SnapAnnotation = { id: string; stroke: AnnotationStroke };
export type VertexSnapProps = {
  snapAnnotations?: SnapAnnotation[];
  onSnap?: (endpoint: (SnapPoint & { coarse?: boolean }) | null) => void;
};

export function isSnappableStroke(stroke: AnnotationStroke) {
  return Boolean(stroke.shape || stroke.text);
}

export function annotationSnapTargets(annotations: SnapAnnotation[], excludeId: string | null, width: number, height: number): SnapBox[] {
  return annotations.flatMap(annotation => {
    if (annotation.id === excludeId || !isSnappableStroke(annotation.stroke)) return [];
    const box = selectionBBox(calloutBoxStroke(annotation.stroke), width, height);
    return box ? [box] : [];
  });
}

// Host strokes already store final page coordinates. No Fabric object transform
// is needed when collecting endpoints and rectangle corners for Survey's math.
export function annotationSnapEndpoints(annotations: SnapAnnotation[], width: number, height: number) {
  return annotations.flatMap(({ stroke }) => {
    if (!stroke.shape || stroke.shape.kind === "ellipse") return [];
    const geometry = canonicalGeometry(stroke);
    const points = geometry?.type === "centerline" ? geometry.segments[0] ?? [] : [];
    return points.map(point => ({ x: point.xPct * width, y: point.yPct * height }));
  });
}

export function snapShapePoint(anchor: StrokePoint | null, point: StrokePoint, annotations: SnapAnnotation[], width: number, height: number, inverseScale: number, event: SnapEvent) {
  const result = snapAnnotationVertex(anchor ? { x: anchor.xPct * width, y: anchor.yPct * height } : null, { x: point.xPct * width, y: point.yPct * height }, annotationSnapEndpoints(annotations, width, height), inverseScale, event);
  return { point: { xPct: result.point.x / width, yPct: result.point.y / height }, endpoint: result.endpoint };
}

export function snapAnnotationVertex(anchor: SnapPoint | null, point: SnapPoint, candidates: SnapPoint[], inverseScale: number, event: SnapEvent) {
  const free = isAnnotationSnapFree(event);
  const options = drawSnapEventOptions(event, inverseScale);
  return resolveDrawSnap(anchor, point, {
    ...options,
    angleAssistDeg: free ? 0 : options.angleAssistDeg,
    endpointSnap: !free,
    candidates: free ? [] : candidates,
  });
}

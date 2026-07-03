// Pure model for stroke selection/transform: converting stroke percent
// geometry into the page-px space the transform math runs in, rewriting the
// stroke payload after a committed transform, and applying optimistic
// geometry overrides over the effective annotation read state.

import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { strokeOutlineRings } from "../stroke-layer/stroke-layer-model";
import { pointsBBox } from "./selection-bbox";
import {
  applyTransformToPoint,
  clampInverseScale,
  type BBox,
  type LiveTransform,
  type PixelPoint,
} from "./selection-transform-math";

export type SelectableStrokeMember = {
  id: string;
  record: AnnotationRecord;
  /** Centerline points in page px. */
  points: PixelPoint[];
  /** Outline rings in page px (post-erase filled strokes), else null. */
  rings: PixelPoint[][] | null;
  widthPx: number;
  bbox: BBox;
};

export function isOptimisticAnnotationId(id: string): boolean {
  return id.startsWith("optimistic-");
}

function toPixelPoints(
  points: ReadonlyArray<{ xPct: number; yPct: number }>,
  pageW: number,
  pageH: number,
): PixelPoint[] {
  const result: PixelPoint[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.xPct) || !Number.isFinite(p.yPct)) continue;
    result.push({ x: p.xPct * pageW, y: p.yPct * pageH });
  }
  return result;
}

/**
 * Build the transformable member list for one page. Optimistic strokes are
 * excluded — their server row doesn't exist yet, so a geometry update has
 * nothing to persist against (same rule as marquee selection).
 *
 * `inverseScale` feeds the bbox ink padding: strokes draw with
 * non-scaling-stroke, so their painted ribbon is widthPx SCREEN px, which is
 * widthPx * inverseScale page px.
 */
export function selectableStrokeMembers({
  annotations,
  pageW,
  pageH,
  inverseScale = 1,
}: {
  annotations: ReadonlyArray<AnnotationRecord>;
  pageW: number;
  pageH: number;
  inverseScale?: number;
}): SelectableStrokeMember[] {
  if (pageW <= 0 || pageH <= 0) return [];
  const members: SelectableStrokeMember[] = [];
  const inkScale = clampInverseScale(inverseScale);
  for (const record of annotations) {
    if (isOptimisticAnnotationId(record.id)) continue;
    const points = toPixelPoints(record.stroke.points, pageW, pageH);
    const outline = strokeOutlineRings(record.stroke);
    const rings = outline
      ? outline.map((ring) => toPixelPoints(ring, pageW, pageH))
      : null;
    const widthPx = Number.isFinite(record.stroke.widthPx)
      ? record.stroke.widthPx
      : 0;
    const bbox = pointsBBox(
      rings ? [points, ...rings] : [points],
      (widthPx / 2) * inkScale,
    );
    if (!bbox) continue;
    members.push({ id: record.id, record, points, rings, widthPx, bbox });
  }
  return members;
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function transformToPct(
  points: ReadonlyArray<PixelPoint>,
  transform: LiveTransform,
  pageW: number,
  pageH: number,
): Array<{ xPct: number; yPct: number }> {
  return points.map((p) => {
    const moved = applyTransformToPoint(p, transform);
    return {
      // Server validation requires [0,1]; a rotation near the page edge can
      // push points past it, so clamp rather than reject the whole commit.
      xPct: round4(clampUnit(moved.x / pageW)),
      yPct: round4(clampUnit(moved.y / pageH)),
    };
  });
}

/**
 * Rewrite a member's stroke payload with the committed transform applied to
 * the centerline points AND the outline rings. Style fields pass through
 * unchanged (transforms never restyle ink).
 */
export function transformedStrokePayload({
  member,
  transform,
  pageW,
  pageH,
}: {
  member: SelectableStrokeMember;
  transform: LiveTransform;
  pageW: number;
  pageH: number;
}): AnnotationStroke {
  const stroke = member.record.stroke as AnnotationStroke;
  const payload: AnnotationStroke = {
    points: transformToPct(member.points, transform, pageW, pageH),
    color: stroke.color,
    opacity: stroke.opacity,
    widthPx: stroke.widthPx,
  };
  if (member.rings) {
    payload.outline = {
      rings: member.rings.map((ring) =>
        transformToPct(ring, transform, pageW, pageH),
      ),
    };
  }
  // Shapes carry their anchor frame in `points`, which the affine map above
  // already transformed (an affine image of a rect/ellipse frame is still a
  // valid frame). Preserve the discriminator so it stays a shape.
  if (stroke.shape) {
    payload.shape = { kind: stroke.shape.kind };
  }
  return payload;
}

/**
 * Overlay optimistic geometry rewrites (in-flight / confirmed transform
 * commits) onto the effective annotations map. No-op when there are no
 * overrides so referential equality is preserved for memoized consumers.
 */
export function applyGeometryOverrides(
  annotationsByPage: Record<string, AnnotationRecord[]>,
  overrides: ReadonlyMap<string, AnnotationStroke>,
): Record<string, AnnotationRecord[]> {
  if (overrides.size === 0) return annotationsByPage;
  const result: Record<string, AnnotationRecord[]> = {};
  for (const [pageKey, list] of Object.entries(annotationsByPage)) {
    result[pageKey] = list.map((record) => {
      const override = overrides.get(record.id);
      if (!override) return record;
      return { ...record, stroke: override as AnnotationRecord["stroke"] };
    });
  }
  return result;
}

// The lines are worked out here once, in page points, already cut to the
// shape's outline, so the page and the PDF export draw the same segments.
// Survey's own hatchLines.js lays them out from the shape itself: the gap at
// each edge is the gap between two lines, a cloud's lines run into its bumps,
// and they turn with the shape.

import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { HATCH_ANGLES, hatchLines } from "@/vendor/survey-viewer/src/utils/hatchLines.js";
import { DEFAULT_CLOUD_INTENSITY, cloudCommands, sampleCloudCommands } from "./cloud";
import { HATCH_LINE_WIDTH_PT, HATCH_SPACING_PT, isHatchPattern, type HATCH_SHAPE_KINDS, type HatchPattern } from "./hatch";

type Pct = { xPct: number; yPct: number };
type Pt = { x: number; y: number };

export type HatchOutline = {
  /** How far clockwise the shape is turned: its lines turn with it. */
  turnDeg?: number;
  /** How thick the shape's own border is, in the outline's units. */
  border?: number;
  /** The outline is a cloud's bumps, which cross where two meet. */
  cloud?: boolean;
};

/** A cloud's edge as one closed ring, bump after bump. */
export function cloudOutlineRing(commands: Parameters<typeof sampleCloudCommands>[0]): Pt[] {
  return sampleCloudCommands(commands, 4).flat();
}

/** The pattern's lines inside a closed outline given in points, y running down. */
export function hatchLinesInside(
  ring: readonly Pt[],
  pattern: HatchPattern | "none" | undefined,
  { turnDeg = 0, border = 0, cloud = false }: HatchOutline = {},
): Array<[Pt, Pt]> {
  if (!isHatchPattern(pattern)) return [];
  const pts = ring.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const first = pts[0];
  const last = pts.at(-1);
  if (pts.length > 1 && first!.x === last!.x && first!.y === last!.y) pts.pop();
  return hatchLines(pts, HATCH_ANGLES[pattern], {
    turn: turnDeg,
    spacing: HATCH_SPACING_PT,
    border,
    line: HATCH_LINE_WIDTH_PT,
    solid: cloud,
  }).map(({ x1, y1, x2, y2 }) => [{ x: x1, y: y1 }, { x: x2, y: y2 }]);
}

/** How a mark's own hatch is laid out: what its saved stroke says of the shape. */
export type HatchShape = {
  turnDeg?: number;
  /** The border's width in page points. */
  borderPt?: number;
  /** Its bumps, when the border is a cloud. */
  cloud?: { kind: (typeof HATCH_SHAPE_KINDS)[number]; intensity?: number };
};

/** The same, read off a saved stroke. */
export function strokeHatchShape(
  stroke: Pick<AnnotationStroke, "shape" | "widthPx" | "lineStyle" | "rotationDeg">,
): HatchShape {
  const kind = stroke.shape?.kind;
  return {
    turnDeg: stroke.rotationDeg ?? 0,
    // Marks store their width in page px: 1 px is 0.75 pt.
    borderPt: stroke.widthPx * 0.75,
    ...(stroke.lineStyle === "cloud" && (kind === "rect" || kind === "ellipse" || kind === "polygon")
      ? { cloud: { kind, intensity: stroke.shape?.cloudIntensity } }
      : {}),
  };
}

/**
 * The pattern's segments cut to the closed outline `ring` (page fractions),
 * on a page of `widthPt` x `heightPt`. Returned as page fractions, two points
 * per segment.
 */
export function hatchSegments(
  ring: readonly Pct[],
  pattern: HatchPattern,
  widthPt: number,
  heightPt: number,
  { turnDeg = 0, borderPt = 0, cloud }: HatchShape = {},
): Array<[Pct, Pct]> {
  if (!(widthPt > 0) || !(heightPt > 0)) return [];
  const corners = ring.map((p) => ({ x: p.xPct * widthPt, y: p.yPct * heightPt }));
  const crowns = cloud
    ? cloudCommands(cloud.kind, corners, cloud.intensity ?? DEFAULT_CLOUD_INTENSITY, borderPt, 1)
    : null;
  const toPct = (p: Pt): Pct => ({
    xPct: Math.round((p.x / widthPt) * 1e6) / 1e6,
    yPct: Math.round((p.y / heightPt) * 1e6) / 1e6,
  });
  return hatchLinesInside(crowns ? cloudOutlineRing(crowns) : corners, pattern, {
    turnDeg,
    border: borderPt,
    cloud: crowns !== null,
  }).map(([a, b]) => [toPct(a), toPct(b)]);
}

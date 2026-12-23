import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { normalizeAnnotationStroke, type ArrowheadStyle } from "@/lib/annotation-mutation";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import { arrowheadFields, cloudFields, fillFields, hatchFields } from "./shape-geometry";
import { SPLINE_STEP, sampleSplinePercent } from "./poly-spline";
import type { StrokePoint } from "./stroke-path";
import { isMeasureTool, type MeasureToolId } from "./measure-tool";

/**
 * Polyline and polygon: click to add corners, double-click or Enter to
 * finish, Escape to cancel. They save as one straight-edged centerline
 * tagged shape.kind "polyline" or "polygon", the format the database has
 * accepted since 20261024190000_survey_shape_measure_validation (a polygon
 * must close on its first corner and enclose some area).
 */
// Cloud is Survey's own tool: a polygon drawn with the cloud line.
export const PATH_TOOL_IDS = ["shape-polyline", "shape-polygon", "shape-cloud"] as const;
export type PathToolId = (typeof PATH_TOOL_IDS)[number];

/** A click this close to the first corner closes a polygon. */
export const PATH_CLOSE_SNAP_PX = 10;
/** A click this close to the last corner is the same corner (double-click). */
const PATH_DUPLICATE_PX = 3;
export const PATH_MAX_POINTS = 500;

/** Tools drawn by clicking corners: the two shapes and the two measures. */
export type ClickPathTool = PathToolId | MeasureToolId;

export type PathDraft = {
  tool: ClickPathTool;
  points: StrokePoint[];
  /** Ended by a click on its first corner. */
  closed?: true;
};

export function isPathTool(tool: string): tool is PathToolId {
  return (PATH_TOOL_IDS as readonly string[]).includes(tool);
}

export function isClickPathTool(tool: string): tool is ClickPathTool {
  return isPathTool(tool) || isMeasureTool(tool);
}

/** Closed shapes and closed measurements finish when clicked on their first corner. */
export function closesRing(tool: ClickPathTool) {
  return tool === "shape-polygon" || tool === "shape-cloud" || tool === "measure-area" || tool === "measure-perimeter";
}

/** Minimum distinct corners required before a path or measurement can finish. */
export function minPathCorners(tool: ClickPathTool) {
  return closesRing(tool) || tool === "measure-angle" ? 3 : 2;
}

function distancePx(a: StrokePoint, b: StrokePoint, w: number, h: number) {
  return Math.hypot((a.xPct - b.xPct) * w, (a.yPct - b.yPct) * h);
}

function clampUnit(value: number) {
  return Math.min(1, Math.max(0, value));
}

/** Holds Shift: snap the new edge to the nearest 45° from the last corner. */
export function constrainPathPoint(
  from: StrokePoint,
  to: StrokePoint,
  pageWidth: number,
  pageHeight: number,
): StrokePoint {
  const dx = (to.xPct - from.xPct) * pageWidth;
  const dy = (to.yPct - from.yPct) * pageHeight;
  const length = Math.hypot(dx, dy);
  if (length === 0) return to;
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return {
    xPct: clampUnit(from.xPct + (Math.cos(angle) * length) / pageWidth),
    yPct: clampUnit(from.yPct + (Math.sin(angle) * length) / pageHeight),
  };
}

export type PathClickResult =
  | { type: "continue"; draft: PathDraft }
  | { type: "finish"; draft: PathDraft };

/**
 * One click with a path tool. A click on the last corner (the second half
 * of a double-click) finishes; a polygon click on its first corner closes.
 */
export function addPathClick(
  draft: PathDraft | null,
  tool: ClickPathTool,
  rawPoint: StrokePoint,
  {
    pageWidth,
    pageHeight,
    constrain = false,
  }: { pageWidth: number; pageHeight: number; constrain?: boolean },
): PathClickResult {
  if (!draft || draft.tool !== tool || draft.points.length === 0) {
    return { type: "continue", draft: { tool, points: [rawPoint] } };
  }
  const last = draft.points[draft.points.length - 1]!;
  const point = constrain
    ? constrainPathPoint(last, rawPoint, pageWidth, pageHeight)
    : rawPoint;
  const first = draft.points[0]!;
  if (
    closesRing(tool) &&
    draft.points.length >= 3 &&
    distancePx(first, rawPoint, pageWidth, pageHeight) <= PATH_CLOSE_SNAP_PX
  ) {
    return { type: "finish", draft: { ...draft, closed: true } };
  }
  if (distancePx(last, point, pageWidth, pageHeight) <= PATH_DUPLICATE_PX) {
    // An angle requires 3 distinct clicks and finishes automatically on the 3rd,
    // so a duplicate tap on click 1 or 2 must keep the draft open.
    if (tool === "measure-angle") {
      return { type: "continue", draft };
    }
    return { type: "finish", draft };
  }
  const points = [...draft.points, point];
  if (tool === "measure-angle" && points.length >= 3) {
    return { type: "finish", draft: { tool, points: points.slice(0, 3) } };
  }
  if (tool === "measure-length") {
    return { type: "finish", draft: { tool, points } };
  }
  if (points.length >= PATH_MAX_POINTS) {
    return { type: "finish", draft: { tool, points } };
  }
  return { type: "continue", draft: { tool, points } };
}

/**
 * The Cloud tool dragged like the Rectangle: the box from corner to corner,
 * a square with Shift. As in Survey, where Cloud is a dragged box.
 */
export function cloudBoxDraft(
  from: StrokePoint,
  to: StrokePoint,
  { pageWidth, pageHeight, square = false }: { pageWidth: number; pageHeight: number; square?: boolean },
): PathDraft {
  let end = to;
  if (square) {
    const dx = (to.xPct - from.xPct) * pageWidth;
    const dy = (to.yPct - from.yPct) * pageHeight;
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    end = {
      xPct: clampUnit(from.xPct + (Math.sign(dx) * side) / pageWidth),
      yPct: clampUnit(from.yPct + (Math.sign(dy) * side) / pageHeight),
    };
  }
  return {
    tool: "shape-cloud",
    points: [from, { xPct: end.xPct, yPct: from.yPct }, end, { xPct: from.xPct, yPct: end.yPct }],
  };
}

/** The corners plus the rubber-band edge to the pointer, for the preview. */
export function pathPreviewPoints(
  draft: PathDraft,
  hover: StrokePoint | null,
  {
    pageWidth,
    pageHeight,
    constrain = false,
  }: { pageWidth: number; pageHeight: number; constrain?: boolean },
): StrokePoint[] {
  if (!hover || draft.points.length === 0) return draft.points;
  const last = draft.points[draft.points.length - 1]!;
  const point = constrain
    ? constrainPathPoint(last, hover, pageWidth, pageHeight)
    : hover;
  return [...draft.points, point];
}

function distinctCount(points: StrokePoint[]) {
  return new Set(points.map((point) => `${point.xPct}:${point.yPct}`)).size;
}

/** The saved stroke, or null when the path is too short to keep. */
export function pathDraftStroke({
  draft,
  color,
  widthPx,
  lineStyle = "solid",
  startArrowhead,
  endArrowhead,
  fillColor,
  fillOpacity,
  cloudIntensity,
  hatch,
  curved = false,
  frame,
}: {
  draft: PathDraft;
  color: string;
  widthPx: number;
  lineStyle?: "solid" | "dashed" | "dotted" | "longDash" | "dashDot" | "cloud";
  startArrowhead?: ArrowheadStyle;
  endArrowhead?: ArrowheadStyle;
  fillColor?: string;
  fillOpacity?: number;
  cloudIntensity?: number;
  /** Line pattern inside a polygon. */
  hatch?: HatchPattern;
  /** A polyline bends smoothly through its corners (three or more). */
  curved?: boolean;
  /** The page in any unit, for drawing a curve. */
  frame?: { width: number; height: number };
}): AnnotationStroke | null {
  const corners = draft.points.slice(0, PATH_MAX_POINTS - 1);
  const distinct = distinctCount(corners);
  const isPolygon = closesRing(draft.tool);
  if (isPolygon ? distinct < 3 : distinct < 2) return null;
  const curve = curved && !isPolygon && distinct >= 3;
  const points = isPolygon
    ? [...corners, corners[0]!]
    : curve
      ? sampleSplinePercent(corners, SPLINE_STEP, frame?.width || 1, frame?.height || 1)
      : corners;
  const stroke = {
    points,
    geometry: { type: "centerline", segments: [points] },
    color,
    opacity: 1,
    widthPx,
    lineStyle,
    shape: isPolygon
      ? {
          kind: "polygon" as const,
          ...fillFields("polygon", fillColor, fillOpacity),
          ...hatchFields("polygon", hatch),
          ...cloudFields(lineStyle, cloudIntensity),
        }
      : {
          kind: "polyline" as const,
          ...arrowheadFields(startArrowhead, endArrowhead),
          ...cloudFields(lineStyle, cloudIntensity),
          ...(curve ? { spline: { step: SPLINE_STEP } } : {}),
        },
  } satisfies AnnotationStroke;
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.value : null;
}

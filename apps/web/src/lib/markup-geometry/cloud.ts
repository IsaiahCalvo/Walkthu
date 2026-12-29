import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import {
  buildCloudRenderPaths,
  cloudCommandsToPathData,
  ellipseCloudPoints,
  type CloudCommand,
} from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";

/**
 * Revision clouds, drawn by Survey's own cloud engine (vendored) so a cloud
 * here has the same crowns as one drawn in Survey. Scallop size is in PDF
 * points: `unitScale` is how many drawing units make one point.
 */
export type CloudPoint = { x: number; y: number };
export const DEFAULT_CLOUD_INTENSITY = 2;

type CloudKind = "rect" | "ellipse" | "polygon" | "polyline";

export function isCloudStroke(
  stroke: Pick<AnnotationStroke, "lineStyle" | "shape" | "geometry">,
): stroke is typeof stroke & { shape: { kind: CloudKind } } {
  const kind = stroke.shape?.kind;
  return (
    stroke.lineStyle === "cloud" &&
    stroke.geometry?.type === "centerline" &&
    (kind === "rect" || kind === "ellipse" || kind === "polygon" || kind === "polyline")
  );
}

/**
 * The points a cloud's crowns run along. A curved polyline keeps its curve as
 * many short steps, and a crown on each step is too small to see, so the
 * crowns run from corner to corner, as in Survey.
 */
export function cloudRing<T>(points: readonly T[], shape: { kind?: string; spline?: { step: number } } | null | undefined): T[] {
  const step = shape?.kind === "polyline" ? shape.spline?.step ?? 0 : 0;
  if (!Number.isInteger(step) || step < 2 || points.length < step + 1 || (points.length - 1) % step !== 0) return points.slice();
  return points.filter((_, index) => index % step === 0);
}

function bounds(points: CloudPoint[]) {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/**
 * The cloud's crowns as absolute M/C commands, or null. `points` is the
 * stroke's first segment in drawing units (a closed ring repeats its first
 * point; that repeat is dropped here).
 */
export function cloudCommands(
  kind: CloudKind,
  points: CloudPoint[],
  intensity: number,
  strokeWidth: number,
  unitScale: number,
): CloudCommand[] | null {
  return cloudPaths(kind, points, intensity, strokeWidth, unitScale, false)?.outline ?? null;
}

/** The closed scalloped region inside a cloud (for its fill), or null. */
export function cloudFillCommands(
  kind: CloudKind,
  points: CloudPoint[],
  intensity: number,
  strokeWidth: number,
  unitScale: number,
): CloudCommand[] | null {
  if (kind === "polyline") return null;
  return cloudPaths(kind, points, intensity, strokeWidth, unitScale, true)?.fill ?? null;
}

function cloudPaths(
  kind: CloudKind,
  points: CloudPoint[],
  intensity: number,
  strokeWidth: number,
  unitScale: number,
  fill: boolean,
): { outline: CloudCommand[]; fill: CloudCommand[] | null } | null {
  let corners = points.slice();
  const first = corners[0];
  const last = corners.at(-1);
  if (kind !== "polyline" && first && last && corners.length > 1) {
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) corners.pop();
  }
  if (kind === "ellipse") {
    const box = bounds(corners);
    if (!(box.width > 0) || !(box.height > 0)) return null;
    corners = ellipseCloudPoints(box.left, box.top, box.width, box.height);
  }
  if (corners.length < (kind === "polyline" ? 2 : 3)) return null;
  try {
    const paths = buildCloudRenderPaths(
      corners,
      intensity,
      strokeWidth,
      unitScale > 0 && Number.isFinite(unitScale) ? unitScale : 1,
      kind,
      { fill },
    );
    return paths?.outline.length ? { outline: paths.outline, fill: paths.fill } : null;
  } catch {
    return null;
  }
}

export function cloudPathData(commands: CloudCommand[]) {
  return cloudCommandsToPathData(commands);
}

/** Cloud crowns flattened to polylines (for a PDF /InkList). */
export function sampleCloudCommands(commands: CloudCommand[], steps = 6): CloudPoint[][] {
  const out: CloudPoint[][] = [];
  let current: CloudPoint[] | null = null;
  let cursor: CloudPoint | null = null;
  for (const command of commands) {
    if (command[0] === "M") {
      cursor = { x: command[1], y: command[2] };
      current = [cursor];
      out.push(current);
    } else if (command[0] === "L" && current) {
      cursor = { x: command[1], y: command[2] };
      current.push(cursor);
    } else if (command[0] === "C" && current && cursor) {
      const [, x1, y1, x2, y2, x, y] = command;
      const start = cursor;
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const mt = 1 - t;
        current.push({
          x: mt ** 3 * start.x + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t ** 3 * x,
          y: mt ** 3 * start.y + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t ** 3 * y,
        });
      }
      cursor = { x, y };
    }
  }
  return out.filter((path) => path.length >= 2);
}

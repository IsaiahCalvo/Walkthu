/**
 * A PDF's own pen marks and lines, drawn again with a new colour, line or ends.
 * The screen and the exported PDF both draw from here, so they match.
 */
import type { CloudCommand } from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";
import type { ArrowheadStyle } from "./annotation-mutation";
import type { PaintedPath, XY } from "./appearance-paths";
import { importedStyleForDash, type ImportedLineStyle } from "./imported-shape-line-style";
import {
  circlePolyline, pathArrowheads, shaftBetweenHeads, type ArrowheadPart,
} from "./markup-geometry/arrowheads";
import { savedPointsPath } from "./imported-mark-points";
import { cloudCommands, cloudFillCommands, DEFAULT_CLOUD_INTENSITY, sampleCloudCommands } from "./markup-geometry/cloud";

/** "markup" is a highlight, underline or strike on the page's words: it takes a new colour, and keeps its shape. */
export type ImportedPathKind = "ink" | "line" | "polyline" | "polygon" | "markup";
export type LineEnds = { start: ArrowheadStyle; end: ArrowheadStyle };

export function importedPathKind(subtype: string): ImportedPathKind | null {
  const name = subtype.toLowerCase();
  if (/^(highlight|underline|strikeout|squiggly)$/.test(name)) return "markup";
  return name === "ink" || name === "line" || name === "polyline" || name === "polygon" ? name : null;
}

/** The app's head for a name in the PDF's /LE, as Survey reads it. */
export function endForPdfName(name: string | undefined, filled: boolean): ArrowheadStyle {
  switch (name) {
    case "OpenArrow": return "vShape";
    case "ROpenArrow": return "rOpenArrow";
    case "ClosedArrow": return filled ? "solidTriangle" : "openTriangle";
    case "RClosedArrow": return filled ? "rClosedArrow" : "openTriangle";
    case "Circle": return "openCircle";
    case "Butt": return "horizontalLine";
    case "Square": return "square";
    case "Diamond": return "diamond";
    case "Slash": return "slash";
    default: return "none";
  }
}

export const NO_ENDS: LineEnds = { start: "none", end: "none" };
const sameEnds = (a: LineEnds, b: LineEnds) => a.start === b.start && a.end === b.end;

export type DrawnPart = { runs: Array<{ points: XY[]; closed: boolean }>; stroke: boolean; fill: boolean; main: boolean };
/**
 * The mark's picture as its maker drew it. It is kept through a new colour, and
 * drawn afresh once the width, the line style or the ends change.
 */
export type DrawnMark = { parts: DrawnPart[]; widthPt: number; lineStyle: ImportedLineStyle; ends: LineEnds };

export type MarkReading = {
  color?: string;
  opacity?: number;
  /** None when the picture has only fills: the mark's own border says it. */
  widthPt?: number;
  lineStyle?: ImportedLineStyle;
  fillColor?: string;
  fillOpacity?: number;
  ends: LineEnds;
  /** A pen mark's or a line's true path, where the picture knows it best. */
  paths?: XY[][];
  drawn?: DrawnMark;
};

const lengthOf = (points: readonly XY[]) =>
  points.reduce((sum, point, i) => i === 0 ? 0 : sum + Math.hypot(point.x - points[i - 1]!.x, point.y - points[i - 1]!.y), 0);
const pathLength = (path: PaintedPath) => path.runs.reduce((sum, run) => sum + lengthOf(run.points), 0);
const longest = <T,>(items: readonly T[], size: (item: T) => number): T | undefined =>
  items.reduce<T | undefined>((best, item) => best === undefined || size(item) > size(best) ? item : best, undefined);

/**
 * Which way a line runs. PDF.js gives only the box round a line's two points,
 * so the longest stroke in the picture says which corners are its ends.
 */
function lineThrough(painted: readonly PaintedPath[], corners: readonly [XY, XY], names: readonly string[]): [XY, XY] {
  const [a, b] = corners;
  const runs = painted.flatMap((path) => path.runs);
  const segments = runs.flatMap((run) => run.points.slice(1).map((point, i) => [run.points[i]!, point] as const));
  const shaft = longest(segments, ([from, to]) => Math.hypot(to.x - from.x, to.y - from.y));
  if (!shaft) return [a, b];
  const far = (p: XY, q: XY) => Math.hypot(p.x - q.x, p.y - q.y);
  const ways: Array<[XY, XY]> = [
    [a, b], [b, a], [{ x: a.x, y: b.y }, { x: b.x, y: a.y }], [{ x: b.x, y: a.y }, { x: a.x, y: b.y }],
  ];
  const way = longest(ways, ([from, to]) => -(far(from, shaft[0]) + far(to, shaft[1])))!;
  // With one head, the rest of the picture sits at that end.
  const headed = [names[0], names[1]].map((name) => Boolean(name && name !== "None"));
  if (headed[0] !== headed[1]) {
    const rest = segments.filter((segment) => segment !== shaft).flat();
    const pull = rest.reduce((sum, point) => sum + far(point, way[0]) - far(point, way[1]), 0);
    if (rest.length > 0 && Math.abs(pull) > 1e-6 && pull > 0 !== headed[1]) return [way[1], way[0]];
  }
  return way;
}

/** Reads a mark's paint, path and picture from what its appearance paints. */
export function readImportedMark(
  kind: ImportedPathKind,
  painted: readonly PaintedPath[],
  source: { corners?: readonly [XY, XY]; endings?: readonly string[]; inkCount?: number },
): MarkReading | null {
  const lines = painted.filter((path) => path.stroke);
  const filled = painted.filter((path) => path.fill);
  const main = longest(lines, pathLength);
  const names = source.endings ?? [];
  const ends = kind === "line" || kind === "polyline"
    ? { start: endForPdfName(names[0], filled.length > 0), end: endForPdfName(names[1], filled.length > 0) }
    : NO_ENDS;
  const parts = (paths: readonly PaintedPath[]): DrawnPart[] => paths.map((path) => ({
    runs: path.runs.map(({ points, closed }) => ({ points, closed })), stroke: path.stroke, fill: path.fill, main: path === main,
  }));

  // A pen that presses harder draws a filled outline, not a line.
  if ((kind === "ink" || kind === "markup") && filled.length > 0) {
    const paint = longest(filled, pathLength)!;
    return {
      color: paint.fillColor, opacity: paint.fillOpacity, ends, lineStyle: "solid",
      drawn: { parts: parts(filled).map((part) => ({ ...part, stroke: false })), widthPt: 0, lineStyle: "solid", ends },
    };
  }
  if (!main) return null;
  const lineStyle = importedStyleForDash(main.dash);
  const reading: MarkReading = {
    color: main.strokeColor, opacity: main.strokeOpacity, lineStyle, ends,
    ...(main.width > 0 ? { widthPt: main.width } : {}),
  };
  const drawnAs = (style: ImportedLineStyle): DrawnMark =>
    ({ parts: parts(painted), widthPt: main.width, lineStyle: style, ends });

  if (kind === "markup") return { ...reading, drawn: drawnAs(lineStyle) };
  if (kind === "ink") {
    const paths = lines.flatMap((path) => path.runs.map((run) =>
      run.closed ? [...run.points, run.points[0]!] : run.points)).filter((points) => points.length > 1);
    return paths.length > 0 && paths.length >= (source.inkCount ?? 0) ? { ...reading, paths } : reading;
  }
  // Many curves along a path of corners are a revision cloud's crowns.
  const curves = lines.reduce((sum, path) => sum + path.runs.reduce((n, run) => n + run.curves, 0), 0);
  const cloud = kind !== "line" && curves >= 4;
  if (kind === "polygon") {
    const inside = longest(filled, pathLength);
    return {
      ...reading,
      fillColor: inside?.fillColor ?? "none",
      ...(inside ? { fillOpacity: inside.fillOpacity } : {}),
      ...(cloud ? { lineStyle: "cloud", drawn: drawnAs("cloud") } : {}),
    };
  }
  return {
    ...reading,
    ...(cloud ? { lineStyle: "cloud" } : {}),
    ...(kind === "line" && source.corners ? { paths: [lineThrough(painted, source.corners, names)] } : {}),
    ...(cloud || !sameEnds(ends, NO_ENDS) ? { drawn: drawnAs(cloud ? "cloud" : lineStyle) } : {}),
  };
}

export type MarkShape = {
  /** The line itself: it takes the dash. */
  line: CloudCommand[];
  /** Heads that are only lines. */
  heads: CloudCommand[];
  /** Heads and pen strokes that are filled with the line's colour. */
  solid: CloudCommand[];
  /** The inside, filled with the fill colour. */
  region: CloudCommand[];
  hitPaths: XY[][];
};

const drawRun = (points: readonly XY[], closed: boolean): CloudCommand[] => [
  ...points.map((point, index): CloudCommand => [index === 0 ? "M" : "L", point.x, point.y]),
  ...(closed ? [["Z"] as CloudCommand] : []),
];
const closeRing = (points: readonly XY[]) => {
  const first = points[0], last = points.at(-1);
  return first && last && points.length > 1 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6
    ? points.slice(0, -1) : [...points];
};
const headRun = (part: ArrowheadPart) =>
  part.type === "circle" ? drawRun(circlePolyline(part, 32), true) : drawRun(part.points, part.closed);

/** A mark's path and picture, stretched from where the PDF drew them to the size the mark has now. */
export function stretchedMark(mark: {
  subtype: string;
  width: number;
  height: number;
  sourceBox?: { width: number; height: number };
  geometryPaths?: XY[][];
  drawn?: DrawnMark;
  style?: { points?: number[] };
}) {
  const box = mark.sourceBox;
  const sx = box && box.width > 0 ? mark.width / box.width : 1;
  const sy = box && box.height > 0 ? mark.height / box.height : 1;
  const still = Math.abs(sx - 1) < 1e-6 && Math.abs(sy - 1) < 1e-6;
  const put = (points: XY[]) => (still ? points : points.map(({ x, y }) => ({ x: x * sx, y: y * sy })));
  const kind = importedPathKind(mark.subtype);
  // Dragged points are the path now; the maker's picture is of the old one.
  const dragged = savedPointsPath(mark.subtype, mark.style?.points, mark.width, mark.height);
  if (dragged) return { kind, paths: [dragged], drawn: undefined };
  // Heads and crowns keep their form when a mark is stretched, so they are drawn afresh then.
  const stretches = kind === "ink" || kind === "markup" || (Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005);
  const drawn = mark.drawn && stretches
    ? {
        ...mark.drawn,
        parts: mark.drawn.parts.map((part) => ({
          ...part,
          runs: part.runs.map(({ points, closed }) => ({ points: put(points), closed })),
        })),
      }
    : undefined;
  return { kind, paths: (mark.geometryPaths ?? []).map(put), drawn };
}

/** Is the maker's own picture still right for this paint? */
export function keepsDrawing(
  drawn: DrawnMark | undefined,
  paint: { widthPt: number; lineStyle: ImportedLineStyle; ends: LineEnds; cloudIntensity?: number },
): drawn is DrawnMark {
  return Boolean(drawn) && drawn!.lineStyle === paint.lineStyle && paint.cloudIntensity === undefined &&
    sameEnds(drawn!.ends, paint.ends) && Math.abs(drawn!.widthPt - paint.widthPt) <= Math.max(0.02, paint.widthPt * 0.01);
}

/**
 * The mark's lines and fills. Points run down the page, as on a screen;
 * `width` is in the points' unit and `unitScale` is how many make one PDF point.
 */
export function importedMarkShape({ kind, paths, drawn, width, lineStyle, ends, cloudIntensity, unitScale }: {
  kind: ImportedPathKind;
  paths: readonly (readonly XY[])[];
  /** Given only while keepsDrawing says so. */
  drawn?: DrawnMark;
  width: number;
  lineStyle: ImportedLineStyle;
  ends: LineEnds;
  cloudIntensity?: number;
  unitScale: number;
}): MarkShape {
  const shape: MarkShape = { line: [], heads: [], solid: [], region: [], hitPaths: [] };
  if (drawn) {
    const closedKind = kind === "polygon";
    for (const part of drawn.parts) {
      for (const { points, closed } of part.runs) {
        const run = drawRun(points, closed);
        if (part.stroke) (part.main || closedKind || kind === "ink" || kind === "markup" ? shape.line : shape.heads).push(...run);
        if (part.fill) (closedKind ? shape.region : shape.solid).push(...drawRun(points, true));
      }
    }
    // A cloud with no fill of its own can be given one.
    if (closedKind && shape.region.length === 0) shape.region.push(...shape.line);
    shape.hitPaths = kind === "ink" && paths.length > 0
      ? paths.map((points) => [...points])
      : drawn.parts.flatMap((part) => part.runs.map(({ points, closed }) => closed ? [...points, points[0]!] : points));
    return shape;
  }
  if (kind === "polygon" || (kind === "polyline" && lineStyle === "cloud")) {
    for (const path of paths) {
      const corners = kind === "polygon" ? closeRing(path) : [...path];
      const intensity = cloudIntensity ?? DEFAULT_CLOUD_INTENSITY;
      const crowns = lineStyle === "cloud" ? cloudCommands(kind, corners, intensity, width, unitScale) : null;
      if (crowns) {
        shape.line.push(...crowns);
        shape.hitPaths.push(...sampleCloudCommands(crowns));
        if (kind === "polygon") {
          shape.region.push(...(cloudFillCommands(kind, corners, intensity, width, unitScale) ?? drawRun(corners, true)));
        }
        continue;
      }
      shape.line.push(...drawRun(corners, kind === "polygon"));
      if (kind === "polygon") shape.region.push(...drawRun(corners, true));
      shape.hitPaths.push(kind === "polygon" ? [...corners, corners[0]!] : corners);
    }
    return shape;
  }
  for (const path of paths) {
    const points = [...path];
    shape.hitPaths.push(points);
    if (kind === "ink") {
      shape.line.push(...drawRun(points, false));
      continue;
    }
    const body = shaftBetweenHeads(points, ends.start, ends.end, width);
    if (body.length > 1) shape.line.push(...drawRun(body, false));
    for (const part of pathArrowheads(points, ends.start, ends.end, width)) {
      (part.type === "poly" && part.filled ? shape.solid : shape.heads).push(...headRun(part));
      shape.hitPaths.push(part.type === "circle" ? circlePolyline(part) : part.points);
    }
  }
  return shape;
}

import { counterDrawing, counterOutline } from "@/lib/counter-marks";
import { calloutHeadParts, pathArrowheads, type ArrowheadPart } from "@/lib/markup-geometry/arrowheads";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import { variableWidthPreviewD } from "@/lib/markup-geometry/pen-types";
import { DIMENSION_EXTENSION_PT } from "@/vendor/survey-viewer/src/utils/measure/dimensionLine";
import { stampLayout } from "@/lib/stamp-layout";
import { textBoxFrame } from "@/lib/text-format";
import { markupLinePlacement, squigglyPoints } from "@/lib/text-markup";
import { PX_PER_PT } from "../stroke-layer/callout-leader";
import { outlineGeometryToSvgPath, visibleGeometry, type CanonicalAnnotationStroke } from "../stroke-layer/geometry-eraser";
import { strokeDimension } from "../stroke-layer/measured-mark";
import { cloudFillSvgPath, cloudSvgPath, hasArrowheads, shapeFill, textBoxCloudSvgPath } from "../stroke-layer/shape-decor";
import { segmentsToSvgPath, type StrokePoint } from "../stroke-layer/stroke-path";
import { textBoxRingFrame, textWordRects, withFittedTextBoxHeight } from "../stroke-layer/text-box-layout";
import { turnPoint } from "./rotation";

type Point = { x: number; y: number };
type Bounds = { left: number; top: number; right: number; bottom: number };
export type StrokeHitPath = {
  d: string;
  width: number;
  fill?: CanvasFillRule;
  bounds: Bounds;
  canvasPath?: Path2D;
  /** Original subpaths for continuous eraser sweeps, without joining disjoint marks. */
  chains?: Point[][];
};

export function strokeHitSlop(pointerType: string, screenToLocal: number) {
  return (pointerType === "touch" ? 12 : pointerType === "pen" ? 8 : 4) * screenToLocal;
}

const cache = new WeakMap<CanonicalAnnotationStroke, { key: string; paths: StrokeHitPath[] }>();

const chain = (points: readonly Point[], closed = false) =>
  points.length ? `M ${points.map(({ x, y }) => `${x} ${y}`).join(" L ")}${closed ? " Z" : ""}` : "";

function rectangle(x: number, y: number, width: number, height: number) {
  return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
}

// These paths use absolute coordinate pairs, including cubic control points.
// The control hull contains the entire curve and makes a cheap rejection test.
function pathBounds(d: string): Bounds {
  const absolute = d.replace(/M ([^ ]+) ([^ ]+) l 0\.01 0/g, (_, x, y) =>
    `M ${x} ${y} L ${Number(x) + 0.01} ${y}`);
  const values = absolute.match(/-?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi) ?? [];
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let i = 0; i + 1 < values.length; i += 2) {
    const x = Number(values[i]);
    const y = Number(values[i + 1]);
    bounds.left = Math.min(bounds.left, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.right = Math.max(bounds.right, x);
    bounds.bottom = Math.max(bounds.bottom, y);
  }
  return bounds;
}

export function strokeHitPaths(stroke: CanonicalAnnotationStroke, w: number, h: number, cloudScale = 1, purpose: "pick" | "erase" = "pick"): StrokeHitPath[] {
  const key = `${w}:${h}:${cloudScale}:${purpose}`;
  const cached = cache.get(stroke);
  if (cached?.key === key) return cached.paths;
  const paths = w > 0 && h > 0 ? buildHitPaths(stroke, w, h, cloudScale, purpose === "erase") : [];
  cache.set(stroke, { key, paths });
  return paths;
}

function buildHitPaths(stroke: CanonicalAnnotationStroke, w: number, h: number, cloudScale: number, erase: boolean) {
  const paths: StrokeHitPath[] = [];
  const add = (d: string | null, width: number, fill?: CanvasFillRule, bounds?: Bounds, chains?: Point[][]) => {
    if (d) paths.push({ d, width, fill, bounds: bounds ?? pathBounds(d), ...(chains && { chains }) });
  };
  const addChain = (points: Point[], width: number, closed = false, fill?: CanvasFillRule) => {
    add(chain(points, closed), width, fill, undefined, erase ? [closed ? [...points, points[0]!] : points] : undefined);
  };
  const project = (points: readonly StrokePoint[]) =>
    points.map((p) => ({ x: p.xPct * w, y: p.yPct * h }));
  const addEndings = (parts: readonly ArrowheadPart[], width: number) => {
    for (const part of parts) {
      if (part.type === "circle") {
        const { cx, cy, r } = part;
        add(`M ${cx-r} ${cy} A ${r} ${r} 0 0 1 ${cx+r} ${cy} A ${r} ${r} 0 0 1 ${cx-r} ${cy} Z`, width, undefined,
          { left: cx-r, top: cy-r, right: cx+r, bottom: cy+r });
      } else {
        addChain(part.points, width, part.closed, part.filled ? "nonzero" : undefined);
      }
    }
  };
  if (stroke.textMarkup) {
    const { kind, quads } = stroke.textMarkup;
    const line = markupLinePlacement(kind);
    for (const quad of quads) {
      const x = quad[0].xPct * w;
      const y = quad[0].yPct * h;
      const width = Math.max(1, (quad[1].xPct - quad[0].xPct) * w);
      const height = (quad[2].yPct - quad[0].yPct) * h;
      if (!line) {
        addChain(rectangle(x, y, width, Math.max(1, height)), 0, true, "nonzero");
      } else {
        const thickness = Math.max(1, height * line.thickness);
        const baseline = y + height * line.at;
        if (kind === "squiggly") {
          addChain(squigglyPoints({ x, y: baseline }, { x: x + width, y: baseline },
            { x: 0, y: Math.max(2, height * 0.12) }, Math.max(2, height * 0.18)), thickness);
        } else {
          addChain(rectangle(x, baseline - thickness / 2, width, thickness), 0, true, "nonzero");
        }
      }
    }
    return paths;
  }
  const pin = stroke.counter ? counterDrawing(stroke, { width: w, height: h }) : null;
  if (pin) {
    // The whole drop, tail and all.
    addChain(counterOutline(pin), 0, true, "nonzero");
    return paths;
  }
  stroke = withFittedTextBoxHeight(stroke, w, h);
  const geometry = visibleGeometry(stroke);
  if (!geometry) return paths;
  if (geometry.type === "outline") {
    add(outlineGeometryToSvgPath(geometry.polygons, w, h), 0, "evenodd", undefined, erase ? geometry.polygons.flat().map(project) : undefined);
    return paths;
  }
  const [first, leader] = geometry.segments;
  if (stroke.text && first) {
    const format = stroke.text.format;
    const box = textBoxRingFrame(first, w, h);
    const frame = stroke.text.kind !== "stamp" ? textBoxFrame(stroke.text.kind, stroke.color, format) : null;
    if (!erase) {
      addChain(project(first), 0, true, "nonzero");
    } else if (box) {
      // A box is a pick target, but the eraser hits words, frame and leader
      // separately. The foreignObject turns around its top-left corner.
      const rotate = (p: Point) => stroke.rotationDeg ? turnPoint(p, box, stroke.rotationDeg) : p;
      const border = stroke.text.kind === "stamp"
        ? stampLayout(stroke.text.value, box.w, box.h, stroke.text.fontSizePx, stroke.widthPx).border
        : frame?.border?.widthPx;
      if (border && format?.lineStyle !== "cloud") {
        addChain(rectangle(box.x, box.y, box.w, box.h).map(rotate), border, true);
      }
      for (const word of textWordRects(box, stroke.text)) {
        addChain(rectangle(word.x, word.y, word.w, word.h).map(rotate), 0, true, "nonzero");
      }
    }
    if (stroke.text.kind !== "stamp" && format?.lineStyle === "cloud") {
      const border = frame?.border;
      if (box && border) {
        const cloud = textBoxCloudSvgPath(box, format.cloudIntensity, border.widthPx, cloudScale);
        if (cloud && stroke.rotationDeg) {
          const center = erase ? box : { x: box.x + box.w / 2, y: box.y + box.h / 2 };
          add(cloud.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, x, y) => {
            const point = turnPoint({ x: Number(x), y: Number(y) }, center, stroke.rotationDeg!);
            return `${point.x} ${point.y}`;
          }), border.widthPx);
        } else {
          add(cloud, border.widthPx);
        }
      }
    }
    if (stroke.text.kind === "callout" && leader?.length === 3) {
      const points = project(leader);
      const width = Math.max(1.25, (erase && frame?.border?.widthPx) || stroke.widthPx);
      addChain(points, width);
      const head = (format?.arrowheadStyle || "solidTriangle") as ArrowheadStyle;
      if (points.length > 1) addEndings(calloutHeadParts(head, points[0]!, points[1]!, width, PX_PER_PT), width);
    }
    return paths;
  }
  if (!stroke.shape && first && stroke.penWidths?.length === first.length) {
    const d = variableWidthPreviewD(project(first), stroke.penWidths.map((f) => Math.max(0.25, stroke.widthPx * f / 2)));
    if (d) {
      add(d, 0, "nonzero");
      return paths;
    }
  }
  if (first && stroke.measure?.kind === "length") {
    // A Length's ink lies beside its two points, as a dimension line.
    const line = strokeDimension(stroke, { width: w / cloudScale, height: h / cloudScale }, w);
    const back = (points: readonly Point[]) => points.map((p) => ({ x: p.x * cloudScale, y: p.y * cloudScale }));
    if (line) {
      const { geo } = line.layout;
      addChain(back([geo.a, geo.b]), stroke.widthPx);
      for (const extension of geo.extensions) addChain(back(extension), DIMENSION_EXTENSION_PT * cloudScale);
      if (!erase) addChain(project(first), stroke.widthPx);
      return paths;
    }
  }
  const cloud = cloudSvgPath(stroke, w, h, cloudScale);
  const fill = (shapeFill(stroke)?.fillOpacity ?? 0) > 0 || Boolean(stroke.image || stroke.link);
  if (cloud) {
    add(cloud, stroke.widthPx);
    if (fill) add(cloudFillSvgPath(stroke, w, h, cloudScale), 0, "nonzero");
  } else {
    add(segmentsToSvgPath(geometry.segments, w, h), erase && stroke.image ? 0 : stroke.widthPx,
      fill ? "nonzero" : undefined, undefined, erase ? geometry.segments.map(project) : undefined);
  }
  if (first && hasArrowheads(stroke)) {
    addEndings(
      pathArrowheads(project(first), stroke.shape?.startArrowheadStyle, stroke.shape?.arrowheadStyle, stroke.widthPx),
      stroke.widthPx,
    );
  }
  return paths;
}

let hitContext: CanvasRenderingContext2D | null | undefined;

export function hitTestStrokePath(path: StrokeHitPath, x: number, y: number, slop: number) {
  const pad = path.width / 2 + slop;
  const { left, top, right, bottom } = path.bounds;
  if (x < left-pad || x > right+pad || y < top-pad || y > bottom+pad) return false;
  if (typeof Path2D === "undefined" || typeof document === "undefined") return false;
  hitContext ??= document.createElement("canvas").getContext("2d");
  if (!hitContext) return false;
  const geometry = path.canvasPath ??= new Path2D(path.d);
  hitContext.lineWidth = pad * 2;
  hitContext.lineCap = "round";
  hitContext.lineJoin = "round";
  return Boolean(path.fill && hitContext.isPointInPath(geometry, x, y, path.fill)) ||
    hitContext.isPointInStroke(geometry, x, y);
}

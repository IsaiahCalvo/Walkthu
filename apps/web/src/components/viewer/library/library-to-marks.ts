import { counterRing } from "@/lib/counter-marks";
import { fitPixels, imageFileToStrokeImage, isStrokeImage, type StrokeImage } from "@/lib/inserted-image";
import { cleanMarkWords, isMarkNote, isMarkSubject } from "@/lib/mark-words";
import { isHatchPattern } from "@/lib/markup-geometry/hatch";
import { bentLineAsPolyline, bentLineMeasure } from "@/lib/measure/bent-line";
import type { AnnotationMeasure, MeasureScale } from "@/lib/measure/measure-scale";
import { TEXT_FONTS, type TextFormat, type TextLineStyle } from "@/lib/text-format";
import {
  ARROWHEAD_STYLES,
  normalizeAnnotationStroke,
  type AnnotationPoint,
  type ArrowheadStyle,
  type CanonicalAnnotationStroke,
} from "@/lib/annotation-mutation";
import { planLibraryPlacement } from "@/vendor/survey-viewer/src/markLibrary/markLibraryModel.js";
import { lineStyleForDash } from "@/vendor/survey-viewer/src/utils/lineStyleOptions.js";
import { textAlignRow } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { getLineEndpoints } from "@/vendor/survey-viewer/src/utils/svgBoundingBox.js";
import { ptToPagePx } from "../markup-units";
import { withCalloutLeader } from "../stroke-layer/callout-leader";
import type { CopiedMark } from "../stroke-layer/mark-clipboard";
import { turnPoint } from "../selection/rotation";
import { CALLOUT_EXTRA_HEIGHT, PLAIN_TEXT_GROW_PT, type PageSizePt, type SurveyItem, type SurveyObject } from "./marks-to-library";

/**
 * A library item, as Survey keeps it, as marks for a walk's page. Each mark
 * passes the same check a drawn one does before it is saved.
 */
type Point = { x: number; y: number };
type Shape = NonNullable<CanonicalAnnotationStroke["shape"]>;

const ELLIPSE_STEPS = 32;
const CURVE_STEPS = 8;

const number = (value: unknown, otherwise = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : otherwise;
};
const text = (value: unknown) => String(value ?? "");
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const styleOfDash = lineStyleForDash as (dash: unknown, width: unknown) => string | null;

/** A page colour as a six-digit hex and how solid it is. Null for no paint. */
export function paintOf(value: unknown): { hex: string; opacity: number } | null {
  const raw = text(value).trim().toLowerCase();
  if (!raw || raw === "transparent" || raw === "none") return null;
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(raw);
  if (rgb) {
    const channel = (part: string | undefined) =>
      Math.max(0, Math.min(255, Math.round(number(part)))).toString(16).padStart(2, "0");
    const opacity = rgb[4] === undefined ? 1 : Math.min(1, number(rgb[4]) / (rgb[5] ? 100 : 1));
    return opacity > 0 ? { hex: `#${channel(rgb[1])}${channel(rgb[2])}${channel(rgb[3])}`, opacity } : null;
  }
  const hex = /^#([0-9a-f]{3,8})$/.exec(raw)?.[1];
  if (hex?.length === 3 || hex?.length === 4) {
    return paintOf(`#${[...hex].map((digit) => digit + digit).join("")}`);
  }
  if (hex?.length === 6) return { hex: `#${hex}`, opacity: 1 };
  if (hex?.length === 8) {
    const opacity = parseInt(hex.slice(6), 16) / 255;
    return opacity > 0 ? { hex: `#${hex.slice(0, 6)}`, opacity } : null;
  }
  const named: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", blue: "#0000ff", green: "#008000", yellow: "#ffff00" };
  return named[raw] ? { hex: named[raw], opacity: 1 } : null;
}

const arrowhead = (value: unknown): ArrowheadStyle | undefined =>
  (ARROWHEAD_STYLES as readonly unknown[]).includes(value) ? (value as ArrowheadStyle) : undefined;

/** Where a page point lands, kept on the page: a hair over the edge is rounding, not a mark off the page. */
function toPage(point: Point, page: PageSizePt): AnnotationPoint {
  const keep = (value: number) => Math.min(1, Math.max(0, Math.round(value * 1e6) / 1e6));
  return { xPct: keep(point.x / page.width), yPct: keep(point.y / page.height) };
}

/** The drawn box of an upright object, before its turn. */
function boxOf(object: SurveyObject) {
  return {
    left: number(object.left),
    top: number(object.top),
    width: number(object.width) * Math.abs(number(object.scaleX, 1)),
    height: number(object.height) * Math.abs(number(object.scaleY, 1)),
  };
}
type Box = ReturnType<typeof boxOf>;

/** Its corners, turned about its middle as Survey turns it, back to the start. */
function cornersOf(box: Box, angle: number, flipX = false, flipY = false): Point[] {
  const [left, right] = flipX ? [box.left + box.width, box.left] : [box.left, box.left + box.width];
  const [top, bottom] = flipY ? [box.top + box.height, box.top] : [box.top, box.top + box.height];
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const corners = [
    { x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom },
  ].map((corner) => (angle ? turnPoint(corner, middle, angle) : corner));
  return [...corners, corners[0]!];
}

/** Moves an object's own points onto the page as Survey's renderPath and renderPolygon do. */
function placer(object: SurveyObject, points: readonly Point[]) {
  const [sx, sy] = [number(object.scaleX, 1), number(object.scaleY, 1)];
  const offset = record(object.pathOffset);
  const [ox, oy] = [number(offset.x), number(offset.y)];
  const [left, top] = [number(object.left), number(object.top)];
  const angle = number(object.angle);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const x of xs) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
  for (const y of ys) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const middle = { x: sx * ((minX + maxX) / 2 - ox), y: sy * ((minY + maxY) / 2 - oy) };
  return (point: Point): Point => {
    const scaled = { x: (point.x - ox) * sx, y: (point.y - oy) * sy };
    const turned = angle ? turnPoint(scaled, middle, angle) : scaled;
    return { x: turned.x + left, y: turned.y + top };
  };
}

/** Path commands as runs of points, curves in short steps. */
function runsOf(path: unknown): Point[][] {
  const runs: Point[][] = [];
  let run: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  const curve = (...control: Point[]) => {
    const from = at;
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      let points = [from, ...control];
      const t = step / CURVE_STEPS;
      while (points.length > 1) {
        points = points.slice(1).map((point, index) => ({
          x: points[index]!.x + (point.x - points[index]!.x) * t,
          y: points[index]!.y + (point.y - points[index]!.y) * t,
        }));
      }
      run.push(points[0]!);
    }
  };
  for (const command of Array.isArray(path) ? path : []) {
    if (!Array.isArray(command)) continue;
    const pairs: Point[] = [];
    for (let index = 1; index + 1 < command.length; index += 2) {
      pairs.push({ x: number(command[index]), y: number(command[index + 1]) });
    }
    if (command[0] === "M") {
      if (run.length > 0) runs.push(run);
      run = [pairs[0] ?? at];
    } else if (command[0] === "L") run.push(...pairs);
    else if (command[0] === "Q" || command[0] === "C") curve(...pairs);
    else if ((command[0] === "Z" || command[0] === "z") && run[0]) run.push(run[0]);
    at = run.at(-1) ?? at;
  }
  if (run.length > 0) runs.push(run);
  return runs;
}

type Paint = { color: string; opacity: number; widthPx: number };
function strokePaint(object: SurveyObject): Paint {
  const all = number(object.opacity, 1);
  const line = number(object.strokeWidth) > 0 ? paintOf(object.stroke) : null;
  return {
    color: line?.hex ?? paintOf(object.fill)?.hex ?? "#000000",
    opacity: line ? line.opacity * all : 0,
    widthPx: Math.min(200, Math.max(0.1, ptToPagePx(number(object.strokeWidth, 1) || 1))),
  };
}

function inkMark(object: SurveyObject, page: PageSizePt): CopiedMark | null {
  const data = record(object.data);
  const all = number(object.opacity, 1);
  const kind = object.tool === "highlighter" || data.tool === "highlighter" || object.globalCompositeOperation === "multiply" ? "highlighter" : "pen";
  const scale = (Math.abs(number(object.scaleX, 1)) + Math.abs(number(object.scaleY, 1))) / 2;
  const filled = paintOf(object.fill);
  const done = (points: AnnotationPoint[], geometry: CanonicalAnnotationStroke["geometry"], paint: Paint, more = {}): CopiedMark => ({
    kind,
    stroke: { points, geometry, ...paint, ...more },
  });
  const runs = runsOf(object.path);
  const place = placer(object, runs.flat());
  const erased = object.paperEraserCuts ?? object.paperSourceStroke ?? object.paperEraserGeometry;
  const line = Array.isArray(object.paperCenterline) ? (object.paperCenterline as Point[]) : [];
  if (filled && line.length > 0 && !erased) {
    const points = line.map((point) => toPage(place(point), page));
    const widths = Array.isArray(data.penWidths) && data.penWidths.length === points.length ? (data.penWidths as number[]) : null;
    return done(
      points,
      { type: "centerline", segments: [points] },
      { color: filled.hex, opacity: filled.opacity * all, widthPx: ptToPagePx(number(object.sourceWidth, 2) * scale) },
      {
        ...(widths ? { penWidths: widths.map((width) => Math.min(5, Math.max(0.01, number(width, 1)))) } : {}),
        ...(widths && (data.penType === "pro" || data.penType === "calligraphy") ? { penType: data.penType } : {}),
      },
    );
  }
  if (filled) {
    const saved = Array.isArray(object.polygons) ? (object.polygons as number[][][][]) : [];
    const polygons = (saved.length > 0
      ? saved.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => ({ x: number(x), y: number(y) }))))
      : [runs]
    )
      .map((polygon) => polygon.filter((ring) => ring.length >= 3).map((ring) => ring.map((point) => toPage(place(point), page))))
      .filter((polygon) => polygon.length > 0);
    if (!polygons[0]?.[0]) return null;
    return done(
      polygons[0][0],
      { type: "outline", polygons },
      { color: filled.hex, opacity: filled.opacity * all, widthPx: ptToPagePx(number(object.sourceWidth, 2) * scale) },
    );
  }
  const segments = runs.filter((run) => run.length > 0).map((run) => run.map((point) => toPage(place(point), page)));
  if (!segments[0]) return null;
  return done(segments[0], { type: "centerline", segments }, strokePaint(object));
}

function shapeStroke(object: SurveyObject, page: PageSizePt, type: string): Record<string, unknown> | null {
  const data = record(object.data);
  const angle = number(object.angle);
  const all = number(object.opacity, 1);
  const fill = paintOf(object.fill);
  const box = boxOf(object);
  let ring: Point[];
  let shape: Shape;
  if (type === "rect") {
    ring = cornersOf(box, angle);
    shape = { kind: "rect" };
  } else if (type === "ellipse" || type === "circle") {
    const rx = number(object.rx ?? object.radius, number(object.width) / 2) * Math.abs(number(object.scaleX, 1));
    const ry = number(object.ry ?? object.radius, number(object.height) / 2) * Math.abs(number(object.scaleY, 1));
    const middle = { x: box.left + rx, y: box.top + ry };
    ring = Array.from({ length: ELLIPSE_STEPS }, (_, step) => {
      const turn = (step / ELLIPSE_STEPS) * Math.PI * 2;
      const point = { x: middle.x + rx * Math.cos(turn), y: middle.y + ry * Math.sin(turn) };
      return angle ? turnPoint(point, middle, angle) : point;
    });
    ring.push(ring[0]!);
    shape = { kind: "ellipse" };
  } else if (type === "polygon" || type === "polyline") {
    const own = (Array.isArray(object.points) ? (object.points as Point[]) : []).map((point) => ({ x: number(point?.x), y: number(point?.y) }));
    if (own.length < 2) return null;
    ring = own.map(placer(object, own));
    if (type === "polygon") {
      ring = [...ring, ring[0]!];
      shape = { kind: "polygon" };
    } else {
      const step = number(record(data.spline).step);
      const end = arrowhead(data.arrowheadStyle);
      const start = arrowhead(data.startArrowheadStyle);
      shape = {
        kind: "polyline",
        ...(step > 0 && (own.length - 1) % step === 0 ? { spline: { step } } : {}),
        ...(end ? { arrowheadStyle: end } : {}),
        ...(start ? { startArrowheadStyle: start } : {}),
      };
    }
  } else if (type === "line" || type === "arrow") {
    const ends = getLineEndpoints(object) as { x1: number; y1: number; x2: number; y2: number };
    let points = [{ x: ends.x1, y: ends.y1 }, { x: ends.x2, y: ends.y2 }];
    const bend = record(data.midpoint);
    let middle = Number.isFinite(bend.x) && Number.isFinite(bend.y) ? { x: number(bend.x), y: number(bend.y) } : null;
    if (angle) {
      const pivot = { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 };
      points = points.map((point) => turnPoint(point, pivot, angle));
      middle = middle && turnPoint(middle, pivot, angle);
    }
    const bentMeasure = middle && record(data.measure).kind === "length";
    ring = bentMeasure ? bentLineAsPolyline(points[0]!, points[1]!, middle!) : points;
    // Only a line or a polyline can carry a length here, so a measured arrow is a line with its heads.
    const arrow = !data.measure && (type === "arrow" || object.tool === "arrow");
    shape = {
      kind: bentMeasure ? "polyline" : arrow ? "arrow" : "line",
      arrowheadStyle: arrowhead(data.arrowheadStyle) ?? (arrow ? "solidTriangle" : "none"),
      startArrowheadStyle: arrowhead(data.startArrowheadStyle) ?? "none",
      ...(middle && !data.measure ? { midpoint: toPage(middle, page) } : {}),
    };
  } else return null;
  const closed = shape.kind === "rect" || shape.kind === "ellipse" || shape.kind === "polygon";
  const hatch = record(data.hatch).pattern;
  const cloudy = data.pdfCloudIntensity != null && !["line", "arrow"].includes(shape.kind) && !data.measure;
  if (cloudy) shape.cloudIntensity = Math.min(20, Math.max(1, number(data.pdfCloudIntensity, 2)));
  if (closed && fill) Object.assign(shape, { fillColor: fill.hex, fillOpacity: fill.opacity * all });
  if (closed && isHatchPattern(hatch) && !data.measure) shape.hatch = hatch;
  const points = ring.map((point) => toPage(point, page));
  const lineStyle = cloudy ? "cloud" : (styleOfDash(object.strokeDashArray, object.strokeWidth));
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    ...strokePaint(object),
    shape,
    ...(lineStyle && lineStyle !== "solid" ? { lineStyle } : {}),
    ...(angle && (shape.kind === "rect" || shape.kind === "ellipse") ? { rotationDeg: ((angle % 360) + 360) % 360 } : {}),
    ...(data.measure ? { measure: shape.kind === "polyline" && record(data.measure).kind === "length" ? bentLineMeasure(data.measure as AnnotationMeasure) : data.measure } : {}),
  };
}

const fontOf = (family: unknown) => {
  const first = text(family).split(",")[0]!.replace(/["']/g, "").trim().toLowerCase();
  const font = TEXT_FONTS.find((offered) => offered.value.toLowerCase() === first)?.value;
  return font && font !== "Helvetica" ? { fontFamily: font } : {};
};
const alignOf = (value: unknown) =>
  value === "center" || value === "right" || value === "justify" ? { textAlign: value } as const : {};
const isBold = (weight: unknown) => weight === "bold" || number(weight) >= 600;
const lineOf = (dash: unknown, width: unknown) => {
  const style = styleOfDash(dash, width) as TextLineStyle | null;
  return style && style !== "solid" ? { lineStyle: style } : {};
};

function textStroke(object: SurveyObject, page: PageSizePt): Record<string, unknown> | null {
  const data = record(object.data);
  const all = number(object.opacity, 1);
  const angle = ((number(object.angle) % 360) + 360) % 360;
  const ink = paintOf(object.fill) ?? { hex: "#000000", opacity: 1 };
  const scale = Math.abs(number(object.scaleY, 1));
  const fontSizePx = Math.min(200, Math.max(6, ptToPagePx(number(object.fontSize, 16) * scale)));
  const borderWidth = number(object.strokeWidth);
  const border = borderWidth > 0 ? paintOf(object.stroke) : null;
  const fill = paintOf(object.backgroundColor);
  let box = boxOf(object);
  const turned = angle ? { rotationDeg: angle } : {};
  const ringFor = (of: Box) => cornersOf(of, angle).map((point) => toPage(point, page));
  if (data.stampPreset) {
    const points = ringFor(box);
    return {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: ink.hex,
      opacity: ink.opacity * all,
      widthPx: Math.max(0.1, ptToPagePx(borderWidth || 2)),
      text: { kind: "stamp", value: text(object.text).replace(/\s+/g, " ").trim(), fontSizePx },
      ...turned,
    };
  }
  if (!border && !fill && box.width > PLAIN_TEXT_GROW_PT * 3 && box.height > PLAIN_TEXT_GROW_PT * 3) {
    box = {
      left: box.left + PLAIN_TEXT_GROW_PT,
      top: box.top + PLAIN_TEXT_GROW_PT,
      width: box.width - PLAIN_TEXT_GROW_PT * 2,
      height: box.height - PLAIN_TEXT_GROW_PT * 2,
    };
  }
  const cloud = data.pdfCloudIntensity;
  const format: TextFormat = {
    ...(isBold(object.fontWeight) ? { bold: true } : {}),
    ...(object.fontStyle === "italic" ? { italic: true } : {}),
    ...(object.underline ? { underline: true } : {}),
    ...(object.linethrough ? { strike: true } : {}),
    ...fontOf(object.fontFamily),
    ...alignOf(object.textAlign),
    ...(object.verticalAlign === "middle" || object.verticalAlign === "bottom" ? { verticalAlign: object.verticalAlign } : {}),
    ...(border
      ? {
          borderColor: border.hex,
          borderOpacity: border.opacity,
          borderWidth: Math.min(200, Math.max(1, ptToPagePx(borderWidth))),
          ...(cloud != null
            ? { lineStyle: "cloud" as const, cloudIntensity: Math.min(20, Math.max(1, number(cloud, 2))) }
            : lineOf(object.strokeDashArray, borderWidth)),
        }
      : {}),
    ...(fill ? { fillColor: fill.hex, fillOpacity: fill.opacity } : {}),
  };
  const points = ringFor(box);
  return {
    points,
    geometry: { type: "centerline", segments: [points] },
    color: ink.hex,
    opacity: ink.opacity * all,
    widthPx: 1,
    text: { kind: "text", value: text(object.text).slice(0, 4000), fontSizePx, ...(Object.keys(format).length > 0 ? { format } : {}) },
    ...turned,
  };
}

function calloutStroke(callout: Record<string, unknown>, page: PageSizePt, dx: number, dy: number): CanonicalAnnotationStroke | null {
  const style = record(callout.style);
  const spot = (value: unknown) => ({
    x: number(record(value).x) * page.width + dx,
    y: number(record(value).y) * page.height + dy,
  });
  if (!callout.arrowTip || !callout.knee) return null;
  const at = spot(callout.textBoxPosition ?? callout.textBox);
  const size = record(callout.textBox);
  const fontSize = number(style.fontSize, 12);
  const box: Box = {
    left: at.x,
    top: at.y,
    width: Math.max(18, number(callout.textBoxWidth ?? size.width, 0.1) * page.width),
    height: Math.max(18, number(callout.textBoxHeight ?? size.height, 0.05) * page.height) + fontSize * CALLOUT_EXTRA_HEIGHT,
  };
  const border = style.borderColor === "transparent" ? null : (paintOf(style.borderColor ?? style.lineColor) ?? { hex: "#ef4444", opacity: 1 });
  const fill = paintOf(style.fillColor);
  const words = paintOf(style.fontColor ?? style.textColor) ?? { hex: "#000000", opacity: 1 };
  const lineStyle = text(style.lineStyle);
  const format: TextFormat = {
    ...(style.bold ? { bold: true } : {}),
    ...(style.italic ? { italic: true } : {}),
    ...(style.underline ? { underline: true } : {}),
    ...(style.strikethrough ? { strike: true } : {}),
    ...fontOf(style.fontFamily ?? "Arial"),
    ...alignOf(style.textAlign),
    // Survey: a callout with no value has its words in the middle.
    verticalAlign: textAlignRow(style.verticalAlign, "middle"),
    ...(arrowhead(style.arrowheadStyle) && style.arrowheadStyle !== "solidTriangle" ? { arrowheadStyle: text(style.arrowheadStyle) } : {}),
    borderColor: border?.hex ?? words.hex,
    borderOpacity: border ? Math.min(1, Math.max(0.2, number(style.borderOpacity, 1))) : 0,
    borderWidth: Math.max(1, ptToPagePx(Math.max(1, number(style.lineThickness, 2)))),
    ...(["dashed", "dotted", "longDash", "dashDot", "cloud"].includes(lineStyle) ? { lineStyle: lineStyle as TextLineStyle } : {}),
    ...(lineStyle === "cloud" ? { cloudIntensity: Math.min(20, Math.max(1, number(style.cloudIntensity, 2))) } : {}),
    ...(fill ? { fillColor: fill.hex, fillOpacity: Math.min(1, Math.max(0, number(style.fillOpacity, 0.4))) } : { fillColor: "transparent" }),
  };
  const points = cornersOf(box, 0).map((point) => toPage(point, page));
  return withCalloutLeader(
    {
      points,
      geometry: { type: "centerline", segments: [points] },
      color: words.hex,
      opacity: 1,
      widthPx: 1,
      text: { kind: "callout", value: text(callout.text).slice(0, 4000), fontSizePx: Math.min(200, Math.max(6, ptToPagePx(fontSize))), format },
    },
    toPage(spot(callout.arrowTip), page),
    page.width,
    page.height,
    toPage(spot(callout.knee), page),
  );
}

/** A saved picture as Walkthru keeps one: a PNG or JPEG under the size it can save. */
async function pictureOf(object: SurveyObject): Promise<StrokeImage | null> {
  const src = text(object.src);
  const box = boxOf(object);
  const kept = { src, ...fitPixels(ptToPagePx(box.width), ptToPagePx(box.height)) };
  if (isStrokeImage(kept)) return kept;
  if (!/^data:image\//i.test(src)) return null;
  try {
    return await imageFileToStrokeImage(await (await fetch(src)).blob());
  } catch {
    return null;
  }
}

async function markFromObject(object: SurveyObject, page: PageSizePt): Promise<CopiedMark | null> {
  const data = record(object.data);
  const type = text(object.type).toLowerCase();
  const angle = ((number(object.angle) % 360) + 360) % 360;
  if (type === "path") return inkMark(object, page);
  if (data.type === "counter") {
    const radius = number(object.radius, 14) * Math.abs(number(object.scaleX, 1));
    const points = counterRing({ x: number(object.left) + radius, y: number(object.top) + radius }, radius, page).map((point) =>
      toPage({ x: point.xPct * page.width, y: point.yPct * page.height }, page),
    );
    const pin = paintOf(object.fill) ?? { hex: "#ef4444", opacity: 1 };
    const label = text(data.seriesName).trim().slice(0, 120);
    return {
      kind: "pen",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: paintOf(data.numberColor)?.hex ?? "#ffffff",
        opacity: 1,
        widthPx: 1,
        shape: { kind: "ellipse", fillColor: pin.hex, fillOpacity: pin.opacity },
        counter: {
          seriesId: text(data.seriesId || "series-library").replace(/[^a-z0-9_-]/gi, "-").slice(0, 64),
          createdAt: Date.now(),
          seriesStart: Math.max(0, Math.round(number(data.seriesStart, 1))),
          displayNumber: Math.max(0, Math.round(number(data.displayNumber, 1))),
          pointerAngle: number(data.pointerAngle, 225) % 720,
          ...(label ? { seriesName: label } : {}),
        },
      },
    };
  }
  if (type === "image") {
    const image = await pictureOf(object);
    if (!image) return null;
    const points = cornersOf(boxOf(object), angle, Boolean(object.flipX), Boolean(object.flipY)).map((point) => toPage(point, page));
    const audio = record(data.audio);
    return {
      kind: "pen",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: "#000000",
        opacity: number(object.opacity, 1),
        widthPx: 1,
        shape: { kind: "rect" },
        image,
        ...(angle ? { rotationDeg: angle } : {}),
        ...(data.audio ? { audio: { src: text(audio.src), durationMs: number(audio.durationMs), name: text(audio.name) } } : {}),
        ...(data.signature ? { subject: "Signature" } : {}),
      },
    };
  }
  const link = record(data.link);
  if (data.link) {
    if (link.kind !== "url") return null;
    const points = cornersOf(boxOf(object), angle).map((point) => toPage(point, page));
    const line = paintOf(object.stroke) ?? { hex: "#0066d4", opacity: 1 };
    const style = ["box", "dashed", "underline", "none"].find((offered) => offered === data.linkStyle);
    return {
      kind: "pen",
      stroke: {
        points,
        geometry: { type: "centerline", segments: [points] },
        color: line.hex,
        opacity: line.opacity,
        widthPx: Math.max(0.1, ptToPagePx(number(object.strokeWidth, 1) || 1)),
        shape: { kind: "rect" },
        link: { kind: "url", href: text(link.href), ...(style ? { style: style as "box" } : {}) },
        ...(angle ? { rotationDeg: angle } : {}),
      },
    };
  }
  const stroke = type === "textbox" || type === "i-text" || type === "text" ? textStroke(object, page) : shapeStroke(object, page, type);
  return stroke && { kind: "pen", stroke: stroke as CanonicalAnnotationStroke };
}

const moved = (object: SurveyObject, dx: number, dy: number): SurveyObject => {
  const data = record(object.data);
  const bend = record(data.midpoint);
  return {
    ...object,
    left: number(object.left) + dx,
    top: number(object.top) + dy,
    ...(data.midpoint ? { data: { ...data, midpoint: { x: number(bend.x) + dx, y: number(bend.y) + dy } } } : {}),
  };
};

export type LandingPlace = {
  /** The middle of the item, in points on the page. */
  point: Point | null;
  page: PageSizePt;
  tokens?: { authorName?: string | null; authorEmail?: string | null; documentName?: string | null; projectName?: string | null };
  /** The page's own scale: a placed measurement reads in it. */
  scale?: MeasureScale | null;
  pageNumber?: number | null;
};

/**
 * What an item puts on a page, middle at `point` and kept on the page, and
 * how many of its marks this app can't hold (a Survey Marker, a link to
 * another document's page).
 */
export async function marksFromLibrary(payload: unknown, { point, page, tokens, scale, pageNumber }: LandingPlace): Promise<{ marks: CopiedMark[]; left: number }> {
  const plan = planLibraryPlacement(payload as object, {
    point,
    pageWidth: page.width,
    pageHeight: page.height,
    tokens: tokens ?? {},
    landingScale: scale ?? null,
    pageNumber: pageNumber ?? null,
  }) as { clipboard: { items: Array<SurveyItem | { kind: "marker" }>; pageWidth: number; pageHeight: number }; dx: number; dy: number } | null;
  if (!plan) return { marks: [], left: 0 };
  const { clipboard, dx, dy } = plan;
  const from = { width: clipboard.pageWidth, height: clipboard.pageHeight };
  const groups = new Map<string, string>();
  const groupFor = (id: unknown) => {
    if (typeof id !== "string" || !id) return {};
    const groupId = groups.get(id) ?? crypto.randomUUID();
    groups.set(id, groupId);
    return { groupId };
  };
  const marks: CopiedMark[] = [];
  for (const item of clipboard.items) {
    let mark: CopiedMark | null = null;
    if (item.kind === "callout") {
      // A callout is saved in parts of the page it came from; move it in points.
      const onto = (value: unknown) => {
        const spot = record(value);
        return { x: (number(spot.x) * from.width) / page.width, y: (number(spot.y) * from.height) / page.height };
      };
      const { callout } = item;
      const size = record(callout.textBox);
      const stroke = calloutStroke(
        {
          ...callout,
          arrowTip: callout.arrowTip && onto(callout.arrowTip),
          knee: callout.knee && onto(callout.knee),
          textBoxPosition: onto(callout.textBoxPosition ?? callout.textBox),
          textBoxWidth: (number(callout.textBoxWidth ?? size.width, 0.1) * from.width) / page.width,
          textBoxHeight: (number(callout.textBoxHeight ?? size.height, 0.05) * from.height) / page.height,
        },
        page,
        dx,
        dy,
      );
      mark = stroke && { kind: "pen", stroke: { ...stroke, ...groupFor(callout.groupId) } };
    } else if (item.kind === "mark") {
      const data = record(item.object.data);
      mark = await markFromObject(moved(item.object, dx, dy), page);
      if (mark) {
        const { subject, note } = cleanMarkWords({
          ...(typeof data.subject === "string" && !data.link ? { subject: data.subject } : {}),
          ...(typeof data.note === "string" ? { note: data.note } : {}),
        });
        mark = {
          ...mark,
          stroke: {
            ...mark.stroke,
            ...(isMarkSubject(subject) ? { subject } : {}),
            ...(isMarkNote(note) ? { note } : {}),
            ...groupFor(data.groupId),
          },
        };
      }
    }
    const checked = mark && normalizeAnnotationStroke(mark.stroke);
    if (mark && checked?.ok) marks.push({ kind: mark.kind, stroke: checked.value });
  }
  return { marks, left: clipboard.items.length - marks.length };
}

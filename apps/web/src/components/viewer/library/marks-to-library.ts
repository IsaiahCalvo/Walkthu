import { isHatchPattern } from "@/lib/markup-geometry/hatch";
import { counterBody, counterPinColor } from "@/lib/counter-marks";
import { stampLayout } from "@/lib/stamp-layout";
import { textBoxFrame, textFont } from "@/lib/text-format";
import type { AnnotationPoint, CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { libraryPayloadFromClipboard } from "@/vendor/survey-viewer/src/markLibrary/markLibraryModel.js";
import { dashForLineStyle } from "@/vendor/survey-viewer/src/utils/lineStyleOptions.js";
import { LINK_FILL } from "@/vendor/survey-viewer/src/utils/linkMarkPaint.js";
import { createProductionPaperInk } from "@/vendor/survey-viewer/src/utils/productionPaperInk.js";
import { getAnnotationBBox } from "@/vendor/survey-viewer/src/utils/svgBoundingBox.js";
import { PT_PER_PAGE_PX } from "../markup-units";
import { calloutKnee, calloutTip } from "../stroke-layer/callout-leader";
import { canonicalGeometry } from "../stroke-layer/geometry-eraser";
import type { CopiedMark } from "../stroke-layer/mark-clipboard";
import { turnPoint } from "../selection/rotation";

/**
 * A walk's marks as Survey's mark library keeps them, so one library serves
 * both apps. Survey stores its own page objects, measured in PDF points
 * (its annotationCreationCommit.js, textEditCommit.js and drawboardStamps.js);
 * library-to-marks.ts is the way back.
 */
export type PageSizePt = { width: number; height: number };
type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };
export type SurveyObject = Record<string, unknown> & { data?: Record<string, unknown> };
export type SurveyItem =
  | { kind: "mark"; object: SurveyObject }
  | { kind: "callout"; callout: Record<string, unknown> };
export type LibraryPayload = {
  version: number;
  items: SurveyItem[];
  pageWidth: number;
  pageHeight: number;
  extent: Box;
};

/** Survey's text box holds its words this far in; Walkthru's plain one 2 px. */
export const PLAIN_TEXT_GROW_PT = 6 - 2 * PT_PER_PAGE_PX;
/** Survey draws a callout's box this much of a font size taller than it is saved. */
export const CALLOUT_EXTRA_HEIGHT = 0.35;

const round = (value: number) => Math.round(value * 1000) / 1000;
/** Survey keeps how solid a colour is inside it (its composeAnnotationColor). */
const colour = (hex: string, opacity: number) => {
  const channel = (from: number) => parseInt(sixDigits(hex).slice(from, from + 2), 16);
  return `rgba(${channel(1)}, ${channel(3)}, ${channel(5)}, ${opacity})`;
};
const sixDigits = (hex: string) =>
  /^#[0-9a-f]{3}$/i.test(hex) ? `#${[...hex.slice(1)].map((digit) => digit + digit).join("")}` : hex;

const ENVELOPE = {
  version: "7.4.0",
  originX: "left",
  originY: "top",
  strokeDashArray: null,
  strokeDashOffset: 0,
  strokeMiterLimit: 4,
  scaleX: 1,
  scaleY: 1,
  angle: 0,
  flipX: false,
  flipY: false,
  opacity: 1,
  shadow: null,
  visible: true,
  backgroundColor: "",
  fillRule: "nonzero",
  paintFirst: "fill",
  globalCompositeOperation: "source-over",
  skewX: 0,
  skewY: 0,
  strokeLineCap: "butt",
  strokeLineJoin: "miter",
} as const;

const boxAround = (points: readonly Point[]): Box => {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
};
const sizes = (box: Box): Box => ({
  left: round(box.left), top: round(box.top), width: round(box.width), height: round(box.height),
});

/** A turned ring as the box it was before the turn, about its own middle as Survey turns it. */
function unturned(points: readonly Point[], angle: number) {
  const around = boxAround(points);
  // A turned box or ellipse keeps its middle, so the ring's own middle is the pivot.
  const pivot = { x: around.left + around.width / 2, y: around.top + around.height / 2 };
  const flat = angle ? points.map((point) => turnPoint(point, pivot, -angle)) : [...points];
  return { flat, box: boxAround(flat) };
}

/** True when a ring's four corners sit on the corners of its box. */
function isBox(flat: readonly Point[], box: Box) {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  return flat.every(
    ({ x, y }) =>
      (near(x, box.left) || near(x, box.left + box.width)) && (near(y, box.top) || near(y, box.top + box.height)),
  );
}

function words(stroke: CanonicalAnnotationStroke) {
  return {
    ...(stroke.subject ? { subject: stroke.subject } : {}),
    ...(stroke.note ? { note: stroke.note } : {}),
    ...(stroke.groupId ? { groupId: stroke.groupId } : {}),
  };
}

function polyObject(kind: "polygon" | "polyline", points: readonly Point[]): SurveyObject {
  const box = sizes(boxAround(points));
  return {
    type: kind,
    ...box,
    points: points.map((point) => ({ x: round(point.x - box.left), y: round(point.y - box.top) })),
    pathOffset: { x: 0, y: 0 },
    strokeLineCap: "round",
    strokeLineJoin: "round",
  };
}

function lineObject(stroke: CanonicalAnnotationStroke, points: readonly Point[], toPt: (point: AnnotationPoint) => Point): SurveyObject {
  const [start, end] = [points[0]!, points[1]!];
  const box = sizes(boxAround([start, end]));
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const shape = stroke.shape!;
  const midpoint = shape.midpoint ? toPt(shape.midpoint) : null;
  const legacyHead = shape.kind === "arrow" && !shape.arrowheadStyle;
  return {
    type: "Line",
    ...box,
    x1: round(start.x - middle.x),
    y1: round(start.y - middle.y),
    x2: round(end.x - middle.x),
    y2: round(end.y - middle.y),
    fill: "rgb(0,0,0)",
    tool: shape.kind === "arrow" ? "arrow" : "line",
    data: {
      arrowheadStyle: legacyHead ? "vShape" : (shape.arrowheadStyle ?? "none"),
      startArrowheadStyle: shape.startArrowheadStyle ?? "none",
      lineEndingSet: "drawboard",
      ...(midpoint ? { midpoint: { x: round(midpoint.x), y: round(midpoint.y) }, isCurved: true } : {}),
    },
  };
}

/** A drawn shape: its outline first, then the paint every shape shares. */
function shapeObject(stroke: CanonicalAnnotationStroke, segments: Point[][], toPt: (point: AnnotationPoint) => Point): SurveyObject | null {
  const shape = stroke.shape!;
  const points = segments[0]!;
  const angle = stroke.rotationDeg ?? 0;
  const lineWidth = round(stroke.widthPx * PT_PER_PAGE_PX);
  const ring = () => (points.length > 3 ? points.slice(0, -1) : points);
  let object: SurveyObject;
  if (shape.kind === "rect") {
    const { flat, box } = unturned(points, angle);
    object = isBox(flat, box)
      ? { type: "Rect", ...sizes(box), rx: 0, ry: 0, angle, data: { strokeRenderContract: "drawn-centered-stroke" } }
      : polyObject("polygon", ring());
  } else if (shape.kind === "ellipse") {
    const { box } = unturned(points, angle);
    object = {
      type: "Ellipse",
      ...sizes(box),
      rx: round(box.width / 2),
      ry: round(box.height / 2),
      angle,
      data: { strokeRenderContract: "drawn-centered-stroke" },
    };
  } else if (shape.kind === "polygon") {
    object = polyObject("polygon", ring());
  } else if (points.length < 2) {
    return null;
  } else if (shape.kind === "polyline" || (points.length > 2 && shape.arrowheadStyle)) {
    object = polyObject("polyline", points);
    object.data = {
      ...(shape.spline ? { spline: { step: shape.spline.step } } : {}),
      ...(shape.arrowheadStyle ? { arrowheadStyle: shape.arrowheadStyle, lineEndingSet: "drawboard" } : {}),
      ...(shape.startArrowheadStyle ? { startArrowheadStyle: shape.startArrowheadStyle, lineEndingSet: "drawboard" } : {}),
    };
  } else {
    object = lineObject(stroke, points, toPt);
  }
  const filled = shape.kind === "rect" || shape.kind === "ellipse" || shape.kind === "polygon";
  const cloud = stroke.lineStyle === "cloud";
  return {
    ...ENVELOPE,
    fill: filled && shape.fillColor ? colour(shape.fillColor, shape.fillOpacity ?? 1) : "transparent",
    ...object,
    stroke: colour(stroke.color, stroke.opacity),
    strokeWidth: lineWidth,
    strokeUniform: true,
    strokeDashArray: cloud ? null : dashForLineStyle(stroke.lineStyle),
    data: {
      ...object.data,
      ...(cloud ? { pdfCloudIntensity: shape.cloudIntensity ?? 2 } : {}),
      ...(isHatchPattern(shape.hatch) ? { hatch: { pattern: shape.hatch } } : {}),
      ...(stroke.measure ? { measure: structuredClone(stroke.measure) } : {}),
    },
  };
}

const drawInk = createProductionPaperInk as (ink: Record<string, unknown>) => unknown;

function inkObject(
  kind: CopiedMark["kind"],
  stroke: CanonicalAnnotationStroke,
  id: string,
  toPt: (point: AnnotationPoint) => Point,
): SurveyObject | null {
  const paint = colour(stroke.color, stroke.opacity);
  const width = stroke.widthPx * PT_PER_PAGE_PX;
  const ink = (segment: readonly AnnotationPoint[], factors?: readonly number[]) =>
    drawInk({
      id,
      tool: kind,
      points: segment.map((point, index) => ({ ...toPt(point), ...(factors ? { f: factors[index] } : {}) })),
      color: paint,
      width,
      data: stroke.penType && factors ? { penType: stroke.penType } : {},
    }) as SurveyObject | null;
  const base = { ...ENVELOPE, strokeMiterLimit: 10, strokeUniform: false };
  // Survey keeps ink without an origin: its points are already the page's own.
  const { originX: _x, originY: _y, ...pen } = base;
  void _x;
  void _y;
  const { geometry } = stroke;
  if (geometry.type === "centerline" && geometry.segments.length === 1) {
    const object = ink(geometry.segments[0]!, stroke.penWidths);
    return object && { ...pen, ...object };
  }
  const polygons: number[][][][] =
    geometry.type === "outline"
      ? geometry.polygons.map((polygon) =>
          polygon.map((ring) => ring.map((point) => [round(toPt(point).x), round(toPt(point).y)])),
        )
      : geometry.segments.flatMap((segment) => (ink(segment)?.polygons as number[][][][] | undefined) ?? []);
  if (polygons.length === 0) return null;
  const path = polygons.flatMap((polygon) =>
    polygon.flatMap((ring) => [...ring.map(([x, y], index) => [index === 0 ? "M" : "L", x, y]), ["Z"]]),
  );
  const around = boxAround(polygons.flat(2).map(([x, y]) => ({ x: x!, y: y! })));
  return {
    ...pen,
    type: "path",
    tool: kind,
    data: { tool: kind },
    path,
    polygons,
    fillRule: "evenodd",
    fill: paint,
    stroke: "transparent",
    strokeWidth: 0,
    sourceWidth: width,
    left: 0,
    top: 0,
    width: round(around.width),
    height: round(around.height),
    strokeLineCap: "round",
    strokeLineJoin: "round",
    ...(kind === "highlighter" ? { globalCompositeOperation: "multiply" } : {}),
  };
}

/** The upright box of a turned text box, and its turn. */
function textFrame(points: readonly Point[], angle: number) {
  const { box } = unturned(points.slice(0, 4), angle);
  return box;
}

function textObject(stroke: CanonicalAnnotationStroke, points: Point[]): SurveyObject {
  const text = stroke.text!;
  const format = text.format;
  const angle = stroke.rotationDeg ?? 0;
  let box = textFrame(points, angle);
  const ink = colour(stroke.color, stroke.opacity);
  const base = {
    ...ENVELOPE,
    type: "Textbox",
    angle,
    fill: ink,
    strokeUniform: true,
    fontFamily: textFont(format).value,
    fontSize: round(text.fontSizePx * PT_PER_PAGE_PX),
    fontWeight: format?.bold ? "bold" : "normal",
    fontStyle: format?.italic ? "italic" : "normal",
    underline: Boolean(format?.underline),
    linethrough: Boolean(format?.strike),
    textAlign: format?.textAlign ?? "left",
    verticalAlign: format?.verticalAlign ?? "top",
    splitByGrapheme: false,
    minWidth: 20,
  };
  if (text.kind === "stamp") {
    const px = 1 / PT_PER_PAGE_PX;
    const look = stampLayout(text.value, box.width * px, box.height * px, text.fontSizePx, stroke.widthPx);
    const fontSize = round(look.fontSize * PT_PER_PAGE_PX);
    return {
      ...base,
      ...sizes(box),
      text: look.lines.join("\n"),
      stroke: ink,
      strokeWidth: round(look.border * PT_PER_PAGE_PX),
      fontFamily: "Helvetica",
      fontSize,
      fontWeight: look.bold ? "bold" : "normal",
      textAlign: "center",
      verticalAlign: "middle",
      lineHeight: look.lineStep / (look.fontSize * 1.13),
      // Survey's preset keys are the words themselves ("not-for-construction").
      data: { stampPreset: text.value.trim().toLowerCase().replace(/\s+/g, "-") },
    };
  }
  const frame = textBoxFrame("text", stroke.color, format);
  if (!frame.border && !frame.fill) {
    // The words stay where they are; only the clear box round them is wider.
    box = {
      left: box.left - PLAIN_TEXT_GROW_PT,
      top: box.top - PLAIN_TEXT_GROW_PT,
      width: box.width + PLAIN_TEXT_GROW_PT * 2,
      height: box.height + PLAIN_TEXT_GROW_PT * 2,
    };
  }
  const cloud = frame.border && format?.lineStyle === "cloud";
  return {
    ...base,
    ...sizes(box),
    text: text.value,
    stroke: frame.border ? colour(frame.border.color, frame.border.opacity) : null,
    strokeWidth: frame.border ? round(frame.border.widthPx * PT_PER_PAGE_PX) : 0,
    strokeDashArray: frame.border && !cloud ? dashForLineStyle(format?.lineStyle) : null,
    ...(frame.fill ? { backgroundColor: colour(frame.fill.color, frame.fill.opacity) } : {}),
    ...(cloud ? { data: { pdfCloudIntensity: format?.cloudIntensity ?? 2 } } : {}),
  };
}

function calloutItem(stroke: CanonicalAnnotationStroke, points: Point[], page: PageSizePt, id: string): SurveyItem | null {
  const tip = calloutTip(stroke);
  const knee = calloutKnee(stroke);
  if (!tip || !knee) return null;
  const text = stroke.text!;
  const format = text.format;
  const box = boxAround(points);
  const frame = textBoxFrame("callout", stroke.color, format);
  const fontSize = round(text.fontSizePx * PT_PER_PAGE_PX);
  return {
    kind: "callout",
    callout: {
      id,
      arrowTip: { x: tip.xPct, y: tip.yPct },
      knee: { x: knee.xPct, y: knee.yPct },
      textBoxPosition: { x: box.left / page.width, y: box.top / page.height },
      textBoxWidth: box.width / page.width,
      textBoxHeight: Math.max(1, box.height - fontSize * CALLOUT_EXTRA_HEIGHT) / page.height,
      text: text.value,
      ...(stroke.groupId ? { groupId: stroke.groupId } : {}),
      style: {
        borderColor: frame.border ? sixDigits(frame.border.color) : "transparent",
        borderOpacity: frame.border?.opacity ?? 1,
        lineThickness: Math.max(1, round(frame.linePx * PT_PER_PAGE_PX)),
        arrowheadStyle: format?.arrowheadStyle ?? "solidTriangle",
        lineStyle: format?.lineStyle ?? "solid",
        ...(format?.lineStyle === "cloud" ? { cloudIntensity: format.cloudIntensity ?? 2 } : {}),
        fillColor: frame.fill ? sixDigits(frame.fill.color) : "transparent",
        fillOpacity: frame.fill?.opacity ?? 1,
        fontFamily: textFont(format).value,
        fontSize,
        fontColor: sixDigits(stroke.color),
        bold: Boolean(format?.bold),
        italic: Boolean(format?.italic),
        underline: Boolean(format?.underline),
        strikethrough: Boolean(format?.strike),
        textAlign: format?.textAlign ?? "left",
        verticalAlign: format?.verticalAlign ?? "top",
        wrapWords: true,
      },
    },
  };
}

function imageObject(stroke: CanonicalAnnotationStroke, points: Point[]): SurveyObject {
  const angle = stroke.rotationDeg ?? 0;
  const { flat, box } = unturned(points, angle);
  const signature = stroke.subject === "Signature";
  return {
    ...ENVELOPE,
    type: "image",
    ...sizes(box),
    angle,
    flipX: flat[1]!.x < flat[0]!.x,
    flipY: flat[3]!.y < flat[0]!.y,
    opacity: stroke.opacity,
    src: stroke.image!.src,
    strokeWidth: 0,
    pdfAnnotationType: "Stamp",
    data: {
      insertedImage: true,
      ...(stroke.audio ? { audio: { ...stroke.audio } } : {}),
      ...(signature ? { signature: true } : {}),
    },
  };
}

/** One mark as Survey's own, or null when Survey has nothing like it. */
export function surveyItemFromMark(mark: CopiedMark, page: PageSizePt): SurveyItem | null {
  const geometry = canonicalGeometry(mark.stroke);
  if (!geometry) return null;
  const stroke = { ...mark.stroke, geometry } as CanonicalAnnotationStroke;
  if (stroke.textMarkup || stroke.pageScale) return null;
  const id = crypto.randomUUID();
  const toPt = (point: AnnotationPoint): Point => ({ x: point.xPct * page.width, y: point.yPct * page.height });
  const segments = geometry.type === "centerline" ? geometry.segments.map((segment) => segment.map(toPt)) : [];
  const points = segments[0] ?? [];
  if (stroke.text?.kind === "callout") return calloutItem(stroke, points, page, id);
  let object: SurveyObject | null = null;
  if (stroke.text) object = textObject(stroke, points);
  else if (stroke.image) object = imageObject(stroke, points);
  else if (stroke.counter) {
    const body = counterBody(stroke.points, page);
    if (!body) return null;
    object = {
      ...ENVELOPE,
      type: "Circle",
      left: round(body.center.x - body.radius),
      top: round(body.center.y - body.radius),
      width: round(body.radius * 2),
      height: round(body.radius * 2),
      radius: round(body.radius),
      fill: colour(counterPinColor(stroke), stroke.shape?.fillOpacity ?? 1),
      stroke: null,
      strokeWidth: 0,
      data: { type: "counter", ...stroke.counter, numberColor: sixDigits(stroke.color) },
    };
  } else if (stroke.link) {
    // A link to a page only means something in the document it was made in.
    if (stroke.link.kind !== "url") return null;
    const angle = stroke.rotationDeg ?? 0;
    const width = round(stroke.widthPx * PT_PER_PAGE_PX);
    const linkStyle = stroke.link.style ?? "box";
    object = {
      ...ENVELOPE,
      type: "Rect",
      ...sizes(unturned(points, angle).box),
      angle,
      rx: 0,
      ry: 0,
      fill: LINK_FILL,
      stroke: colour(stroke.color, stroke.opacity),
      strokeWidth: width,
      strokeUniform: true,
      strokeDashArray: linkStyle === "dashed" ? [width * 4, width * 2] : null,
      data: { link: { kind: "url", href: stroke.link.href }, linkStyle, subject: "Hyperlink" },
    };
  } else if (stroke.shape) object = segments.length > 0 ? shapeObject(stroke, segments, toPt) : inkObject(mark.kind, stroke, id, toPt);
  else object = inkObject(mark.kind, stroke, id, toPt);
  return object && { kind: "mark", object: { ...object, id, data: { ...object.data, ...words(stroke), id } } };
}

/** The box round what will be placed, as Survey's copy measures it. */
export function surveyItemBox(item: SurveyItem, page: PageSizePt): Box | null {
  if (item.kind === "mark") return getAnnotationBBox(item.object) as Box | null;
  const { arrowTip, knee, textBoxPosition, textBoxWidth, textBoxHeight } = item.callout as {
    arrowTip: Point; knee: Point; textBoxPosition: Point; textBoxWidth: number; textBoxHeight: number;
  };
  return boxAround(
    [arrowTip, knee, textBoxPosition, { x: textBoxPosition.x + textBoxWidth, y: textBoxPosition.y + textBoxHeight }].map(
      (point) => ({ x: point.x * page.width, y: point.y * page.height }),
    ),
  );
}

/**
 * The marks as one library item, in the order they are drawn, and how many
 * could not go in. Null when none could.
 */
export function libraryPayloadFromMarks(
  marks: readonly CopiedMark[],
  page: PageSizePt,
): { payload: LibraryPayload; left: number } | null {
  const items = marks.flatMap((mark) => surveyItemFromMark(mark, page) ?? []);
  const boxes = items.flatMap((item) => surveyItemBox(item, page) ?? []);
  if (boxes.length === 0) return null;
  const extent = boxAround(
    boxes.flatMap((box) => [
      { x: box.left, y: box.top },
      { x: box.left + box.width, y: box.top + box.height },
    ]),
  );
  const payload = libraryPayloadFromClipboard({
    items,
    pageWidth: page.width,
    pageHeight: page.height,
    origin: { left: extent.left, top: extent.top },
    extent,
  }) as LibraryPayload | null;
  return payload && { payload, left: marks.length - items.length };
}

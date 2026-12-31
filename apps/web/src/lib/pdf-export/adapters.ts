// Each adapter converts one normalized annotation into exactly one native PDF
// annotation object. Returning null rejects unsupported or degenerate geometry.

import { counterDrawing, counterOutline } from "@/lib/counter-marks";
import type { LinkRect } from "@/lib/survey-tool-marks";
import { dashCap, describedDash, lineDash } from "@/lib/line-dash";
import { REDACTION_OUTLINE, textMarkupDrawing, textMarkupSubtype } from "@/lib/text-markup";
import { textBoxFrame, textBoxPaddingPx, textFont, type TextFormat } from "@/lib/text-format";
import {
  cloudCommands,
  cloudFillCommands,
  DEFAULT_CLOUD_INTENSITY,
  sampleCloudCommands,
} from "@/lib/markup-geometry/cloud";
import {
  circlePolyline,
  calloutHeadParts,
  calloutHeadSize,
  calloutHeadStroke,
  calloutLeaderBody,
  pathArrowheads,
  shaftBetweenHeads,
  type ArrowheadPart,
} from "@/lib/markup-geometry/arrowheads";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { CloudCommand } from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";
import { HATCH_LINE_WIDTH_PT, type HatchPattern } from "@/lib/markup-geometry/hatch";
import { hatchSegments, type HatchShape } from "@/lib/markup-geometry/hatch-lines";
import { variableWidthPolygon } from "@/lib/markup-geometry/pen-types";
import { PDFDict, PDFHexString, PDFName } from "pdf-lib";
import { writeMarkMade } from "./mark-made";
import { ARROWHEAD_TO_PDF_LINE_ENDING, nativeShapeEntries } from "./native-shape";

export { ARROWHEAD_TO_PDF_LINE_ENDING } from "./native-shape";
import { createNodeLabelLayout, ellipsizeNodeLabel, measureStandardPdfText, nodePinDiameterPt } from "./node-label-layout";
import {
  getStandardTextFont,
  layoutFreeTextCommands,
  measureFreeTextRequiredHeightPt,
  rotatedTextAppearance,
} from "./rotated-text-appearance";
import {
  canEncodeWinAnsi,
  createNodeTextMeasurer,
  unicodeNodeLabelImage,
  unicodePinBadgeImage,
} from "./unicode-text-appearance";
import type { PDFDocument, PDFPage, PDFRef } from "pdf-lib";
import {
  measureDimension,
  measureReading,
  measureSides,
  surveyMeasureMark,
} from "@/lib/measure/survey-measure";
import {
  DIMENSION_CAPTION_BG_PAD_PT,
  DIMENSION_EXTENSION_PT,
} from "@/vendor/survey-viewer/src/utils/measure/dimensionLine";
import { layoutMeasureLabel } from "@/vendor/survey-viewer/src/utils/measure/measureScale";
import { stampLayout, stampTextWidth } from "@/lib/stamp-layout";
import {
  displaySizeForPage,
  pctPointToPdfPoint,
  pctRectToPdfRect,
  type MediaBoxSize,
  type PageRotation,
  type PctPoint,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportCircle,
  ExportHighlight,
  ExportImage,
  ExportInk,
  ExportLine,
  ExportLineStyle,
  ExportCounter,
  ExportLink,
  ExportDimension,
  ExportMeasureLabel,
  ExportStamp,
  ExportPolygon,
  ExportSquare,
  ExportText,
} from "./export-annotation";
import {
  annotationName,
  attachAnnotationToPage,
  borderArray,
  cssPixelsToPdfPoints,
  cssColorToRgbTriplet,
  pdfString,
  registerAnnotationDict,
  writeMarkWords,
} from "./pdf-export-shared";
import {
  ellipseAppearancePath,
  pdfNumberToken,
  registerNormalAppearance,
  strokePaddedPdfRect,
} from "./appearance-stream";

/** Page context handed to every adapter. */
export type AdapterContext = {
  pdfDoc: PDFDocument;
  page: PDFPage;
  media: MediaBoxSize;
  rotation: PageRotation;
  userUnit: number;
  /** Embedded pictures, by annotation id (Images on a page). */
  images?: ReadonlyMap<string, PDFRef>;
  /** The page of this file a link opens; null for one that isn't in it. */
  /** A page of another plan, by its number in the walk's file; null when that file doesn't hold it. */
  walkPageNumber?: (floorId: string, pageIndex: number) => number | null;
  linkPage?: (pageIndex: number) => { page: PDFPage; media: MediaBoxSize; rotation: PageRotation } | null;
  placeNodeLabel?: ReturnType<typeof createNodeLabelLayout>;
  /** The Solid highlights already written on this page, by their paint. */
  solidHighlights?: Map<string, { x: number; y: number }[][]>;
  /** Puts a label that has no room on the plan in the Node key, and gives its number there. */
  listNodeLabel?: (label: string) => number;
  /** When this file is written: the change date of its marks. */
  writtenAt?: string | null;
};

type Adapter<T extends ExportAnnotation> = (
  annotation: T,
  context: AdapterContext,
) => PDFRef | null;

function boundsFromPdfPoints(points: { x: number; y: number }[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

function appearancePoint(
  point: { x: number; y: number },
  rect: { x1: number; y1: number },
): string {
  return `${pdfNumberToken(point.x - rect.x1)} ${pdfNumberToken(point.y - rect.y1)}`;
}

function rectDifferences(
  rect: { x1: number; y1: number; x2: number; y2: number },
  geometry: { x1: number; y1: number; x2: number; y2: number },
): [number, number, number, number] {
  return [
    Math.max(0, geometry.x1 - rect.x1),
    Math.max(0, rect.y2 - geometry.y2),
    Math.max(0, rect.x2 - geometry.x2),
    Math.max(0, geometry.y1 - rect.y1),
  ];
}

function strokeAndFillCommands({
  strokeWidth,
  stroke,
  fill,
  path,
  squareCorners,
  lineStyle,
}: {
  strokeWidth: number;
  stroke: [number, number, number];
  fill: [number, number, number] | null;
  path: string;
  squareCorners?: boolean;
  lineStyle?: string;
}): string {
  return [
    lineStyle ? lineDashCommand(lineStyle, strokeWidth) : null,
    `${pdfNumberToken(strokeWidth)} w`,
    lineCapCommand(lineStyle, true),
    squareCorners ? "0 j" : "1 j",
    `${stroke.map(pdfNumberToken).join(" ")} RG`,
    fill ? `${fill.map(pdfNumberToken).join(" ")} rg` : null,
    path,
    // A width of 0 still draws a hairline in a PDF: with no line, only fill.
    fill ? (strokeWidth > 0 ? "B" : "f") : "S",
  ]
    .filter((value): value is string => value !== null)
    .join("\n");
}

/** The PDF line cap: 0 is flat, 1 is round. */
function lineCapCommand(lineStyle: string | undefined, closed: boolean): string {
  return dashCap(lineStyle, closed) === "butt" ? "0 J" : "1 J";
}

function lineDashCommand(
  lineStyle: string | undefined,
  strokeWidth: number,
): string {
  const dash = lineDash(lineStyle, strokeWidth);
  return dash.length > 0 ? `[${dash.map(pdfNumberToken).join(" ")}] 0 d` : "[] 0 d";
}

function cloudPathCommands(
  commands: readonly CloudCommand[],
  at: (x: number, y: number) => string,
  paint: string,
): string {
  return commands
    .map((command) =>
      command[0] === "M"
        ? `${at(command[1], command[2])} m`
        : command[0] === "L"
          ? `${at(command[1], command[2])} l`
          : command[0] === "C"
            ? `${at(command[1], command[2])} ${at(command[3], command[4])} ${at(command[5], command[6])} c`
            : "h",
    )
    .concat(paint)
    .join("\n");
}

function arrowheadCommands(
  heads: readonly ArrowheadPart[],
  at: (x: number, y: number) => string,
): string {
  return heads
    .map((part) => {
      const points = part.type === "circle" ? circlePolyline(part) : part.points;
      const body = points
        .map((point, index) => `${at(point.x, point.y)} ${index === 0 ? "m" : "l"}`)
        .join("\n");
      if (part.type === "circle") return `${body}\nh\nS`;
      return `${body}\n${part.filled ? "h\nf" : part.closed ? "h\nS" : "S"}`;
    })
    .join("\n");
}

/** Heads are worked out with y pointing down; a PDF page's y points up. */
const flipped = (point: { x: number; y: number }) => ({ x: point.x, y: -point.y });
/** Crowns are worked out on the page as it shows (y down), so an open cloud
 * bulges to the same side in the PDF as on screen; then they are flipped back. */
const flippedCloud = (commands: CloudCommand[] | null) =>
  commands?.map(([verb, ...values]) => [verb, ...values.map((value, i) => (i % 2 ? -value : value))] as CloudCommand) ?? null;
const flippedHead = (part: ArrowheadPart): ArrowheadPart =>
  part.type === "circle" ? { ...part, cy: -part.cy } : { ...part, points: part.points.map(flipped) };

function resolveCalloutArrowhead(style: string | undefined): ArrowheadStyle {
  if (style && Object.prototype.hasOwnProperty.call(ARROWHEAD_TO_PDF_LINE_ENDING, style)) {
    return style as ArrowheadStyle;
  }
  return "solidTriangle";
}

type TextFormatWithBorderStyle = TextFormat & {
  lineStyle?: string;
  cloudIntensity?: number;
};

function parseTextBorderStyle(format: TextFormat | undefined): {
  isCloud: boolean;
  dashStyle: ExportLineStyle | undefined;
  cloudIntensity: number;
} {
  const extended = format as TextFormatWithBorderStyle | undefined;
  const raw = extended?.lineStyle;
  const isCloud = raw === "cloud";
  const dashStyle: ExportLineStyle | undefined =
    raw === "dashed" || raw === "dotted" || raw === "longDash" || raw === "dashDot"
      ? raw
      : undefined;
  const cloudIntensity =
    typeof extended?.cloudIntensity === "number" && Number.isFinite(extended.cloudIntensity)
      ? Math.max(1, Math.min(20, extended.cloudIntensity))
      : DEFAULT_CLOUD_INTENSITY;
  return { isCloud, dashStyle, cloudIntensity };
}

// A hatch's lines, cut to its outline, in the page's displayed points (the
// same page points the viewer lays them out in).
function hatchPaths(
  ring: readonly PctPoint[] | undefined,
  pattern: HatchPattern,
  shape: HatchShape | undefined,
  media: MediaBoxSize,
  rotation: PageRotation,
): PctPoint[][] {
  if (!ring) return [];
  const display = displaySizeForPage(media, rotation);
  return hatchSegments(ring, pattern, display.widthPt, display.heightPt, shape).map(([a, b]) => [a, b]);
}

// --- Ink ---------------------------------------------------------------------
// Freehand ink → /Ink with an InkList (array of [x,y,x,y,...] sub-paths).
export const adaptInk: Adapter<ExportInk> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  const strokeWidth = annotation.hatch
    ? HATCH_LINE_WIDTH_PT / userUnit
    : cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const sourcePaths = annotation.hatch ? hatchPaths(annotation.paths[0], annotation.hatch, annotation.hatchShape, media, rotation) : annotation.paths;
  const pdfPaths = sourcePaths
    .filter((path) => Array.isArray(path) && path.length > 0)
    .map((path) => path.map((pct) => pctPointToPdfPoint(pct, media, rotation)));
  // A cloud replaces its corner path with Survey's crowns, sized in points.
  const cloud =
    annotation.cloud && pdfPaths[0]
      ? flippedCloud(cloudCommands(
          annotation.cloud.kind,
          pdfPaths[0].map(flipped),
          annotation.cloud.intensity,
          strokeWidth,
          1,
        ))
      : null;
  const heads =
    annotation.arrowheads && pdfPaths[0]
      ? pathArrowheads(
          pdfPaths[0].map(flipped),
          annotation.arrowheads.start,
          annotation.arrowheads.end,
          strokeWidth,
        ).map(flippedHead)
      : [];
  const cloudFill =
    annotation.cloud?.fill && pdfPaths[0]
      ? flippedCloud(cloudFillCommands(
          annotation.cloud.kind,
          pdfPaths[0].map(flipped),
          annotation.cloud.intensity,
          strokeWidth,
          1,
        ))
      : null;
  const shaftPaths =
    annotation.arrowheads && pdfPaths[0]
      ? [
          shaftBetweenHeads(pdfPaths[0], annotation.arrowheads.start, annotation.arrowheads.end, strokeWidth),
          ...pdfPaths.slice(1),
        ]
      : pdfPaths;
  const linePaths = cloud ? [...sampleCloudCommands(cloud), ...pdfPaths.slice(1)] : shaftPaths;
  const headPaths = heads.map((part) =>
    part.type === "circle" ? circlePolyline(part) : part.closed ? [...part.points, part.points[0]!] : part.points,
  );
  const inkList: number[][] = [];
  const bboxPoints: { x: number; y: number }[] = [];
  for (const path of [...linePaths, ...headPaths]) {
    const flat: number[] = [];
    for (const p of path) {
      flat.push(p.x, p.y);
      bboxPoints.push(p);
    }
    if (flat.length >= 2) inkList.push(flat);
  }
  if (inkList.length === 0) return null;

  const variablePenOutline =
    !cloud &&
    !annotation.hatch &&
    Array.isArray(annotation.penWidths) &&
    pdfPaths.length === 1 &&
    pdfPaths[0] &&
    annotation.penWidths.length === pdfPaths[0].length
      ? variableWidthPolygon(
          pdfPaths[0],
          annotation.penWidths.map((f) => Math.max(0.25, (strokeWidth * f) / 2)),
        )
      : null;
  const maxPenFactor =
    variablePenOutline && annotation.penWidths
      ? Math.max(1, ...annotation.penWidths)
      : 1;
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(bboxPoints);
  const rect = strokePaddedPdfRect(
    { x1: minX, y1: minY, x2: maxX, y2: maxY },
    // A turned rectangle's square corner reaches further out than its line.
    strokeWidth * (annotation.squareCorners ? Math.SQRT2 : maxPenFactor),
    media,
  );
  const color = cssColorToRgbTriplet(annotation.color);
  const opacity = clampOpacity(annotation.opacity);
  const at = (x: number, y: number) =>
    `${pdfNumberToken(x - rect.x1)} ${pdfNumberToken(y - rect.y1)}`;
  const cloudCommandsText = cloud ? cloudPathCommands(cloud, at, "S") : null;
  const fillColor = annotation.cloud?.fill ? cssColorToRgbTriplet(annotation.cloud.fill.color) : null;
  const cloudFillText =
    cloudFill && fillColor
      ? `${fillColor.map(pdfNumberToken).join(" ")} rg\n${cloudPathCommands(cloudFill, at, "f")}\n${color.map(pdfNumberToken).join(" ")} rg`
      : null;
  const headCommands = arrowheadCommands(heads, at);
  const plainPaths = cloud ? pdfPaths.slice(1) : shaftPaths;
  const variablePenCommands = variablePenOutline
    ? variablePenOutline
        .flatMap((poly) =>
          poly
            .filter((ring) => ring.length >= 3)
            .map((ring) =>
              [
                ...ring.map(([x, y], index) => `${at(x, y)} ${index === 0 ? "m" : "l"}`),
                "h",
                "f",
              ].join("\n"),
            ),
        )
        .join("\n")
    : null;
  const pathCommands = variablePenCommands
    ? variablePenCommands
    : plainPaths
        .filter((path) => path.length > 0)
        .map((path) =>
          [
            ...path.map((point, index) => `${at(point.x, point.y)} ${index === 0 ? "m" : "l"}`),
            annotation.squareCorners ? "s" : "S",
          ].join("\n"),
        )
        .join("\n");
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    ...(cloudFillText && annotation.cloud?.fill
      ? { fillOpacity: clampOpacity(annotation.cloud.fill.opacity) }
      : {}),
    ...(annotation.blendMode === "Multiply" ? { blendMode: "Multiply" as const } : {}),
    commands: [
      `${pdfNumberToken(strokeWidth)} w`,
      lineCapCommand(annotation.lineStyle, annotation.closed === true),
      annotation.squareCorners ? "0 j" : "1 j",
      lineDashCommand(annotation.lineStyle, strokeWidth),
      `${color.map(pdfNumberToken).join(" ")} RG`,
      `${color.map(pdfNumberToken).join(" ")} rg`,
      cloudFillText,
      pathCommands,
      cloudCommandsText,
      // Endings are drawn solid even on a dashed line.
      headCommands ? `[] 0 d\n0 J\n0 j\n${headCommands}` : null,
    ]
      .filter((value): value is string => Boolean(value))
      .join("\n"),
  });
  const native =
    annotation.shape && annotation.paths.length === 1 && pdfPaths[0]
      ? nativeShapeEntries({
          pdfDoc,
          shape: annotation.shape,
          path: pdfPaths[0],
          rect,
          color,
          strokeWidth,
          lineStyle: annotation.lineStyle,
          cloudIntensity: annotation.cloud?.intensity,
          heads: annotation.arrowheads,
        })
      : null;
  if (native && fillColor) native.IC = fillColor;
  const dict = {
    Type: "Annot",
    ...(native ?? { Subtype: "Ink", InkList: inkList }),
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: color,
    Border: borderArray(strokeWidth),
    CA: opacity,
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Polygon (post-erase outline) -------------------------------------------
// Hole-bearing outlines are rejected during mapping rather than silently
// flattening their geometry into a visually incorrect polygon.
export const adaptPolygon: Adapter<ExportPolygon> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  const outer = annotation.rings[0];
  if (!Array.isArray(outer) || outer.length < 3) return null;

  const vertices: number[] = [];
  const bboxPoints: { x: number; y: number }[] = [];
  for (const pct of outer) {
    const p = pctPointToPdfPoint(pct, media, rotation);
    vertices.push(p.x, p.y);
    bboxPoints.push(p);
  }
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(bboxPoints);
  // An erased mark's outline has no line, only its fill.
  const strokeWidth =
    annotation.strokeWidthPx > 0 ? cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit) : 0;
  const rect = strokePaddedPdfRect(
    { x1: minX, y1: minY, x2: maxX, y2: maxY },
    // Half a point round a bare fill, so a sliver still has a box to draw in.
    (strokeWidth || 1) * (annotation.squareCorners ? Math.SQRT2 : 1),
    media,
  );
  const stroke = cssColorToRgbTriplet(annotation.color);
  const fill = annotation.fill
    ? cssColorToRgbTriplet(annotation.fill)
    : null;
  const opacity = clampOpacity(annotation.opacity);
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    ...(annotation.fillOpacity === undefined
      ? {}
      : { fillOpacity: clampOpacity(annotation.fillOpacity) }),
    ...(annotation.blendMode === "Multiply" ? { blendMode: "Multiply" as const } : {}),
    commands: strokeAndFillCommands({
      strokeWidth,
      stroke,
      fill,
      squareCorners: annotation.squareCorners,
      lineStyle: annotation.lineStyle,
      path: [
        `${appearancePoint(bboxPoints[0]!, rect)} m`,
        ...bboxPoints.slice(1).map((point) => `${appearancePoint(point, rect)} l`),
        "h",
      ].join("\n"),
    }),
  });

  const native = annotation.shape
    ? nativeShapeEntries({
        pdfDoc,
        shape: annotation.shape,
        path: bboxPoints,
        closed: true,
        rect,
        color: stroke,
        strokeWidth,
        lineStyle: annotation.lineStyle,
      })
    : null;
  const dict: Record<string, unknown> = {
    Type: "Annot",
    ...(native ?? { Subtype: "Polygon", Vertices: vertices }),
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: stroke,
    Border: borderArray(strokeWidth),
    CA: opacity,
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  if (fill) dict.IC = fill;
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Square ------------------------------------------------------------------
export const adaptSquare: Adapter<ExportSquare> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) return null;
  const geometryRect = pctRectToPdfRect(annotation, media, rotation);
  const strokeWidth = cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const rect = strokePaddedPdfRect(geometryRect, strokeWidth, media);
  const stroke = cssColorToRgbTriplet(annotation.color);
  const fill = annotation.fill
    ? cssColorToRgbTriplet(annotation.fill)
    : null;
  const opacity = clampOpacity(annotation.opacity);
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    commands: strokeAndFillCommands({
      strokeWidth,
      stroke,
      fill,
      path: `${pdfNumberToken(geometryRect.x1 - rect.x1)} ${pdfNumberToken(geometryRect.y1 - rect.y1)} ${pdfNumberToken(geometryRect.x2 - geometryRect.x1)} ${pdfNumberToken(geometryRect.y2 - geometryRect.y1)} re`,
    }),
  });

  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Square",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: stroke,
    Border: borderArray(strokeWidth),
    RD: rectDifferences(rect, geometryRect),
    CA: opacity,
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  if (fill) dict.IC = fill;
  return registerAnnotationDict(pdfDoc, dict);
};

function displayBasisInPdf(
  media: MediaBoxSize,
  rotation: PageRotation,
  display: { widthPt: number; heightPt: number },
): {
  toPdf: (xPt: number, yPt: number) => { x: number; y: number };
  u: { x: number; y: number };
  v: { x: number; y: number };
} {
  const toPdf = (xPt: number, yPt: number) =>
    pctPointToPdfPoint({ xPct: xPt / display.widthPt, yPct: yPt / display.heightPt }, media, rotation);
  const origin = toPdf(0, 0);
  const right = toPdf(1, 0);
  const up = toPdf(0, -1);
  return {
    toPdf,
    u: { x: right.x - origin.x, y: right.y - origin.y },
    v: { x: up.x - origin.x, y: up.y - origin.y },
  };
}

// --- Circle ------------------------------------------------------------------
export const adaptCircle: Adapter<ExportCircle> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  if (annotation.pinMarker) {
    const display = displaySizeForPage(media, rotation);
    if (!(display.widthPt > 0) || !(display.heightPt > 0)) return null;
    const { look } = annotation.pinMarker;
    const diameterPt = nodePinDiameterPt(display);
    const radiusPt = diameterPt / 2;
    // On the page a Node is 22 px across, with a 3 px ring and 9 px letters.
    const px = diameterPt / 22;
    const ringPt = 3 * px;
    const haloPt = 0.75;
    const image = look.picture?.src ? ctx.images?.get(look.picture.src) : undefined;
    const picture = image && look.picture ? look.picture : null;
    const bare = picture?.bare ?? false;
    const ring = bare || look.ring === null ? null : cssColorToRgbTriplet(look.ring);
    const fill = bare || look.fill === null ? null : cssColorToRgbTriplet(look.fill);

    const minX = media.xPt ?? 0;
    const minY = media.yPt ?? 0;
    const maxX = minX + media.widthPt;
    const maxY = minY + media.heightPt;
    const rawCenter = pctPointToPdfPoint(annotation.pinMarker.center, media, rotation);
    const pad = radiusPt + haloPt;
    const cx = Math.min(Math.max(rawCenter.x, minX + pad), Math.max(minX + pad, maxX - pad));
    const cy = Math.min(Math.max(rawCenter.y, minY + pad), Math.max(minY + pad, maxY - pad));
    const { u, v } = displayBasisInPdf(media, rotation, display);

    // The picture covers the space inside the ring; with no ring all of it shows, at its own shape.
    const box = bare || !ring ? diameterPt : diameterPt - 2 * ringPt;
    const aspect = (picture?.width || 1) / (picture?.height || 1);
    const fit = bare ? Math.max(1, aspect) : Math.min(1, aspect);
    const pictureW = picture ? (box * aspect / fit) * picture.scale : 0;
    const pictureH = picture ? (box / fit) * picture.scale : 0;
    const shiftX = (picture?.x ?? 0) * 0.5 * box;
    const shiftY = -(picture?.y ?? 0) * 0.5 * box;
    const reach = bare
      ? Math.max(radiusPt, Math.abs(shiftX) + pictureW / 2, Math.abs(shiftY) + pictureH / 2)
      : pad;
    const rect = {
      x1: Math.max(minX, cx - reach),
      y1: Math.max(minY, cy - reach),
      x2: Math.min(maxX, cx + reach),
      y2: Math.min(maxY, cy + reach),
    };
    const opacity = clampOpacity(annotation.opacity);
    const centerX = cx - rect.x1;
    const centerY = cy - rect.y1;
    /** A spot measured from the Node's middle, across and up as the page is read. */
    const at = (across: number, up: number) =>
      [centerX + u.x * across + v.x * up, centerY + u.y * across + v.y * up] as const;
    const circle = (radius: number) =>
      ellipseAppearancePath(centerX - radius, centerY - radius, radius * 2, radius * 2);
    const numbers = (values: readonly number[]) => values.map(pdfNumberToken).join(" ");
    const place = (width: number, height: number, across = 0, up = 0) =>
      `${numbers([u.x * width, u.y * width, v.x * height, v.y * height, ...at(across - width / 2, up - height / 2)])} cm`;

    const badge = picture ? "" : look.glyph;
    const ink = cssColorToRgbTriplet(look.ink);
    const badgeFontPt = 9 * px;
    const badgeImage = badge && !canEncodeWinAnsi(badge)
      ? unicodePinBadgeImage(pdfDoc, badge, diameterPt, badgeFontPt, look.ink)
      : null;
    const letters = badge.length > 0 && canEncodeWinAnsi(badge);
    const word = letters
      ? [
          "BT",
          `/HelvB ${pdfNumberToken(badgeFontPt)} Tf`,
          `${numbers([u.x, u.y, v.x, v.y, ...at(-helveticaWidth(badge, badgeFontPt, true) / 2, -badgeFontPt * 0.36)])} Tm`,
        ]
      : [];
    const bodyCommands = [
      // A white edge keeps the ring clear of dark or busy plans.
      ...(ring ? ["1 1 1 rg", circle(pad), "f"] : []),
      ...(fill ? [`${numbers(fill)} rg`, circle(radiusPt), "f"] : []),
      ...(picture
        ? ["q", ...(bare ? [] : [circle(box / 2), "W n"]), place(pictureW, pictureH, shiftX, shiftY), "/Picture Do", "Q"]
        : []),
      ...(ring ? [`${pdfNumberToken(ringPt)} w`, `${numbers(ring)} RG`, circle(radiusPt - ringPt / 2), "S"] : []),
      ...(badgeImage ? ["q", place(diameterPt, diameterPt), "/Glyphs Do", "Q"] : []),
      ...(letters && look.outlined ? [...word, `1 Tr 0 0 0 RG ${pdfNumberToken(px)} w 1 j`, `${winAnsiHex(badge)} Tj`, "ET"] : []),
      ...(letters ? [...word, `0 Tr ${numbers(ink)} rg`, `${winAnsiHex(badge)} Tj`, "ET"] : []),
    ].join("\n");
    const appearance = pdfDoc.context.register(
      pdfDoc.context.flateStream(`q\n/GS0 gs\n${bodyCommands}\nQ\n`, {
        Type: "XObject",
        Subtype: "Form",
        FormType: 1,
        BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
        Matrix: [1, 0, 0, 1, 0, 0],
        Resources: {
          ExtGState: {
            GS0: { Type: "ExtGState", CA: opacity, ca: opacity },
          },
          ...(badgeImage || picture
            ? { XObject: { ...(badgeImage ? { Glyphs: badgeImage } : {}), ...(picture ? { Picture: image } : {}) } }
            : {}),
          ...(letters
            ? {
                Font: {
                  HelvB: {
                    Type: "Font",
                    Subtype: "Type1",
                    BaseFont: "Helvetica-Bold",
                    Encoding: "WinAnsiEncoding",
                  },
                },
              }
            : {}),
        },
      }),
    );
    const inset = (from: number, to: number) => Math.max(0, to - from);
    const dict: Record<string, unknown> = {
      Type: "Annot",
      Subtype: "Circle",
      Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
      C: cssColorToRgbTriplet(annotation.color),
      ...(fill ? { IC: fill } : {}),
      Border: borderArray(ring ? ringPt : 0),
      RD: [
        inset(rect.x1, cx - radiusPt),
        inset(rect.y1, cy - radiusPt),
        inset(cx + radiusPt, rect.x2),
        inset(cy + radiusPt, rect.y2),
      ],
      CA: opacity,
      Contents: pdfTextString(badge),
      NM: pdfString(annotationName(annotation.id)),
      P: page.ref,
      F: 4,
      AP: { N: appearance },
    };
    return registerAnnotationDict(pdfDoc, dict);
  }
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) return null;
  const geometryRect = pctRectToPdfRect(annotation, media, rotation);
  const strokeWidth = cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const rect = strokePaddedPdfRect(geometryRect, strokeWidth, media);
  const stroke = cssColorToRgbTriplet(annotation.color);
  const fill = annotation.fill
    ? cssColorToRgbTriplet(annotation.fill)
    : null;
  const opacity = clampOpacity(annotation.opacity);
  const left = geometryRect.x1 - rect.x1;
  const bottom = geometryRect.y1 - rect.y1;
  const width = geometryRect.x2 - geometryRect.x1;
  const height = geometryRect.y2 - geometryRect.y1;
  const ellipsePath = ellipseAppearancePath(left, bottom, width, height);
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    commands: strokeAndFillCommands({
      strokeWidth,
      stroke,
      fill,
      path: ellipsePath,
    }),
  });

  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Circle",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: stroke,
    Border: borderArray(strokeWidth),
    RD: rectDifferences(rect, geometryRect),
    CA: opacity,
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  if (fill) dict.IC = fill;
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Line / Arrow ------------------------------------------------------------
// /Line with /L endpoints. /LE applies OpenArrow to the destination endpoint.
export const adaptLine: Adapter<ExportLine> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  const a = pctPointToPdfPoint(annotation.start, media, rotation);
  const b = pctPointToPdfPoint(annotation.end, media, rotation);
  if (a.x === b.x && a.y === b.y) return null;

  const strokeWidth = cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const appearancePoints = [a, b];
  let arrowPoints: [{ x: number; y: number }, { x: number; y: number }] | null = null;
  if (annotation.arrow) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const ux = dx / length;
    const uy = dy / length;
    const arrowLength = Math.max(strokeWidth * 4, 8 / userUnit);
    const arrowWidth = arrowLength * 0.5;
    const baseX = b.x - ux * arrowLength;
    const baseY = b.y - uy * arrowLength;
    arrowPoints = [
      { x: baseX + -uy * arrowWidth, y: baseY + ux * arrowWidth },
      { x: baseX - -uy * arrowWidth, y: baseY - ux * arrowWidth },
    ];
    appearancePoints.push(...arrowPoints);
  }
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(appearancePoints);
  const rect = strokePaddedPdfRect(
    { x1: minX, y1: minY, x2: maxX, y2: maxY },
    strokeWidth,
    media,
  );
  const color = cssColorToRgbTriplet(annotation.color);
  const opacity = clampOpacity(annotation.opacity);
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    ...(annotation.blendMode === "Multiply" ? { blendMode: "Multiply" as const } : {}),
    commands: [
      `${pdfNumberToken(strokeWidth)} w`,
      "1 J",
      "1 j",
      lineDashCommand(annotation.lineStyle, strokeWidth),
      `${color.map(pdfNumberToken).join(" ")} RG`,
      `${appearancePoint(a, rect)} m`,
      `${appearancePoint(b, rect)} l`,
      "S",
      arrowPoints
        ? `${appearancePoint(arrowPoints[0], rect)} m\n${appearancePoint(b, rect)} l\n${appearancePoint(arrowPoints[1], rect)} l\nS`
        : null,
    ]
      .filter((value): value is string => value !== null)
      .join("\n"),
  });
  const dict: Record<string, unknown> = {
    Type: "Annot",
    Subtype: "Line",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    L: [a.x, a.y, b.x, b.y],
    C: color,
    Border: borderArray(strokeWidth),
    CA: opacity,
    Contents: pdfString(""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  if (annotation.arrow) {
    dict.LE = [PDFName.of("None"), PDFName.of("OpenArrow")];
  }
  return registerAnnotationDict(pdfDoc, dict);
};

// --- Highlight ---------------------------------------------------------------
// /Highlight QuadPoints use TL, TR, BL, BR order.
export const adaptHighlight: Adapter<ExportHighlight> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const bands = (annotation.bands?.length ? annotation.bands : [annotation]).filter(
    (band) => band.widthPct > 0 && band.heightPct > 0,
  );
  if (bands.length === 0) return null;

  const corners = bands.map((band) => {
    const at = (xPct: number, yPct: number) => pctPointToPdfPoint({ xPct, yPct }, media, rotation);
    const right = band.leftPct + band.widthPct;
    const bottom = band.topPct + band.heightPct;
    // From the words' own top left round, so another reader draws the line under them too.
    const ring = [at(band.leftPct, band.topPct), at(right, band.topPct), at(right, bottom), at(band.leftPct, bottom)];
    const corner = (index: number) => ring[(index + (annotation.turn ?? 0) / 90) % 4]!;
    return { tl: corner(0), tr: corner(1), br: corner(2), bl: corner(3) };
  });
  const quadPoints = corners.flatMap(({ tl, tr, bl, br }) => [
    tl.x, tl.y,
    tr.x, tr.y,
    bl.x, bl.y,
    br.x, br.y,
  ]);
  // Drawn by the viewer's own rules on the page as it is shown, then placed in the PDF.
  const display = displaySizeForPage(media, rotation);
  const drawing = textMarkupDrawing(
    annotation.markupKind ?? "highlight",
    bands.map((band) => ({
      left: band.leftPct * display.widthPt,
      top: band.topPct * display.heightPt,
      width: band.widthPct * display.widthPt,
      height: band.heightPct * display.heightPt,
    })),
    1,
    annotation.turn,
  );
  const runs = drawing.runs.map((run) =>
    run.map(({ x, y }) => pctPointToPdfPoint({ xPct: x / display.widthPt, yPct: y / display.heightPt }, media, rotation)),
  );
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([
    ...corners.flatMap(({ tl, tr, bl, br }) => [tl, tr, bl, br]),
    ...runs.flat(),
  ]);
  const ink = (drawing.lineWidth ?? 0) / 2;
  const rect = { x1: minX - ink, y1: minY - ink, x2: maxX + ink, y2: maxY + ink };
  const isLine = drawing.lineWidth !== null;
  // A redaction that has not been applied covers nothing, and shows as Survey's outline.
  const color = annotation.markupKind === "redact"
    ? cssColorToRgbTriplet(REDACTION_OUTLINE.color, "#FF0000")
    : cssColorToRgbTriplet(annotation.color, isLine ? "#FF0000" : "#FFFF00");
  const opacity = clampOpacity(annotation.opacity);
  const solid = !annotation.markupKind && annotation.blendMode === "Normal";
  const paintKey = `${color.join(" ")}:${opacity}`;
  const covered = (solid && ctx.solidHighlights?.get(paintKey)) || [];
  if (solid) ctx.solidHighlights?.set(paintKey, [...covered, ...runs]);
  const commands = [
    // Where Solid highlights of one paint cross, only the first is painted, so it is no darker there.
    ...covered.flatMap((run) => [
      `0 0 ${pdfNumberToken(rect.x2 - rect.x1)} ${pdfNumberToken(rect.y2 - rect.y1)} re`,
      ...run.map((point, index) => `${appearancePoint(point, rect)} ${index === 0 ? "m" : "l"}`),
      "h W* n",
    ]),
    `${color.map(pdfNumberToken).join(" ")} ${isLine ? "RG" : "rg"}`,
    ...(isLine ? [`${pdfNumberToken(drawing.lineWidth!)} w`, "1 J", "1 j"] : []),
    ...runs.flatMap((run) => [
      ...run.map((point, index) => `${appearancePoint(point, rect)} ${index === 0 ? "m" : "l"}`),
      ...(drawing.closed ? ["h"] : []),
    ]),
    isLine ? "S" : "f",
  ];
  const appearance = registerNormalAppearance({
    pdfDoc,
    rect,
    opacity,
    ...(!annotation.markupKind && annotation.blendMode !== "Normal" ? { blendMode: "Multiply" as const } : {}),
    commands: commands.join("\n"),
  });

  const dict = {
    Type: "Annot",
    Subtype: textMarkupSubtype(annotation.markupKind),
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    QuadPoints: quadPoints,
    C: color,
    CA: opacity,
    Contents: pdfString(annotation.contents ?? ""),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  };
  return registerAnnotationDict(pdfDoc, dict);
};

/** PDF /Q: 0 left, 1 centre, 2 right. PDF has no justify; it reads as left. */
export function freeTextQuadding(align: TextFormat["textAlign"]): 0 | 1 | 2 {
  return align === "center" ? 1 : align === "right" ? 2 : 0;
}

export function freeTextDefaultStyle(
  format: TextFormat | undefined,
  fontSizePt: number,
  color: [number, number, number],
): string {
  const hex = color
    .map((channel) => Math.round(Math.min(1, Math.max(0, channel)) * 255).toString(16).padStart(2, "0"))
    .join("");
  const lines = [format?.underline ? "underline" : "", format?.strike ? "line-through" : ""]
    .filter(Boolean)
    .join(" ");
  return [
    `font: ${format?.italic ? "italic " : ""}${format?.bold ? "bold " : ""}${pdfNumberToken(fontSizePt)}pt ${textFont(format).value}`,
    `text-align:${format?.textAlign ?? "left"}`,
    `color:#${hex}`,
    ...(lines ? [`text-decoration:${lines}`] : []),
  ].join("; ");
}

export const adaptText: Adapter<ExportText> = (annotation, ctx) => {
  if (!annotation.value.trim()) return null;
  if (annotation.nodeLabel) {
    const { media, rotation, pdfDoc, page } = ctx;
    const display = displaySizeForPage(media, rotation);
    if (!(display.widthPt > 0) || !(display.heightPt > 0)) return null;

    const sourceLines = annotation.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (sourceLines.length === 0) return null;

    const shortSide = Math.min(display.widthPt, display.heightPt);
    const titleFontPt = Math.min(11, Math.max(8.5, shortSide * 0.0062), shortSide * 0.2);
    const subFontPt = titleFontPt * 0.86;
    const lineHeight = titleFontPt * 1.28;
    const padX = titleFontPt * 0.55;
    const padY = titleFontPt * 0.36;
    const margin = Math.min(4, shortSide * 0.1);
    const maxBoxW = Math.min(220, Math.max(40, display.widthPt * 0.3), display.widthPt - margin * 2);
    const maxLines = Math.max(1, Math.floor((display.heightPt - margin * 2 - padY * 2) / lineHeight));
    const visibleLines = sourceLines.slice(0, Math.min(2, maxLines));
    if (sourceLines.length > visibleLines.length) {
      visibleLines[visibleLines.length - 1] = sourceLines.slice(visibleLines.length - 1).join(" ");
    }

    const titleFont = getStandardTextFont({ ...annotation, format: { bold: true } }, ctx);
    const subFont = getStandardTextFont({ ...annotation, format: {} }, ctx);
    const supported = new Set(titleFont.getCharacterSet());
    const browserMeasure = visibleLines.some((line) => Array.from(line).some((char) => !supported.has(char.codePointAt(0)!)))
      ? createNodeTextMeasurer()
      : null;
    const titleWidth = measureStandardPdfText(titleFont, titleFontPt);
    const subWidth = measureStandardPdfText(subFont, subFontPt);
    const measure = (text: string, index: number) => browserMeasure
      ? browserMeasure(text, index === 0 ? titleFontPt : subFontPt, index === 0)
      : (index === 0 ? titleWidth : subWidth)(text);
    const nativeText = (line: string) => Array.from(line, (char) => supported.has(char.codePointAt(0)!) ? char : "?").join("");
    let lines = visibleLines.map((line, index) => {
      const paintable = browserMeasure ? line : nativeText(line);
      return ellipsizeNodeLabel(paintable, maxBoxW - padX * 2, (value) => measure(value, index));
    });
    let boxW = Math.min(maxBoxW, Math.max(titleFontPt * 4, Math.max(...lines.map(measure)) + padX * 2));
    let boxH = lines.length * lineHeight + padY * 2;
    const anchor = annotation.nodeLabel.anchor;
    const place = ctx.placeNodeLabel ?? createNodeLabelLayout(display, [anchor]);
    let box = place(anchor, boxW, boxH, ctx.listNodeLabel !== undefined);
    if (!box) {
      // No room for the name: a number here, the name in the Node key (#725).
      lines = [String(ctx.listNodeLabel!(sourceLines.join(", ")))];
      boxW = measure(lines[0]!, 0) + padX * 2;
      boxH = lineHeight + padY * 2;
      box = place(anchor, boxW, boxH);
    }
    const { x: left, y: top } = box;

    const { toPdf, u, v } = displayBasisInPdf(media, rotation, display);
    const corners = [
      toPdf(left, top + boxH),
      toPdf(left + boxW, top + boxH),
      toPdf(left + boxW, top),
      toPdf(left, top),
    ];
    const { minX, minY, maxX, maxY } = boundsFromPdfPoints(corners);
    const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
    if (!(rect.x2 > rect.x1) || !(rect.y2 > rect.y1)) return null;

    const color = cssColorToRgbTriplet(annotation.color);
    const subColor: [number, number, number] = [0.22, 0.25, 0.32];
    const frame = textBoxFrame("text", annotation.color, annotation.format);
    const fillColor = frame.fill ? cssColorToRgbTriplet(frame.fill.color) : ([1, 1, 1] as [number, number, number]);
    const borderColor = frame.border ? cssColorToRgbTriplet(frame.border.color) : color;
    const fillOpacity = clampOpacity(frame.fill?.opacity ?? 0.95);
    const opacity = clampOpacity(annotation.opacity);
    const borderWidthPt = 1;

    const local = (pt: { x: number; y: number }) =>
      `${pdfNumberToken(pt.x - rect.x1)} ${pdfNumberToken(pt.y - rect.y1)}`;

    const unicodeImage = browserMeasure
      ? unicodeNodeLabelImage(pdfDoc, {
          lines,
          widthPt: boxW,
          heightPt: boxH,
          titleFontPt,
          subFontPt,
          lineHeightPt: lineHeight,
          padX,
          padY,
          titleColor: annotation.color,
          subColor: "rgb(56, 64, 82)",
        })
      : null;

    const textCommands = unicodeImage
      ? [
          `q ${[
            u.x * boxW,
            u.y * boxW,
            v.x * boxH,
            v.y * boxH,
            corners[0]!.x - rect.x1,
            corners[0]!.y - rect.y1,
          ]
            .map(pdfNumberToken)
            .join(" ")} cm /Glyphs Do Q`,
        ]
      : lines.map((line, index) => {
          const size = index === 0 ? titleFontPt : subFontPt;
          const fontName = index === 0 ? "HelvB" : "Helv";
          const rgb = index === 0 ? color : subColor;
          // Display Y increases downward; place each line baseline cleanly inside the box.
          const baselineDisplayY = top + padY + index * lineHeight + size * 0.88;
          const origin = toPdf(left + padX, baselineDisplayY);
          return [
            "BT",
            `/${fontName} ${pdfNumberToken(size)} Tf`,
            `${rgb.map(pdfNumberToken).join(" ")} rg`,
            `${[u.x, u.y, v.x, v.y].map(pdfNumberToken).join(" ")} ${local(origin)} Tm`,
            `${(index === 0 ? titleFont : subFont).encodeText(nativeText(line))} Tj`,
            "ET",
          ].join("\n");
        });

    const boxPath = [
      `${local(corners[0]!)} m`,
      `${local(corners[1]!)} l`,
      `${local(corners[2]!)} l`,
      `${local(corners[3]!)} l`,
      "h",
    ].join("\n");

    const commands = [
      "/GS0 gs",
      `${pdfNumberToken(borderWidthPt)} w`,
      `${fillColor.map(pdfNumberToken).join(" ")} rg`,
      `${borderColor.map(pdfNumberToken).join(" ")} RG`,
      boxPath,
      "B",
      "/GS1 gs",
      ...textCommands,
    ].join("\n");

    const appearance = pdfDoc.context.register(
      pdfDoc.context.flateStream(`q\n${commands}\nQ\n`, {
        Type: "XObject",
        Subtype: "Form",
        FormType: 1,
        BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
        Matrix: [1, 0, 0, 1, 0, 0],
        Resources: {
          ExtGState: {
            GS0: { Type: "ExtGState", CA: opacity, ca: fillOpacity },
            GS1: { Type: "ExtGState", CA: opacity, ca: opacity },
          },
          ...(unicodeImage
            ? { XObject: { Glyphs: unicodeImage } }
            : {
                Font: { HelvB: titleFont.ref, Helv: subFont.ref },
              }),
        },
      }),
    );

    return registerAnnotationDict(pdfDoc, {
      Type: "Annot",
      Subtype: "FreeText",
      Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
      Contents: pdfTextString(annotation.value),
      DA: pdfString(
        [
          `/HelvB ${pdfNumberToken(titleFontPt)} Tf`,
          `${color.map(pdfNumberToken).join(" ")} rg`,
          `${borderColor.map(pdfNumberToken).join(" ")} RG`,
        ].join(" "),
      ),
      DS: pdfString(freeTextDefaultStyle(annotation.format, titleFontPt, color)),
      C: fillColor,
      Border: borderArray(borderWidthPt),
      CA: opacity,
      Q: 0,
      NM: pdfString(annotationName(annotation.id)),
      P: page.ref,
      F: 4,
      AP: { N: appearance },
    });
  }
  if (annotation.widthPct <= 0 || annotation.heightPct <= 0) {
    return null;
  }
  const color = cssColorToRgbTriplet(annotation.color);
  const fontSize = cssPixelsToPdfPoints(annotation.fontSizePx, ctx.userUnit);
  const textPadPt = cssPixelsToPdfPoints(textBoxPaddingPx(annotation.callout ? "callout" : "text", annotation.format), ctx.userUnit);
  const standardFont = getStandardTextFont(annotation, ctx);
  let fittedAnnotation = annotation;
  if (!annotation.corners) {
    const display = displaySizeForPage(ctx.media, ctx.rotation);
    if (display.widthPt > 0 && display.heightPt > 0) {
      const initialBoxW = annotation.widthPct * display.widthPt;
      const initialBoxH = annotation.heightPct * display.heightPt;
      const requiredBoxH = measureFreeTextRequiredHeightPt(
        annotation,
        standardFont,
        initialBoxW,
        fontSize,
        textPadPt,
      );
      if (requiredBoxH > initialBoxH) {
        const grownHeightPct = Math.min(1, requiredBoxH / display.heightPt);
        const grownTopPct = Math.max(0, Math.min(annotation.topPct, 1 - grownHeightPct));
        fittedAnnotation = {
          ...annotation,
          topPct: grownTopPct,
          heightPct: grownHeightPct,
        };
      }
    }
  }
  const box = pctRectToPdfRect(fittedAnnotation, ctx.media, ctx.rotation);
  const frame = textBoxFrame(annotation.callout ? "callout" : "text", annotation.color, annotation.format);
  const fillColor = frame.fill ? cssColorToRgbTriplet(frame.fill.color) : null;
  const borderColor = frame.border ? cssColorToRgbTriplet(frame.border.color) : null;
  const borderWidthPt = frame.border ? cssPixelsToPdfPoints(frame.border.widthPx, ctx.userUnit) : 0;
  const leaderWidthPt = cssPixelsToPdfPoints(borderWidthPt > 0 ? frame.linePx : 1, ctx.userUnit);
  const { isCloud, dashStyle, cloudIntensity } = parseTextBorderStyle(annotation.format);
  const arrowheadStyle = resolveCalloutArrowhead(annotation.format?.arrowheadStyle);
  // A callout's leader rides as the PDF's own callout line (/CL), so PDF
  // editors show and move it as part of the box. /Rect then covers box and
  // leader (and cloud crowns when clouded), and /RD says where the box sits
  // inside it.
  const leader =
    annotation.callout && annotation.leader?.length === 3
      ? annotation.leader.map((point) => pctPointToPdfPoint(point, ctx.media, ctx.rotation))
      : null;
  const boxCorners = [
    { x: box.x1, y: box.y2 },
    { x: box.x2, y: box.y2 },
    { x: box.x2, y: box.y1 },
    { x: box.x1, y: box.y1 },
  ];
  const boxCloud =
    isCloud && frame.border && !annotation.corners
      ? cloudCommands("rect", boxCorners, cloudIntensity, borderWidthPt, 1)
      : null;
  const boxCloudFill =
    boxCloud && fillColor
      ? cloudFillCommands("rect", boxCorners, cloudIntensity, borderWidthPt, 1)
      : null;

  // The head reaches past the leader's tip, and a line half its width past its
  // knee: room for both, or PDF readers cut them off.
  const headPt = arrowheadStyle === "none" ? 0 : calloutHeadSize(leaderWidthPt);
  const reach = (index: number) => [leaderWidthPt / 2 + headPt, leaderWidthPt / 2, 0][index]!;
  let rect = leader
    ? {
        x1: Math.min(box.x1, ...leader.map((point, index) => point.x - reach(index))),
        y1: Math.min(box.y1, ...leader.map((point, index) => point.y - reach(index))),
        x2: Math.max(box.x2, ...leader.map((point, index) => point.x + reach(index))),
        y2: Math.max(box.y2, ...leader.map((point, index) => point.y + reach(index))),
      }
    : { ...box };
  if (boxCloud) {
    const cloudPts = sampleCloudCommands(boxCloud).flat();
    if (cloudPts.length > 0) {
      const { minX, minY, maxX, maxY } = boundsFromPdfPoints(cloudPts);
      const padded = strokePaddedPdfRect(
        { x1: minX, y1: minY, x2: maxX, y2: maxY },
        borderWidthPt,
        ctx.media,
      );
      rect = {
        x1: Math.min(rect.x1, padded.x1),
        y1: Math.min(rect.y1, padded.y1),
        x2: Math.max(rect.x2, padded.x2),
        y2: Math.max(rect.y2, padded.y2),
      };
    }
  }

  let styledAppearance: { AP: { N: PDFRef } } | null = null;
  const rectW = rect.x2 - rect.x1;
  const rectH = rect.y2 - rect.y1;
  if (!annotation.corners && rectW > 0 && rectH > 0) {
    const at = (x: number, y: number) =>
      `${pdfNumberToken(x - rect.x1)} ${pdfNumberToken(y - rect.y1)}`;
    const commands: string[] = [];

    if (leader) {
      const leaderColor = borderColor ?? color;
      // Cloud only clouds the box border; the callout leader stays solid (Survey textCloudBorder.js).
      const leaderDash = isCloud ? "[] 0 d" : lineDashCommand(dashStyle, leaderWidthPt);
      const heads = calloutHeadParts(arrowheadStyle, flipped(leader[0]!), flipped(leader[1]!), leaderWidthPt)
        .map(flippedHead);
      const headCmds = arrowheadCommands(heads, at);
      const body = calloutLeaderBody([...leader], arrowheadStyle, leaderWidthPt);
      commands.push(
        "/Text gs",
        `${pdfNumberToken(leaderWidthPt)} w`,
        "1 J",
        "1 j",
        leaderDash,
        `${leaderColor.map(pdfNumberToken).join(" ")} RG`,
        `${leaderColor.map(pdfNumberToken).join(" ")} rg`,
        ...body.map((point, index) => `${at(point.x, point.y)} ${index === 0 ? "m" : "l"}`),
        "S",
      );
      if (headCmds) {
        commands.push("[] 0 d", `${pdfNumberToken(calloutHeadStroke(leader, leaderWidthPt))} w`, headCmds);
      }
    }

    if (fillColor) {
      commands.push(
        "/Fill gs",
        `${fillColor.map(pdfNumberToken).join(" ")} rg`,
        boxCloudFill
          ? cloudPathCommands(boxCloudFill, at, "f")
          : `${pdfNumberToken(box.x1 - rect.x1)} ${pdfNumberToken(box.y1 - rect.y1)} ${pdfNumberToken(box.x2 - box.x1)} ${pdfNumberToken(box.y2 - box.y1)} re f`,
      );
    }

    if (frame.border && borderColor) {
      const inset = borderWidthPt / 2;
      const strokeW = Math.max(0, box.x2 - box.x1 - borderWidthPt);
      const strokeH = Math.max(0, box.y2 - box.y1 - borderWidthPt);
      commands.push(
        "/Border gs",
        `${pdfNumberToken(borderWidthPt)} w`,
        lineCapCommand(dashStyle, true),
        "1 j",
        `${borderColor.map(pdfNumberToken).join(" ")} RG`,
        boxCloud
          ? `[] 0 d\n${cloudPathCommands(boxCloud, at, "S")}`
          : `${lineDashCommand(dashStyle, borderWidthPt)}\n${pdfNumberToken(box.x1 - rect.x1 + inset)} ${pdfNumberToken(box.y1 - rect.y1 + inset)} ${pdfNumberToken(strokeW)} ${pdfNumberToken(strokeH)} re S`,
      );
    }

    const tl = pctPointToPdfPoint({ xPct: fittedAnnotation.leftPct, yPct: fittedAnnotation.topPct }, ctx.media, ctx.rotation);
    const tr = pctPointToPdfPoint(
      { xPct: fittedAnnotation.leftPct + fittedAnnotation.widthPct, yPct: fittedAnnotation.topPct },
      ctx.media,
      ctx.rotation,
    );
    const bl = pctPointToPdfPoint(
      { xPct: fittedAnnotation.leftPct, yPct: fittedAnnotation.topPct + fittedAnnotation.heightPct },
      ctx.media,
      ctx.rotation,
    );
    const boxW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const boxH = Math.hypot(tl.x - bl.x, tl.y - bl.y);
    let glyphImage: PDFRef | null = null;
    if (boxW > 0 && boxH > 0) {
      const boxMatrix = [
        (tr.x - tl.x) / boxW,
        (tr.y - tl.y) / boxW,
        (tl.x - bl.x) / boxH,
        (tl.y - bl.y) / boxH,
        bl.x - rect.x1,
        bl.y - rect.y1,
      ];
      const laidOut = layoutFreeTextCommands(fittedAnnotation, ctx, standardFont, boxW, boxH, fontSize, textPadPt);
      glyphImage = laidOut.image;
      commands.push(
        `q ${boxMatrix.map(pdfNumberToken).join(" ")} cm`,
        `0 0 ${pdfNumberToken(boxW)} ${pdfNumberToken(boxH)} re W n`,
        ...laidOut.commands,
        "Q",
      );
    }

    const opacity = clampOpacity(annotation.opacity);
    const gs = (alpha: number) => ({
      Type: "ExtGState",
      ca: alpha,
      CA: alpha,
    });
    const stream = ctx.pdfDoc.context.flateStream(`q\n${commands.join("\n")}\nQ\n`, {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [0, 0, rectW, rectH],
      Matrix: [1, 0, 0, 1, 0, 0],
      Resources: {
        ...(glyphImage ? { XObject: { Glyphs: glyphImage } } : { Font: { F0: standardFont.ref } }),
        ExtGState: {
          Text: gs(opacity),
          Fill: gs(clampOpacity((frame.fill?.opacity ?? 1) * opacity)),
          Border: gs(clampOpacity((frame.border?.opacity ?? 1) * opacity)),
        },
      },
    });
    styledAppearance = { AP: { N: ctx.pdfDoc.context.register(stream) } };
  }

  const rd: [number, number, number, number] = [
    box.x1 - rect.x1,
    rect.y2 - box.y2,
    rect.x2 - box.x2,
    box.y1 - rect.y1,
  ];
  const borderDash = dashStyle && frame.border ? describedDash(dashStyle, borderWidthPt) : [];

  return registerAnnotationDict(ctx.pdfDoc, {
    Type: "Annot",
    Subtype: "FreeText",
    ...(leader
      ? {
          IT: "FreeTextCallout",
          CL: leader.flatMap((point) => [point.x, point.y]),
          LE: PDFName.of(ARROWHEAD_TO_PDF_LINE_ENDING[arrowheadStyle]),
          RD: rd,
        }
      : boxCloud
        ? { RD: rd }
        : {}),
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    ...(annotation.corners ? rotatedTextAppearance(annotation, ctx) : styledAppearance ?? {}),
    Contents: annotation.corners ? PDFHexString.fromText(annotation.value) : pdfTextString(annotation.value),
    // DA names one of the standard fonts and, when the box has a border,
    // its color as the stroke color.
    DA: pdfString(
      [
        `/${textFont(annotation.format).pdf} ${pdfNumberToken(fontSize)} Tf`,
        `${color.map(pdfNumberToken).join(" ")} rg`,
        ...(borderColor ? [`${borderColor.map(pdfNumberToken).join(" ")} RG`] : []),
      ].join(" "),
    ),
    // DS carries what DA cannot (weight, slant, lines); PDF editors that
    // rebuild the box from it show the same formatting as the viewer.
    DS: pdfString(freeTextDefaultStyle(annotation.format, fontSize, color)),
    // On a FreeText, /C is the box's fill (Acrobat and Survey read it so);
    // a box with no fill leaves it out so it stays clear.
    ...(fillColor ? { C: fillColor } : {}),
    Border: borderArray(borderWidthPt),
    ...(borderDash.length > 0
      ? { BS: { Type: "Border", W: borderWidthPt, S: "D", D: borderDash } }
      : {}),
    ...(isCloud && frame.border ? { BE: { S: "C", I: cloudIntensity } } : {}),
    CA: clampOpacity(annotation.opacity),
    Q: freeTextQuadding(annotation.format?.textAlign),
    NM: pdfString(annotationName(annotation.id)),
    P: ctx.page.ref,
    F: 4,
  });
};

// --- Measurement reading -----------------------------------------------------
// Drawn as the viewer draws it. Helvetica is one of the standard 14 fonts, so
// the appearance names it without embedding anything.
const MEASURE_PILL = {
  fill: cssColorToRgbTriplet("#ffffff"),
  edge: cssColorToRgbTriplet("#d1d5db"),
  words: cssColorToRgbTriplet("#1f2937"),
};
// Helvetica advance widths (per 1000 em) for readings and Node labels.
const HELVETICA_WIDTHS: Record<string, number> = {
  " ": 278, "'": 191, '"': 355, ".": 278, ",": 278, ":": 278, "(": 333, ")": 333, "-": 333,
  "/": 278, "\u00b7": 278, "\u00b2": 333,
  f: 278, t: 278, i: 222, j: 222, r: 333, n: 556, m: 833, w: 722, c: 500, q: 556, s: 500,
  y: 500, d: 556, o: 556, a: 556, l: 222, e: 556,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500,
  K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
};

/** Helvetica (WinAnsi) has no prime marks; the plain ' and " read the same. */
function printMarks(text: string) {
  return text.replace(/′/g, "'").replace(/″/g, '"');
}

/** Where Helvetica-Bold is wider than Helvetica, for the letters readings use. */
const BOLD_WIDTHS: Record<string, number> = {
  "'": 238, '"': 474, ":": 333, f: 333, t: 333, i: 278, j: 278, r: 389, n: 611, m: 889, c: 556, q: 611,
  s: 556, y: 556, d: 611, o: 611, l: 278, u: 611, h: 611, p: 611, g: 611,
};

function helveticaWidth(text: string, sizePt: number, bold = false): number {
  let units = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    units += (bold ? BOLD_WIDTHS[char] : undefined) ?? HELVETICA_WIDTHS[char] ?? (code > 0xff ? 1100 : 556);
  }
  return (units * sizePt) / 1000;
}

/** Encodes WinAnsi text as a PDF literal string and Unicode/emoji as UTF-16BE hex. */
function pdfTextString(value: string) {
  return canEncodeWinAnsi(value) ? pdfString(value) : PDFHexString.fromText(value);
}

/** WinAnsi bytes as a PDF hex string; readings only hold ASCII and ². */
function winAnsiHex(text: string): string {
  let hex = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63;
    hex += (code <= 0xff ? code : 63).toString(16).padStart(2, "0");
  }
  return `<${hex}>`;
}

const HELVETICA_RESOURCE = {
  Helv: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica", Encoding: "WinAnsiEncoding" },
  HeBo: { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica-Bold", Encoding: "WinAnsiEncoding" },
};

type MeasureContext = Parameters<Adapter<ExportMeasureLabel>>[1];
type PdfRect = { x1: number; y1: number; x2: number; y2: number };

/** The measured run in points of the shown page, Y down, as the viewer reads it. */
function measuredMark(annotation: ExportMeasureLabel | ExportDimension, ctx: MeasureContext) {
  const display = displaySizeForPage(ctx.media, ctx.rotation);
  if (!(display.widthPt > 0) || !(display.heightPt > 0)) return null;
  const mark = surveyMeasureMark({
    measure: annotation.measure,
    points: annotation.points.map((point) => ({ x: point.xPct * display.widthPt, y: point.yPct * display.heightPt })),
    strokeWidthPt: cssPixelsToPdfPoints(annotation.strokeWidthPx, ctx.userUnit),
    splineStep: annotation.type === "measure-label" ? annotation.splineStep : undefined,
  });
  return mark && { mark, display };
}

/**
 * A spot of the shown page (points, Y down) with its own turned axes: boxes and
 * words are placed from it, and the percent mapping handles the Y-flip and the
 * page's /Rotate.
 */
function turnedSpot(
  ctx: MeasureContext,
  display: { widthPt: number; heightPt: number },
  at: { x: number; y: number; angle: number },
) {
  const toPdf = (x: number, y: number) =>
    pctPointToPdfPoint({ xPct: x / display.widthPt, yPct: y / display.heightPt }, ctx.media, ctx.rotation);
  const radians = (at.angle * Math.PI) / 180;
  const centre = toPdf(at.x, at.y);
  const right = toPdf(at.x + Math.cos(radians), at.y + Math.sin(radians));
  const above = toPdf(at.x + Math.sin(radians), at.y - Math.cos(radians));
  const u = { x: right.x - centre.x, y: right.y - centre.y };
  const v = { x: above.x - centre.x, y: above.y - centre.y };
  const point = (along: number, up: number) => ({
    x: centre.x + u.x * along + v.x * up,
    y: centre.y + u.y * along + v.y * up,
  });
  return {
    corners: (width: number, height: number) => [
      point(-width / 2, -height / 2),
      point(width / 2, -height / 2),
      point(width / 2, height / 2),
      point(-width / 2, height / 2),
    ],
    /** A box with round corners, as path operators. */
    box: (rect: PdfRect, width: number, height: number, radius = 0) => {
      const r = Math.max(0, Math.min(radius, width / 2, height / 2));
      const [w, h] = [width / 2, height / 2];
      const at = (along: number, up: number) => appearancePoint(point(along, up), rect);
      if (r === 0) return [`${at(-w, -h)} m`, `${at(w, -h)} l`, `${at(w, h)} l`, `${at(-w, h)} l`, "h"];
      const c = r * 0.5523;
      return [
        `${at(-w + r, -h)} m`,
        `${at(w - r, -h)} l`,
        `${at(w - r + c, -h)} ${at(w, -h + r - c)} ${at(w, -h + r)} c`,
        `${at(w, h - r)} l`,
        `${at(w, h - r + c)} ${at(w - r + c, h)} ${at(w - r, h)} c`,
        `${at(-w + r, h)} l`,
        `${at(-w + r - c, h)} ${at(-w, h - r + c)} ${at(-w, h - r)} c`,
        `${at(-w, -h + r)} l`,
        `${at(-w, -h + r - c)} ${at(-w + r - c, -h)} ${at(-w + r, -h)} c`,
        "h",
      ];
    },
    /** Lines of words, centred, each a line height under the one before. */
    words: (
      rect: PdfRect,
      lines: readonly string[],
      { size, lineHeight = 0, color, bold = false, halo = 0 }: {
        size: number; lineHeight?: number; color: readonly number[]; bold?: boolean; halo?: number;
      },
    ) =>
      lines.flatMap((line, index) => {
        const text = printMarks(line);
        const down = (index - (lines.length - 1) / 2) * lineHeight + size * 0.35;
        const origin = point(-helveticaWidth(text, size, bold) / 2, -down);
        const matrix = `${[u.x, u.y, v.x, v.y].map(pdfNumberToken).join(" ")} ${appearancePoint(origin, rect)} Tm`;
        const show = `${winAnsiHex(text)} Tj`;
        return [
          "BT",
          `/${bold ? "HeBo" : "Helv"} ${pdfNumberToken(size)} Tf`,
          // White round the letters, so the line under them breaks.
          ...(halo ? ["1 1 1 RG", `${pdfNumberToken(halo)} w`, "1 j", "1 Tr", matrix, show, "0 Tr"] : []),
          `${color.map(pdfNumberToken).join(" ")} rg`,
          matrix,
          show,
          "ET",
        ];
      }),
  };
}

function measureAppearance(pdfDoc: PDFDocument, rect: PdfRect, commands: readonly string[], states: Record<string, number>) {
  return pdfDoc.context.register(
    pdfDoc.context.flateStream(`q\n${commands.join("\n")}\nQ\n`, {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
      Matrix: [1, 0, 0, 1, 0, 0],
      Resources: {
        Font: HELVETICA_RESOURCE,
        ExtGState: Object.fromEntries(
          Object.entries(states).map(([name, alpha]) => [name, { Type: "ExtGState", CA: alpha, ca: alpha }]),
        ),
      },
    }),
  );
}

// The viewer's white pill at 100% zoom, and each side's own words in the
// mark's colour (measure-marks.tsx).
export const adaptMeasureLabel: Adapter<ExportMeasureLabel> = (annotation, ctx) => {
  const { pdfDoc, page } = ctx;
  const measured = measuredMark(annotation, ctx);
  if (!measured) return null;
  const { mark, display } = measured;
  const label = measureReading(mark);
  const pill = label ? layoutMeasureLabel(label, 1, { width: display.widthPt, height: display.heightPt }) : null;
  const sides = measureSides(mark).map((side) => ({ ...side, spot: turnedSpot(ctx, display, side) }));
  if (!pill && sides.length === 0) return null;
  const pillSpot = pill && turnedSpot(ctx, display, { x: pill.cx, y: pill.cy, angle: pill.angle });
  const edge = pill ? pill.fontSize / 12 : 0;
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([
    ...(pill && pillSpot ? pillSpot.corners(pill.width + edge, pill.height + edge) : []),
    ...sides.flatMap(({ spot, text, fontPt }) =>
      spot.corners(helveticaWidth(printMarks(text), fontPt) + fontPt * 0.4, fontPt * 1.6),
    ),
  ]);
  const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
  if (!(rect.x2 > rect.x1) || !(rect.y2 > rect.y1)) return null;

  const color = cssColorToRgbTriplet(annotation.color);
  const commands = [
    ...sides.flatMap(({ spot, text, fontPt }) => spot.words(rect, [text], { size: fontPt, color, halo: fontPt * 0.4 })),
    ...(pill && pillSpot
      ? [
          "/Pill gs",
          `${MEASURE_PILL.fill.map(pdfNumberToken).join(" ")} rg`,
          `${MEASURE_PILL.edge.map(pdfNumberToken).join(" ")} RG`,
          `${pdfNumberToken(edge)} w`,
          ...pillSpot.box(rect, pill.width, pill.height, pill.radius),
          "B",
          "/Full gs",
          ...pillSpot.words(rect, pill.lines, {
            size: pill.fontSize,
            lineHeight: pill.lineHeight,
            color: MEASURE_PILL.words,
            bold: true,
          }),
        ]
      : []),
  ];
  const words = pill?.lines.join(" ") ?? sides.map((side) => side.text).join(", ");
  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "FreeText",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    Contents: pdfTextString(printMarks(words)),
    DA: pdfString(`/Helv ${pdfNumberToken(pill?.fontSize ?? sides[0]!.fontPt)} Tf ${color.map(pdfNumberToken).join(" ")} rg`),
    Border: borderArray(0),
    Q: 1,
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: measureAppearance(pdfDoc, rect, commands, { Pill: 0.95, Full: 1 }) },
  });
};

// --- Counter -----------------------------------------------------------------
export const adaptCounter: Adapter<ExportCounter> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const display = displaySizeForPage(media, rotation);
  const pin = counterDrawing(
    {
      points: annotation.points,
      color: annotation.numberColor,
      shape: { fillColor: annotation.pinColor, fillOpacity: annotation.pinOpacity },
      counter: annotation.counter,
    },
    { width: display.widthPt, height: display.heightPt },
  );
  if (!pin) return null;
  const drop = counterOutline(pin).map((point) =>
    pctPointToPdfPoint({ xPct: point.x / display.widthPt, yPct: point.y / display.heightPt }, media, rotation),
  );
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(drop);
  const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
  const fill = cssColorToRgbTriplet(annotation.pinColor);
  const commands = [
    "/Pin gs",
    `${fill.map(pdfNumberToken).join(" ")} rg`,
    ...drop.map((point, index) => `${appearancePoint(point, rect)} ${index === 0 ? "m" : "l"}`),
    "h",
    "f",
    "/Full gs",
    ...turnedSpot(ctx, display, { ...pin.center, angle: 0 }).words(rect, [pin.label], {
      size: pin.fontSize,
      color: cssColorToRgbTriplet(annotation.numberColor),
      bold: true,
    }),
  ];
  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "Circle",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    C: fill,
    IC: fill,
    Border: borderArray(0),
    Contents: pdfTextString(pin.label),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: measureAppearance(pdfDoc, rect, commands, { Pin: clampOpacity(annotation.pinOpacity), Full: 1 }) },
  });
};

// --- Hyperlink ---------------------------------------------------------------
// A real /Link, as Survey writes it: its border and where it goes, never the
// fill the screen shows.
/** Marks a link in one plan's part of a walk's file that opens a page of another part. */
export const WALK_PAGE_LINK = "WalkthruPage";
const LINK_BORDER_STYLE = { box: "S", none: "S", dashed: "D", underline: "U" } as const;

/** A web address as a PDF string: plain ASCII, with its brackets escaped. */
const linkAddress = (href: string) =>
  pdfString(href.replace(/[^\x21-\x7e]+/g, encodeURIComponent).replace(/[\\()]/g, "\\$&"));

function linkDestination(target: { floorId?: string; pageIndex: number; rect?: LinkRect }, ctx: AdapterContext) {
  if (target.floorId) {
    // Another plan's page. This part doesn't hold it, so the number waits for
    // joinPlanPdfs to turn it into the page itself.
    const number = ctx.walkPageNumber?.(target.floorId, target.pageIndex);
    const { x, y, width, height } = target.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    return number ? [number, WALK_PAGE_LINK, x, y, width, height] : null;
  }
  const opened = ctx.linkPage?.(target.pageIndex);
  if (!opened) return null;
  const { page, media, rotation } = opened;
  if (!target.rect) return [page.ref, "Fit"];
  const { x, y, width, height } = target.rect;
  const [a, b] = [{ xPct: x, yPct: y }, { xPct: x + width, yPct: y + height }].map((point) =>
    pctPointToPdfPoint(point, media, rotation),
  );
  return [page.ref, "FitR", Math.min(a!.x, b!.x), Math.min(a!.y, b!.y), Math.max(a!.x, b!.x), Math.max(a!.y, b!.y)];
}

export const adaptLink: Adapter<ExportLink> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  const corners = annotation.corners.map((corner) => pctPointToPdfPoint(corner, media, rotation));
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(corners);
  const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
  const width = annotation.style === "none" ? 0 : cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const color = cssColorToRgbTriplet(annotation.color);
  const dash = annotation.style === "dashed" ? [width * 4, width * 2] : null;
  // The line runs inside the box, half its width in from the edge.
  const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const along = Math.hypot(topRight!.x - topLeft!.x, topRight!.y - topLeft!.y);
  const down = Math.hypot(bottomLeft!.x - topLeft!.x, bottomLeft!.y - topLeft!.y);
  const inward = (corner: { x: number; y: number }, sideways: boolean) => {
    const across = sideways ? 1 - width / Math.max(along, width) : 1;
    const upright = 1 - width / Math.max(down, width);
    const u = { x: (topRight!.x - topLeft!.x) / 2, y: (topRight!.y - topLeft!.y) / 2 };
    const v = { x: (bottomLeft!.x - topLeft!.x) / 2, y: (bottomLeft!.y - topLeft!.y) / 2 };
    const right = corner === topRight || corner === bottomRight ? across : -across;
    const low = corner === bottomLeft || corner === bottomRight ? upright : -upright;
    return { x: middle.x + u.x * right + v.x * low, y: middle.y + u.y * right + v.y * low };
  };
  const underline = annotation.style === "underline";
  const line = (underline ? [bottomLeft!, bottomRight!] : corners).map((corner) => inward(corner, !underline));
  const { target } = annotation;
  const destination = "pageIndex" in target ? linkDestination(target, ctx) : null;
  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "Link",
    Rect: [minX, minY, maxX, maxY],
    QuadPoints: [topLeft!, topRight!, bottomLeft!, bottomRight!].flatMap(({ x, y }) => [x, y]),
    C: color,
    Border: borderArray(width),
    BS: { Type: "Border", S: LINK_BORDER_STYLE[annotation.style], W: width, ...(dash ? { D: dash } : {}) },
    H: "N",
    Subj: pdfTextString("Hyperlink"),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    ...("href" in target
      ? { A: { S: "URI", URI: linkAddress(target.href) } }
      : destination
        ? { A: { S: "GoTo", D: destination } }
        : {}),
    ...(width > 0
      ? {
          AP: {
            N: measureAppearance(
              pdfDoc,
              rect,
              [
                `${color.map(pdfNumberToken).join(" ")} RG`,
                `${pdfNumberToken(width)} w`,
                dash ? `[${dash.map(pdfNumberToken).join(" ")}] 0 d` : "[] 0 d",
                ...line.map((point, index) => `${appearancePoint(point, rect)} ${index === 0 ? "m" : "l"}`),
                underline ? "S" : "s",
              ],
              {},
            ),
          },
        }
      : {}),
  });
};

// --- Dimension line ----------------------------------------------------------
// A straight Length as the viewer draws it: the line broken round its words,
// an arrow at each end, and a thin line from each measured point.
export const adaptDimension: Adapter<ExportDimension> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page, userUnit } = ctx;
  const measured = measuredMark(annotation, ctx);
  const layout = measured && measureDimension(measured.mark, (text, size) => helveticaWidth(printMarks(text), size));
  if (!measured || !layout) return null;
  const { display } = measured;
  const { geo, lines, style, fontPt, lineHeight } = layout;
  const strokeWidth = cssPixelsToPdfPoints(annotation.strokeWidthPx, userUnit);
  const toPdf = (point: { x: number; y: number }) =>
    pctPointToPdfPoint({ xPct: point.x / display.widthPt, yPct: point.y / display.heightPt }, media, rotation);
  const runs = (parts: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>) => parts.map((part) => part.map(toPdf));
  const segments = runs(geo.segments);
  const thin = runs(geo.elbow ? [...geo.extensions, geo.elbow] : geo.extensions);
  const arrows = runs(geo.chevrons);
  const caption = lines.length > 0 ? turnedSpot(ctx, display, geo.caption) : null;
  const box = {
    width: layout.captionWidth + DIMENSION_CAPTION_BG_PAD_PT * 2,
    height: layout.captionHeight + DIMENSION_CAPTION_BG_PAD_PT,
  };
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([
    ...segments.flat(), ...thin.flat(), ...arrows.flat(), ...(caption ? caption.corners(box.width, box.height) : []),
  ]);
  const rect = strokePaddedPdfRect({ x1: minX, y1: minY, x2: maxX, y2: maxY }, strokeWidth, media);
  const color = cssColorToRgbTriplet(annotation.color);
  const opacity = clampOpacity(annotation.opacity);
  const draw = (parts: Array<Array<{ x: number; y: number }>>) =>
    parts.flatMap((part) => [
      ...part.map((point, index) => `${appearancePoint(point, rect)} ${index === 0 ? "m" : "l"}`),
      "S",
    ]);
  const commands = [
    "/GS gs",
    `${color.map(pdfNumberToken).join(" ")} RG`,
    `${pdfNumberToken(DIMENSION_EXTENSION_PT)} w`,
    ...draw(thin),
    `${pdfNumberToken(strokeWidth)} w`,
    ...(annotation.lineStyle === "dotted" ? ["1 J"] : []),
    lineDashCommand(annotation.lineStyle, strokeWidth),
    ...draw(segments),
    "[] 0 d",
    "1 J",
    "1 j",
    ...draw(arrows),
    ...(caption && style.bg
      ? [
          "/Bg gs",
          `${cssColorToRgbTriplet(style.bg).map(pdfNumberToken).join(" ")} rg`,
          ...caption.box(rect, box.width, box.height),
          "f",
          "/GS gs",
        ]
      : []),
    ...(caption
      ? caption.words(rect, lines, {
          size: fontPt,
          lineHeight,
          color: style.color ? cssColorToRgbTriplet(style.color) : color,
        })
      : []),
  ];
  const [start, end] = [geo.a, geo.b].map(toPdf);
  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "Line",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    L: [start!.x, start!.y, end!.x, end!.y],
    LE: [PDFName.of("OpenArrow"), PDFName.of("OpenArrow")],
    IT: "LineDimension",
    C: color,
    Border: borderArray(strokeWidth),
    CA: opacity,
    Contents: pdfTextString(printMarks(layout.label?.reading ?? lines.join(" "))),
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: measureAppearance(pdfDoc, rect, commands, { GS: opacity, Bg: opacity * style.bgOpacity }) },
  });
};

// --- Stamp -------------------------------------------------------------------
// Square border and centred bold capitals, sized to the box by the same rule
// the viewer uses (stamp-layout.ts). Helvetica-Bold is a standard font, so
// nothing is embedded. The box stands on the shown page as on screen: upright,
// or turned about its top-left corner.
export const adaptStamp: Adapter<ExportStamp> = (annotation, ctx) => {
  const value = annotation.value.trim();
  if (!value || !(annotation.widthPct > 0) || !(annotation.heightPct > 0)) return null;
  const { media, rotation, pdfDoc, page } = ctx;
  const display = displaySizeForPage(media, rotation);
  if (!(display.widthPt > 0) || !(display.heightPt > 0)) return null;
  const [tl, tr, , bl] = annotation.corners ?? [];
  const across = tl && tr ? { x: (tr.xPct - tl.xPct) * display.widthPt, y: (tr.yPct - tl.yPct) * display.heightPt } : null;
  const down = tl && bl ? { x: (bl.xPct - tl.xPct) * display.widthPt, y: (bl.yPct - tl.yPct) * display.heightPt } : null;
  const widthPt = across ? Math.hypot(across.x, across.y) : annotation.widthPct * display.widthPt;
  const heightPt = down ? Math.hypot(down.x, down.y) : annotation.heightPct * display.heightPt;
  if (!(widthPt > 0) || !(heightPt > 0)) return null;
  const turn = across ? { cos: across.x / widthPt, sin: across.y / widthPt } : { cos: 1, sin: 0 };
  const layout = stampLayout(value, widthPt, heightPt, annotation.fontSizePx, annotation.borderPx);

  // Shown-page points → PDF user space, through the percent mapping so the
  // Y-flip and /Rotate are handled once.
  const toPdf = (x: number, y: number) =>
    pctPointToPdfPoint({ xPct: x / display.widthPt, yPct: y / display.heightPt }, media, rotation);
  const left = (tl?.xPct ?? annotation.leftPct) * display.widthPt;
  const top = (tl?.yPct ?? annotation.topPct) * display.heightPt;
  const at = (x: number, y: number) => toPdf(left + x * turn.cos - y * turn.sin, top + x * turn.sin + y * turn.cos);
  const origin = at(0, 0);
  const alongEnd = at(1, 0);
  const upEnd = at(0, -1);
  const u = { x: alongEnd.x - origin.x, y: alongEnd.y - origin.y };
  const v = { x: upEnd.x - origin.x, y: upEnd.y - origin.y };
  const boxInset = (by: number) => [
    at(by, by),
    at(widthPt - by, by),
    at(widthPt - by, heightPt - by),
    at(by, heightPt - by),
  ];
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints(boxInset(layout.inset - layout.border / 2));
  const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
  if (!(rect.x2 > rect.x1) || !(rect.y2 > rect.y1)) return null;

  const local = (point: { x: number; y: number }) =>
    `${pdfNumberToken(point.x - rect.x1)} ${pdfNumberToken(point.y - rect.y1)}`;
  const frame = boxInset(layout.inset);
  // Helvetica's capitals are about 0.72 em tall; centre them on each line.
  const firstBaseline = heightPt / 2 - ((layout.lines.length - 1) * layout.lineStep) / 2 + layout.fontSize * 0.36;
  const font = layout.bold ? "HeBo" : "Helv";
  const color = cssColorToRgbTriplet(annotation.color).map(pdfNumberToken).join(" ");
  const commands = [
    `${color} RG`,
    `${pdfNumberToken(layout.border)} w`,
    "0 j",
    `${local(frame[0]!)} m`,
    `${local(frame[1]!)} l`,
    `${local(frame[2]!)} l`,
    `${local(frame[3]!)} l`,
    "h",
    "S",
    "BT",
    `/${font} ${pdfNumberToken(layout.fontSize)} Tf`,
    `${pdfNumberToken(layout.letterSpacing)} Tc`,
    `${color} rg`,
    ...layout.lines.flatMap((line, index) => {
      const left = (widthPt - stampTextWidth(line, layout.fontSize, layout.bold)) / 2;
      return [
        `${[u.x, u.y, v.x, v.y].map(pdfNumberToken).join(" ")} ${local(at(left, firstBaseline + index * layout.lineStep))} Tm`,
        `${winAnsiHex(line)} Tj`,
      ];
    }),
    "ET",
  ].join("\n");
  const appearance = pdfDoc.context.register(
    pdfDoc.context.flateStream(`q\n${commands}\nQ\n`, {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
      Matrix: [1, 0, 0, 1, 0, 0],
      Resources: {
        Font: {
          [font]: {
            Type: "Font",
            Subtype: "Type1",
            BaseFont: layout.bold ? "Helvetica-Bold" : "Helvetica",
            Encoding: "WinAnsiEncoding",
          },
        },
      },
    }),
  );

  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "FreeText",
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    Contents: pdfString(value),
    DA: pdfString(`/Helv ${pdfNumberToken(layout.fontSize)} Tf ${color} rg`),
    C: cssColorToRgbTriplet(annotation.color),
    Border: borderArray(layout.border),
    CA: clampOpacity(annotation.opacity),
    Q: 1,
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  });
};

// --- Image -------------------------------------------------------------------
// A /Stamp whose appearance draws the embedded picture across the mark's four
// corners, so a moved, stretched or turned image prints as it shows.
export const adaptImage: Adapter<ExportImage> = (annotation, ctx) => {
  const { media, rotation, pdfDoc, page } = ctx;
  const picture = ctx.images?.get(annotation.id);
  if (!picture) return null;
  const [tl, tr, br, bl] = annotation.corners.map((point) => pctPointToPdfPoint(point, media, rotation));
  if (!tl || !tr || !br || !bl) return null;
  const { minX, minY, maxX, maxY } = boundsFromPdfPoints([tl, tr, br, bl]);
  const rect = { x1: minX, y1: minY, x2: maxX, y2: maxY };
  if (!(rect.x2 > rect.x1) || !(rect.y2 > rect.y1)) return null;
  // Image space is a unit square with (0,0) at its bottom-left: map it so
  // (1,0) lands on the bottom-right corner and (0,1) on the top-left.
  const matrix = [
    br.x - bl.x,
    br.y - bl.y,
    tl.x - bl.x,
    tl.y - bl.y,
    bl.x - rect.x1,
    bl.y - rect.y1,
  ];
  if (Math.abs(matrix[0]! * matrix[3]! - matrix[1]! * matrix[2]!) < 1e-9) return null;
  const opacity = clampOpacity(annotation.opacity);
  const appearance = pdfDoc.context.register(
    pdfDoc.context.flateStream(`q\n/GS0 gs\n${matrix.map(pdfNumberToken).join(" ")} cm\n/Im0 Do\nQ\n`, {
      Type: "XObject",
      Subtype: "Form",
      FormType: 1,
      BBox: [0, 0, rect.x2 - rect.x1, rect.y2 - rect.y1],
      Matrix: [1, 0, 0, 1, 0, 0],
      Resources: {
        XObject: { Im0: picture },
        ExtGState: { GS0: { Type: "ExtGState", CA: opacity, ca: opacity } },
      },
    }),
  );
  return registerAnnotationDict(pdfDoc, {
    Type: "Annot",
    Subtype: "Stamp",
    Name: PDFName.of("Image"),
    Rect: [rect.x1, rect.y1, rect.x2, rect.y2],
    CA: opacity,
    NM: pdfString(annotationName(annotation.id)),
    P: page.ref,
    F: 4,
    AP: { N: appearance },
  });
};

function clampOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 1;
  return Math.max(0, Math.min(1, opacity));
}

/** Resolve the adapter for a normalized annotation, or null if unsupported. */
export function writeAnnotation(
  annotation: ExportAnnotation,
  context: AdapterContext,
): PDFRef | null {
  switch (annotation.type) {
    case "ink":
      return adaptInk(annotation, context);
    case "polygon":
      return adaptPolygon(annotation, context);
    case "square":
      return adaptSquare(annotation, context);
    case "circle":
      return adaptCircle(annotation, context);
    case "line":
      return adaptLine(annotation, context);
    case "text":
      return adaptText(annotation, context);
    case "highlight":
      return adaptHighlight(annotation, context);
    case "measure-label":
      return adaptMeasureLabel(annotation, context);
    case "dimension":
      return adaptDimension(annotation, context);
    case "stamp":
      return adaptStamp(annotation, context);
    case "counter":
      return adaptCounter(annotation, context);
    case "link":
      return adaptLink(annotation, context);
    case "image":
      return adaptImage(annotation, context);
    default: {
      const _exhaustive: never = annotation;
      return _exhaustive;
    }
  }
}

/** Convenience used by the bake pipeline: write + attach to the page. */
export function writeAndAttach(
  annotation: ExportAnnotation,
  context: AdapterContext,
): boolean {
  const ref = writeAnnotation(annotation, context);
  if (!ref) return false;
  if (annotation.words) writeMarkWords(context.pdfDoc.context.lookup(ref, PDFDict), annotation.words);
  if (annotation.made) writeMarkMade(context.pdfDoc.context.lookup(ref, PDFDict), annotation.made, context.writtenAt ?? null);
  attachAnnotationToPage(context.pdfDoc, context.page, ref);
  return true;
}

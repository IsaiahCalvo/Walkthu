/**
 * A PDF's own pen mark, line or mark on words, written back with an edit made
 * in the app: moved, stretched, turned, given a new colour, line or ends. The
 * screen draws the same edit from the same code (imported-mark-shape.ts).
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, type PDFDocument, type PDFPage, type PDFRef } from "pdf-lib";
import type { CloudCommand } from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";
import type { PaintedPath, XY } from "../appearance-paths";
import {
  endForPdfName, importedMarkShape, importedPathKind, keepsDrawing, NO_ENDS, readImportedMark, stretchedMark,
  type ImportedPathKind, type LineEnds, type MarkReading,
} from "../imported-mark-shape";
import type { ImportedPdfAnnotationEditBox, ImportedPdfAnnotationStyle } from "../imported-pdf-annotation-edit-contract";
import { importedDashArray, importedStyleForDash } from "../imported-shape-line-style";
import { dashCap, describedDash } from "../line-dash";
import { HATCH_LINE_WIDTH_PT } from "../markup-geometry/hatch";
import { cloudOutlineRing, hatchLinesInside } from "../markup-geometry/hatch-lines";
import { DEFAULT_CLOUD_INTENSITY } from "../markup-geometry/cloud";
import { ARROWHEAD_TO_PDF_LINE_ENDING } from "./adapters";
import { hexOf, pdfNumbers, traceAppearance } from "./appearance-content";
import { pdfNumberToken as n, registerNormalAppearance, type PdfAnnotationRect } from "./appearance-stream";
import {
  displayedPageBox, displaySizeForPage, normalizePageRotation, pctPointToPdfPoint,
} from "./coordinate-space";
import { cssColorToRgbTriplet, cssPixelsToPdfPoints } from "./pdf-export-shared";

const key = PDFName.of;
type Move = (point: XY) => XY;

/** A page as it shows: how a point on it, from its top left in points, maps to the file and back. */
function displayOf(page: PDFPage) {
  const media = displayedPageBox(page.getMediaBox(), page.getCropBox());
  const rotation = normalizePageRotation(page.getRotation()?.angle ?? 0);
  const { widthPt, heightPt } = displaySizeForPage(media, rotation);
  const toFile: Move = ({ x, y }) => pctPointToPdfPoint({ xPct: x / widthPt, yPct: y / heightPt }, media, rotation);
  const origin = toFile({ x: 0, y: 0 });
  const right = toFile({ x: 1, y: 0 });
  const down = toFile({ x: 0, y: 1 });
  // One step on the page is one step in the file, so the turn undoes itself.
  const fromFile: Move = ({ x, y }) => ({
    x: (x - origin.x) * (right.x - origin.x) + (y - origin.y) * (right.y - origin.y),
    y: (x - origin.x) * (down.x - origin.x) + (y - origin.y) * (down.y - origin.y),
  });
  return { widthPt, heightPt, toFile, fromFile };
}

const boundsOf = (points: readonly XY[]): PdfAnnotationRect => points.reduce(
  (box, { x, y }) => ({ x1: Math.min(box.x1, x), y1: Math.min(box.y1, y), x2: Math.max(box.x2, x), y2: Math.max(box.y2, y) }),
  { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity },
);

/** Where an edit puts a mark: from the box it had, as shown, to the box it has now. */
export type MarkPlacement = {
  /** The mark's box in the source file, as shown on its page. */
  from: { width: number; height: number };
  to: { width: number; height: number };
  /** A point of the source file, from the corner of that box as shown. */
  read: Move;
  /** A point from the corner of the new box to the file, turned with the mark. */
  write: Move;
};

export function placeImportedMark(
  sourcePage: PDFPage,
  sourceRect: PdfAnnotationRect,
  page: PDFPage,
  box: ImportedPdfAnnotationEditBox,
  clockwiseDegrees: number,
): MarkPlacement {
  const source = displayOf(sourcePage);
  const target = displayOf(page);
  const shown = boundsOf([
    source.fromFile({ x: sourceRect.x1, y: sourceRect.y1 }), source.fromFile({ x: sourceRect.x2, y: sourceRect.y2 }),
  ]);
  const to = { width: box.widthPct * target.widthPt, height: box.heightPct * target.heightPt };
  const angle = clockwiseDegrees * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = box.leftPct * target.widthPt + to.width / 2;
  const cy = box.topPct * target.heightPt + to.height / 2;
  return {
    from: { width: shown.x2 - shown.x1, height: shown.y2 - shown.y1 },
    to,
    read(point) {
      const at = source.fromFile(point);
      return { x: at.x - shown.x1, y: at.y - shown.y1 };
    },
    write({ x, y }) {
      const dx = x - to.width / 2, dy = y - to.height / 2;
      return target.toFile({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
    },
  };
}

function pairs(values: readonly number[]): XY[] {
  const points: XY[] = [];
  for (let i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i]!, y: values[i + 1]! });
  return points;
}
const flat = (points: readonly XY[]) => points.flatMap(({ x, y }) => [x, y]);

/** Moves the points the mark lists for readers that draw it themselves. */
export function moveImportedPoints(doc: PDFDocument, annotation: PDFDict, place: MarkPlacement) {
  const sx = place.to.width / place.from.width, sy = place.to.height / place.from.height;
  const move = (values: readonly number[]) => flat(pairs(values).map((point) => {
    const at = place.read(point);
    return place.write({ x: at.x * sx, y: at.y * sy });
  }));
  for (const name of ["L", "Vertices", "QuadPoints", "CL"]) {
    const values = pdfNumbers(annotation.lookup(key(name)));
    if (values.length > 0) annotation.set(key(name), doc.context.obj(move(values)));
  }
  const ink = annotation.lookup(key("InkList"));
  if (ink instanceof PDFArray) {
    annotation.set(key("InkList"), doc.context.obj(ink.asArray().map((_, i) => move(pdfNumbers(ink.lookup(i))))));
  }
}

function listedPaths(kind: ImportedPathKind, annotation: PDFDict, place: MarkPlacement): XY[][] {
  const read = (values: readonly number[]) => pairs(values).map(place.read);
  if (kind === "ink") {
    const ink = annotation.lookup(key("InkList"));
    return ink instanceof PDFArray
      ? ink.asArray().map((_, i) => read(pdfNumbers(ink.lookup(i)))).filter((path) => path.length > 1)
      : [];
  }
  const path = read(pdfNumbers(annotation.lookup(key(kind === "line" ? "L" : "Vertices"))));
  return path.length > 1 ? [path] : [];
}

/** What PDF.js tells the screen of a line: the two corners of the box round it, in its fixed order. */
function lineCorners(annotation: PDFDict, place: MarkPlacement): [XY, XY] | undefined {
  const values = pdfNumbers(annotation.lookup(key("L")));
  if (values.length !== 4) return undefined;
  const { x1, y1, x2, y2 } = boundsOf(pairs(values));
  return [place.read({ x: x1, y: y1 }), place.read({ x: x2, y: y2 })];
}

const names = (value: unknown) => value instanceof PDFArray
  ? value.asArray().map((_, i) => { const entry = value.lookup(i); return entry instanceof PDFName ? entry.decodeText() : ""; })
  : [];

/** A highlight lets the words under it show through; its new picture must too. */
function multiplies(form: PDFRawStream | undefined, subtype: string): boolean {
  if (!form) return subtype === "Highlight";
  const seen = new Set<PDFRawStream>();
  const look = (stream: PDFRawStream): boolean => {
    if (seen.has(stream)) return false;
    seen.add(stream);
    const resources = stream.dict.lookup(key("Resources"));
    if (!(resources instanceof PDFDict)) return false;
    const entries = (group: string) => {
      const dict = resources.lookup(key(group));
      return dict instanceof PDFDict ? dict.keys().map((name) => dict.lookup(name)) : [];
    };
    return entries("ExtGState").some((state) => {
      const mode = state instanceof PDFDict ? state.lookup(key("BM")) : undefined;
      return mode === key("Multiply") || (mode instanceof PDFArray && mode.size() > 0 && mode.lookup(0) === key("Multiply"));
    }) || entries("XObject").some((child) => child instanceof PDFRawStream && look(child));
  };
  return look(form);
}

function pathCommands(commands: readonly CloudCommand[], put: Move): string {
  const at = (x: number, y: number) => {
    const point = put({ x, y });
    return `${n(point.x)} ${n(point.y)}`;
  };
  return commands.map((c) => {
    if (c[0] === "Z") return "h";
    if (c[0] === "C") return `${at(c[1], c[2])} ${at(c[3], c[4])} ${at(c[5], c[6])} c`;
    return `${at(c[1], c[2])} ${c[0] === "M" ? "m" : "l"}`;
  }).join("\n");
}

const commandPoints = (commands: readonly CloudCommand[]): XY[] =>
  commands.flatMap((c) => (c[0] === "Z" ? [] : pairs(c.slice(1) as number[])));

/**
 * Writes the mark's new picture and its own values. False when nothing in the
 * file says what its path is, so there is nothing to draw it from.
 */
export function repaintImportedMark({ doc, page, annotation, form, sourceRect, place, style }: {
  doc: PDFDocument;
  page: PDFPage;
  annotation: PDFDict;
  form: PDFRawStream | undefined;
  sourceRect: PdfAnnotationRect;
  place: MarkPlacement;
  style: ImportedPdfAnnotationStyle;
}): { normal: PDFRef; rect: PdfAnnotationRect } | null {
  const subtype = annotation.lookup(key("Subtype"), PDFName).decodeText();
  const kind = importedPathKind(subtype);
  if (!kind) return null;
  const number = (value: unknown) => (value instanceof PDFNumber ? value.asNumber() : undefined);
  const unit = number(doc.context.lookup(page.node.getInheritableAttribute(key("UserUnit"))));
  const userUnit = unit !== undefined && unit > 0 ? unit : 1;

  const listed = listedPaths(kind, annotation, place);
  const endings = names(annotation.lookup(key("LE")));
  const painted = form && traceAppearance(form, sourceRect)?.map((path): PaintedPath => ({
    ...path, runs: path.runs.map((run) => ({ ...run, points: run.points.map(place.read) })),
  }));
  const reading: MarkReading | null = painted
    ? readImportedMark(kind, painted, { corners: lineCorners(annotation, place), endings, inkCount: listed.length })
    : null;

  const bs = annotation.lookupMaybe(key("BS"), PDFDict);
  const border = annotation.lookupMaybe(key("Border"), PDFArray);
  const interior = hexOf(pdfNumbers(annotation.lookup(key("IC"))));
  const sourceOpacity = number(annotation.lookup(key("CA"))) ?? 1;
  const borderWidth = number(bs?.lookup(key("W"))) ?? number(border?.lookup(2)) ?? 1;
  const borderDash = bs?.lookup(key("S")) === key("D") ? pdfNumbers(bs.lookup(key("D"))) : pdfNumbers(border?.lookup(3));
  const dashed = bs ? bs.lookup(key("S")) === key("D") : borderDash.length > 0;
  const sourceWidth = reading?.widthPt ?? (borderWidth || 1);

  const width = style.widthPx === undefined ? sourceWidth : cssPixelsToPdfPoints(style.widthPx, userUnit);
  const color = style.color ?? reading?.color ?? hexOf(pdfNumbers(annotation.lookup(key("C")))) ?? "#000000";
  const opacity = style.opacity ?? reading?.opacity ?? sourceOpacity;
  const fillColor = kind !== "polygon" ? "none" : style.fillColor ?? reading?.fillColor ?? interior ?? "none";
  const fillOpacity = style.fillOpacity ?? reading?.fillOpacity ?? sourceOpacity;
  const lineStyle = style.lineStyle ?? reading?.lineStyle ??
    (dashed ? importedStyleForDash(borderDash.length ? borderDash : [3]) : "solid");
  const sourceEnds: LineEnds = kind === "line" || kind === "polyline"
    ? reading?.ends ?? { start: endForPdfName(endings[0], Boolean(interior)), end: endForPdfName(endings[1], Boolean(interior)) }
    : NO_ENDS;
  const ends: LineEnds = {
    start: style.startArrowheadStyle ?? sourceEnds.start, end: style.arrowheadStyle ?? sourceEnds.end,
  };

  const geometry = stretchedMark({
    subtype, ...place.to, sourceBox: place.from, style,
    geometryPaths: reading?.paths ?? listed,
    drawn: reading?.drawn && { ...reading.drawn, widthPt: reading.drawn.widthPt || sourceWidth },
  });
  const look = { widthPt: width, lineStyle, ends, cloudIntensity: style.cloudIntensity };
  const drawn = kind === "markup" || keepsDrawing(geometry.drawn, look) ? geometry.drawn : undefined;
  if (!drawn && geometry.paths.length === 0) return null;
  const shape = importedMarkShape({
    kind, paths: geometry.paths, drawn, width, lineStyle, ends, cloudIntensity: style.cloudIntensity, unitScale: 1 / userUnit,
  });

  const inside = fillColor !== "none";
  const all = [shape.line, shape.heads, shape.solid, ...(inside ? [shape.region] : [])];
  const points = all.flatMap(commandPoints).map(place.write);
  if (points.length === 0) return null;
  // An open head's tip reaches past its corner by more than half the line.
  const pad = Math.max(width * (shape.heads.length > 0 ? 1.5 : 0.5), 0.5);
  const bounds = boundsOf(points);
  const rect = { x1: bounds.x1 - pad, y1: bounds.y1 - pad, x2: bounds.x2 + pad, y2: bounds.y2 + pad };
  const put: Move = (point) => {
    const { x, y } = place.write(point);
    return { x: x - rect.x1, y: y - rect.y1 };
  };
  const dash = importedDashArray(lineStyle, width, 1 / userUnit);
  const cap = dashCap(lineStyle, kind === "polygon") === "butt" ? 0 : 1;
  const isCloud = lineStyle === "cloud";
  const hatch = kind !== "polygon" ? "" : hatchLinesInside(
    isCloud ? cloudOutlineRing(shape.line) : geometry.paths[0] ?? [], style.hatch, { border: width, cloud: isCloud },
  )
    .map(([a, b]) => pathCommands([["M", a.x, a.y], ["L", b.x, b.y]], put)).join("\n");
  const paint = cssColorToRgbTriplet(color.length === 5 ? color.slice(0, 4) : color.slice(0, 7));
  const fill = inside ? cssColorToRgbTriplet(fillColor.length === 5 ? fillColor.slice(0, 4) : fillColor.slice(0, 7)) : [];
  const rgb = (channels: readonly number[], operator: string) => `${channels.map(n).join(" ")} ${operator}`;
  const normal = registerNormalAppearance({
    pdfDoc: doc, rect, opacity, fillOpacity: inside ? fillOpacity : opacity,
    ...(multiplies(form, subtype) ? { blendMode: "Multiply" as const } : {}),
    commands: [
      isCloud && "/WalkthruCloud BMC",
      rgb(paint, "RG"), rgb(inside ? fill : paint, "rg"), `${n(width)} w`,
      inside && shape.region.length > 0 && `${pathCommands(shape.region, put)}\nf`,
      `${cap} J 1 j [${dash.map(n).join(" ")}] 0 d`,
      shape.line.length > 0 && `${pathCommands(shape.line, put)}\nS`,
      hatch && `0 J [] 0 d ${n(HATCH_LINE_WIDTH_PT / userUnit)} w\n${hatch}\nS\n${n(width)} w`,
      shape.heads.length > 0 && `0 J 0 j [] 0 d\n${pathCommands(shape.heads, put)}\nS`,
      shape.solid.length > 0 && `${pathCommands(shape.solid, put)}\nf`,
      isCloud && "EMC",
    ].filter(Boolean).join("\n"),
  });

  const { context } = doc;
  const list = (path: readonly XY[]) => context.obj(flat(path.map(place.write)));
  const middle = geometry.paths;
  if (kind === "ink" && middle.length > 0) annotation.set(key("InkList"), context.obj(middle.map((path) => flat(path.map(place.write)))));
  if (kind === "line" && middle[0]) annotation.set(key("L"), list([middle[0][0]!, middle[0].at(-1)!]));
  if ((kind === "polyline" || kind === "polygon") && middle[0]) annotation.set(key("Vertices"), list(middle[0]));
  annotation.set(key("C"), context.obj(paint));
  annotation.set(key("CA"), PDFNumber.of(opacity));
  if (kind !== "markup") {
    const nextBorder = bs?.clone(context) ?? context.obj({});
    nextBorder.set(key("W"), PDFNumber.of(width));
    nextBorder.set(key("S"), key(dash.length ? "D" : "S"));
    if (dash.length) nextBorder.set(key("D"), context.obj(describedDash(lineStyle, width, 1 / userUnit)));
    else nextBorder.delete(key("D"));
    annotation.set(key("BS"), nextBorder);
    if (isCloud) annotation.set(key("BE"), context.obj({ S: "C", I: style.cloudIntensity ?? DEFAULT_CLOUD_INTENSITY }));
    else annotation.delete(key("BE"));
  }
  if (kind === "polygon") {
    if (inside) annotation.set(key("IC"), context.obj(fill));
    else annotation.delete(key("IC"));
    annotation.set(key("WalkthruFillOpacity"), PDFNumber.of(fillOpacity));
  }
  if (kind === "line" || kind === "polyline") {
    annotation.set(key("LE"), context.obj([key(ARROWHEAD_TO_PDF_LINE_ENDING[ends.start]), key(ARROWHEAD_TO_PDF_LINE_ENDING[ends.end])]));
    // A filled head is a closed arrow with an inside colour; an open one has none.
    if ([ends.start, ends.end].some((end) => end === "solidTriangle" || end === "rClosedArrow")) annotation.set(key("IC"), context.obj(paint));
    else annotation.delete(key("IC"));
  }
  return { normal, rect };
}

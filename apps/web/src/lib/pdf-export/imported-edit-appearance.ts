import { importedDashArray } from "../imported-shape-line-style";
import { PDFArray, PDFDict, PDFName, PDFNumber, type PDFDocument, type PDFPage } from "pdf-lib";
import type { ImportedPdfAnnotationStyle } from "../imported-pdf-annotation-edit-contract";
import { HATCH_LINE_WIDTH_PT } from "../markup-geometry/hatch";
import { cloudOutlineRing, hatchLinesInside } from "../markup-geometry/hatch-lines";
import { cloudCommands, cloudFillCommands, DEFAULT_CLOUD_INTENSITY } from "../markup-geometry/cloud";
import type { CloudCommand } from "@/vendor/survey-viewer/src/utils/pdfAnnotationAppearance.js";
import {
  ellipseAppearancePath, pdfNumberToken as n, registerNormalAppearance, type PdfAnnotationRect,
} from "./appearance-stream";
import { cssColorToRgbTriplet, cssPixelsToPdfPoints } from "./pdf-export-shared";

const key = PDFName.of;

function numbers(value: unknown): number[] {
  if (!(value instanceof PDFArray)) return [];
  const values = value.asArray().map((_, i) => value.lookup(i));
  return values.every(v => v instanceof PDFNumber) ? values.map(v => v.asNumber()) : [];
}

function number(value: unknown) {
  return value instanceof PDFNumber ? value.asNumber() : undefined;
}

function color(value: string) {
  // The toolbar stores alpha separately from its RGB values.
  return cssColorToRgbTriplet(value.length === 5 ? value.slice(0, 4) : value.slice(0, 7));
}

function colorCommand(channels: number[], stroke: boolean) {
  const operator = { 1: "g", 3: "rg", 4: "k" }[channels.length];
  if (!operator) return "";
  return channels.map(n).join(" ") + " " + (stroke ? operator.toUpperCase() : operator);
}

function cloudPath(commands: CloudCommand[], height: number) {
  // Survey constructs its cloud in screen space, whose Y axis points down.
  const point = (x: number, y: number) => n(x) + " " + n(height - y);
  return commands.map(c => {
    if (c[0] === "Z") return "h";
    if (c[0] === "M" || c[0] === "L") return point(c[1], c[2]) + (c[0] === "M" ? " m" : " l");
    return [point(c[1], c[2]), point(c[3], c[4]), point(c[5], c[6]), "c"].join(" ");
  }).join("\n");
}

export function hasImportedShapePaint(style?: ImportedPdfAnnotationStyle): boolean {
  return !!style && [style.color, style.fillColor, style.widthPx, style.opacity, style.fillOpacity,
    style.borderOpacity, style.lineStyle, style.cloudIntensity,
    style.arrowheadStyle, style.startArrowheadStyle, style.points, style.hatch].some(value => value !== undefined);
}

/** Create a new normal Form at the mark's target size. Do not alter its source
 * Form: another annotation can share the same appearance and resources. */
export function importedEditAppearance(
  doc: PDFDocument, page: PDFPage, annotation: PDFDict, style: ImportedPdfAnnotationStyle,
  subtype: string, rect: PdfAnnotationRect,
  /** How far clockwise the page itself shows turned. A hatch turns with its mark, not with the page. */
  pageTurned = 0,
) {
  const unit = number(doc.context.lookup(page.node.getInheritableAttribute(key("UserUnit"))));
  const userUnit = unit !== undefined && Number.isFinite(unit) && unit > 0 ? unit : 1;
  const bs = annotation.lookupMaybe(key("BS"), PDFDict);
  const be = annotation.lookupMaybe(key("BE"), PDFDict);
  const border = annotation.lookupMaybe(key("Border"), PDFArray);
  const width = style.widthPx === undefined
    ? number(bs?.lookup(key("W"))) ?? number(border?.lookup(2)) ?? 1
    : cssPixelsToPdfPoints(style.widthPx, userUnit);
  const stroke = style.color ? color(style.color) :
    annotation.has(key("C")) ? numbers(annotation.lookup(key("C"))) : [0];
  const fill = style.fillColor === "none" ? [] : style.fillColor
    ? color(style.fillColor) : numbers(annotation.lookup(key("IC")));
  const sourceOpacity = number(annotation.lookup(key("CA"))) ?? 1;
  const opacity = style.opacity ?? style.borderOpacity ?? sourceOpacity;
  const fillOpacity = style.fillOpacity ?? number(annotation.lookup(key("WalkthruFillOpacity"))) ?? sourceOpacity;
  const sourceDash = bs ? numbers(bs.lookup(key("D"))) : numbers(border?.lookup(3));
  const isCloud = style.lineStyle ? style.lineStyle === "cloud" : be?.lookup(key("S")) === key("C");
  const intensity = style.cloudIntensity ?? number(be?.lookup(key("I"))) ?? DEFAULT_CLOUD_INTENSITY;
  let dash: number[] = [];
  if (style.lineStyle) dash = importedDashArray(style.lineStyle, width);
  else if (bs?.lookup(key("S")) === key("D") || !bs && sourceDash.length) {
    dash = sourceDash.length ? sourceDash : [3];
  }
  const w = rect.x2 - rect.x1;
  const h = rect.y2 - rect.y1;
  const inset = Math.min(width, w, h) / 2;
  const innerWidth = w - 2 * inset;
  const innerHeight = h - 2 * inset;
  const plainPath = subtype === "Circle" ? ellipseAppearancePath(inset, inset, innerWidth, innerHeight) :
    [inset, inset, innerWidth, innerHeight].map(n).join(" ") + " re";
  let outline = plainPath;
  let interior = plainPath;
  let crowns: ReturnType<typeof cloudCommands> = null;
  if (isCloud) {
    const corners = [{ x: inset, y: inset }, { x: w - inset, y: inset },
      { x: w - inset, y: h - inset }, { x: inset, y: h - inset }];
    const kind = subtype === "Circle" ? "ellipse" : "rect";
    const edges = cloudCommands(kind, corners, intensity, width, 1 / userUnit);
    crowns = edges;
    if (edges) outline = cloudPath(edges, h);
    const region = fill.length && cloudFillCommands(kind, corners, intensity, width, 1 / userUnit);
    if (region) interior = cloudPath(region, h);
  }
  const ring = subtype === "Circle"
    ? Array.from({ length: 48 }, (_, i) => ({
      x: w / 2 + innerWidth / 2 * Math.cos(i * Math.PI / 24), y: h / 2 + innerHeight / 2 * Math.sin(i * Math.PI / 24),
    }))
    : [{ x: inset, y: inset }, { x: w - inset, y: inset }, { x: w - inset, y: h - inset }, { x: inset, y: h - inset }];
  const hatch = hatchLinesInside(crowns ? cloudOutlineRing(crowns) : ring, style.hatch, {
    turnDeg: -pageTurned, border: stroke.length > 0 ? width : 0, cloud: crowns !== null,
  })
    .map(([a, b]) => `${n(a.x)} ${n(h - a.y)} m ${n(b.x)} ${n(h - b.y)} l`).join("\n");
  const normal = registerNormalAppearance({
    pdfDoc: doc, rect, opacity, fillOpacity,
    commands: [
      isCloud && "/WalkthruCloud BMC",
      colorCommand(stroke, true), colorCommand(fill, false),
      n(width) + " w", dash.length ? "0 J 1 j" : "1 J 1 j", "[" + dash.map(n).join(" ") + "] 0 d",
      fill.length > 0 && interior + "\nf",
      width > 0 && stroke.length > 0 && outline + "\nS",
      hatch && stroke.length > 0 && `0 J [] 0 d ${n(HATCH_LINE_WIDTH_PT / userUnit)} w\n${hatch}\nS`,
      isCloud && "EMC",
    ].filter(Boolean).join("\n"),
  });

  const nextBorder = bs?.clone(doc.context) ?? doc.context.obj({});
  nextBorder.set(key("W"), PDFNumber.of(width));
  nextBorder.set(key("S"), key(dash.length ? "D" : "S"));
  if (dash.length) nextBorder.set(key("D"), doc.context.obj(dash));
  else nextBorder.delete(key("D"));
  annotation.set(key("BS"), nextBorder);
  annotation.set(key("C"), doc.context.obj(stroke));
  annotation.set(key("IC"), doc.context.obj(fill));
  annotation.set(key("CA"), PDFNumber.of(opacity));
  annotation.set(key("WalkthruFillOpacity"), PDFNumber.of(fillOpacity));
  if (isCloud) annotation.set(key("BE"), doc.context.obj({ S: "C", I: intensity }));
  else annotation.delete(key("BE"));
  return normal;
}

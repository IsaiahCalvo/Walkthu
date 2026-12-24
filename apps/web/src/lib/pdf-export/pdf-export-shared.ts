// Shared color, identity, and dictionary helpers for native PDF annotations.

import { PDFHexString, PDFName, PDFNumber, PDFString } from "pdf-lib";
import type { MarkWords } from "../mark-words";
import type { PDFDict, PDFDocument, PDFPage, PDFRef } from "pdf-lib";

// pdf-lib's context.obj types its argument narrowly; annotation dicts hold
// heterogeneous nested arrays (InkList, QuadPoints) so we pass through this
// loose shape. The runtime accepts plain JS objects/arrays and coerces them.
type AnnotationDictInput = Record<string, unknown>;

export type RgbTriplet = [number, number, number];
export const PDF_POINTS_PER_CSS_PIXEL = 72 / 96;

const HEX_RE = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i;
const HEX_SHORT_RE = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
const RGBA_RE =
  /rgba?\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)/i;

const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/**
 * Parse a CSS color (#rgb, #rrggbb, rgb()/rgba()) into a 0..1 RGB triplet for
 * a PDF /C or /IC array. Unparseable input falls back to black so a color is
 * always emitted.
 */
export function cssColorToRgbTriplet(
  input: string | null | undefined,
  fallback = "#000000",
): RgbTriplet {
  const raw = typeof input === "string" && input.length > 0 ? input : fallback;
  const rgba = raw.match(RGBA_RE);
  if (rgba) {
    return [
      clamp01(Number(rgba[1]) / 255),
      clamp01(Number(rgba[2]) / 255),
      clamp01(Number(rgba[3]) / 255),
    ];
  }
  const m = HEX_RE.exec(raw);
  if (m) {
    return [
      parseInt(m[1], 16) / 255,
      parseInt(m[2], 16) / 255,
      parseInt(m[3], 16) / 255,
    ];
  }
  const short = HEX_SHORT_RE.exec(raw);
  if (short) {
    return [
      parseInt(short[1] + short[1], 16) / 255,
      parseInt(short[2] + short[2], 16) / 255,
      parseInt(short[3] + short[3], 16) / 255,
    ];
  }
  return [0, 0, 0];
}

/** PDF /Border array [hRadius, vRadius, width]; width clamped to >= 0. */
export function borderArray(strokeWidth: number): [number, number, number] {
  const width =
    Number.isFinite(strokeWidth) && strokeWidth >= 0 ? strokeWidth : 1;
  return [0, 0, width];
}

export function cssPixelsToPdfPoints(
  widthPx: number,
  userUnit = 1,
): number {
  if (!Number.isFinite(widthPx) || widthPx <= 0) {
    throw new Error("PDF annotation width must be positive.");
  }
  if (!Number.isFinite(userUnit) || userUnit <= 0) {
    throw new Error("PDF page UserUnit must be positive.");
  }
  return (Math.min(widthPx, 200) * PDF_POINTS_PER_CSS_PIXEL) / userUnit;
}

/** Register a plain annotation dict as an indirect object and return its ref. */
export function registerAnnotationDict(
  pdfDoc: PDFDocument,
  dict: AnnotationDictInput,
): PDFRef {
  // context.obj accepts a plain JS object at runtime; its parameter type is
  // stricter than the nested-array dicts annotations need, so cast the input.
  const obj = pdfDoc.context.obj(dict as never);
  return pdfDoc.context.register(obj);
}

/**
 * A mark's own Subject and Note, for other PDF apps to list. A mark that
 * already says something (a text box, a reading) keeps its own words (Survey).
 */
export function writeMarkWords(annotation: PDFDict, { subject, note }: MarkWords) {
  if (subject) annotation.set(PDFName.of("Subj"), PDFHexString.fromText(subject));
  if (!note) return;
  const said = annotation.lookup(PDFName.of("Contents"));
  const words = said instanceof PDFString || said instanceof PDFHexString ? said.decodeText().trim() : "";
  if (!words) annotation.set(PDFName.of("Contents"), PDFHexString.fromText(note));
}

/** Ensure the page has an /Annots array, then push `ref` onto it. */
export function attachAnnotationToPage(
  pdfDoc: PDFDocument,
  page: PDFPage,
  ref: PDFRef,
): void {
  let annots = page.node.lookup(PDFName.of("Annots"));
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  // pdf-lib's PDFArray exposes push at runtime; the lookup return type is a
  // union so we narrow through unknown to the array-with-push shape.
  (annots as unknown as { push: (r: PDFRef) => void }).push(ref);
}

/** Wrap a JS string as a PDFString (Contents/NM/etc.). */
export function pdfString(value: string): PDFString {
  return PDFString.of(String(value ?? ""));
}

/** A PDF number array from JS numbers (defensively coerced). */
export function pdfNumberArray(values: number[]): PDFNumber[] {
  return values.map((v) => PDFNumber.of(Number.isFinite(v) ? v : 0));
}

/** Stable /NM annotation name. Export never invents random identities. */
export function annotationName(id: string): string {
  if (typeof id !== "string" || id.length === 0) {
    throw new Error("PDF annotation id is required.");
  }
  return id;
}

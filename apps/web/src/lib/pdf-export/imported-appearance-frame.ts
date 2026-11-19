import {
  PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef,
  type PDFDocument, type PDFObject,
} from "pdf-lib";
import { fitImportedShapeFrame, IMPORTED_SHAPE_FRAME_TAG } from "../imported-shape-frame";
import type { PdfAnnotationRect } from "./appearance-stream";
import { PdfExportError } from "./errors";

type BoundsArray = [number, number, number, number];
type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function readNumbers(value: unknown, length: 4): BoundsArray;
function readNumbers(value: unknown, length: 6): Matrix;
function readNumbers(value: unknown, length: number): number[] {
  if (!(value instanceof PDFArray) || value.size() !== length) {
    throw new PdfExportError("An imported annotation has invalid appearance coordinates.");
  }
  return Array.from({ length }, (_, index) => {
    const entry = value.lookup(index);
    if (!(entry instanceof PDFNumber) || !Number.isFinite(entry.asNumber())) {
      throw new PdfExportError("An imported annotation has invalid appearance coordinates.");
    }
    return entry.asNumber();
  });
}

function appearanceBounds(form: PDFRawStream) {
  const [left, bottom, right, top] = readNumbers(form.dict.lookup(PDFName.of("BBox")), 4);
  const matrix = form.dict.lookup(PDFName.of("Matrix"));
  const [a, b, c, d, e, f] = matrix ? readNumbers(matrix, 6) : IDENTITY;
  if (right <= left || top <= bottom || a * d === b * c) {
    throw new PdfExportError("An imported annotation has an empty appearance frame.");
  }
  const corners: [number, number][] = [[left, bottom], [right, bottom], [left, top], [right, top]];
  const xs = corners.map(([x, y]) => a * x + c * y + e);
  const ys = corners.map(([x, y]) => b * x + d * y + f);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

export function framedImportedContent(form: PDFRawStream, sourceRect: unknown): PDFObject | undefined {
  const version = form.dict.lookup(PDFName.of(IMPORTED_SHAPE_FRAME_TAG));
  if (!(version instanceof PDFNumber) || version.asNumber() !== 1 || !(sourceRect instanceof PDFArray)) return;
  const resources = form.dict.lookup(PDFName.of("Resources"));
  const xobjects = resources instanceof PDFDict && resources.lookup(PDFName.of("XObject"));
  const child = xobjects instanceof PDFDict && xobjects.get(PDFName.of("Content"));
  if (!child) return;
  const content = form.dict.context.lookup(child);
  if (!(content instanceof PDFRawStream) || content.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Form")) return;
  const [left, bottom, right, top] = readNumbers(sourceRect, 4);
  const [x, y, width, height] = readNumbers(form.dict.lookup(PDFName.of("BBox")), 4);
  const matrix = form.dict.lookup(PDFName.of("Matrix"));
  if (x !== 0 || y !== 0 || width <= 0 || height <= 0 || !(matrix instanceof PDFArray)) return;
  const frame = fitImportedShapeFrame(width, height, readNumbers(matrix, 6), {
    left, top: bottom, width: right - left, height: top - bottom,
  }, 0);
  return frame ? child : undefined;
}

/**
 * PDF viewers fit the transformed Form BBox into the axis-aligned annotation
 * Rect. Put the turn on an outer Form, as Survey does, and grow Rect to those
 * same bounds. The original stream keeps its resources, matrix and paint.
 */
export function frameRotatedImportedAppearance(
  doc: PDFDocument,
  appearance: PDFDict,
  rect: PdfAnnotationRect,
  clockwiseDegrees: number,
  sourceRect: unknown,
) {
  const width = rect.x2 - rect.x1;
  const height = rect.y2 - rect.y1;
  const radians = -clockwiseDegrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const cx = width / 2;
  const cy = height / 2;
  const turn = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
  const wrapped = new Map<PDFRawStream, PDFRef>();

  function wrap(entry: PDFObject) {
    let source = entry;
    let form = doc.context.lookup(source);
    const child = form instanceof PDFRawStream && framedImportedContent(form, sourceRect);
    if (child) {
      source = child;
      form = doc.context.lookup(child);
    }
    if (!(form instanceof PDFRawStream) || form.dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Form")) {
      throw new PdfExportError("An imported annotation has an unsupported appearance state.");
    }
    const existing = wrapped.get(form);
    if (existing) return existing;
    const bounds = appearanceBounds(form);
    const sx = 1 / (bounds.x2 - bounds.x1);
    const sy = 1 / (bounds.y2 - bounds.y1);
    const fit = [sx, 0, 0, sy, -bounds.x1 * sx, -bounds.y1 * sy];
    if (!fit.every(Number.isFinite)) {
      throw new PdfExportError("An imported annotation has an invalid appearance frame.");
    }
    const ref = doc.context.register(doc.context.flateStream(
      [
        `/${IMPORTED_SHAPE_FRAME_TAG} <<>> BDC`,
        `q ${PDFNumber.of(width)} 0 0 ${PDFNumber.of(height)} 0 0 cm`,
        `${fit.map((value) => PDFNumber.of(value).toString()).join(" ")} cm /Content Do Q EMC`,
      ].join("\n"),
      {
        Type: "XObject", Subtype: "Form", FormType: 1,
        BBox: [0, 0, width, height], Matrix: turn, [IMPORTED_SHAPE_FRAME_TAG]: 1,
        Resources: { XObject: { Content: source instanceof PDFRef ? source : doc.context.register(form) } },
      },
    ));
    wrapped.set(form, ref);
    return ref;
  }

  const framed = appearance.clone(doc.context);
  for (const name of ["N", "R", "D"]) {
    const key = PDFName.of(name);
    const entry = appearance.get(key);
    if (!entry) continue;
    const state = doc.context.lookup(entry);
    if (state instanceof PDFDict) {
      const states = state.clone(doc.context);
      for (const [option, source] of state.entries()) states.set(option, wrap(source));
      framed.set(key, states);
    } else {
      framed.set(key, wrap(entry));
    }
  }
  const halfWidth = Math.abs(cos) * cx + Math.abs(sin) * cy;
  const halfHeight = Math.abs(sin) * cx + Math.abs(cos) * cy;
  const x = rect.x1 + cx;
  const y = rect.y1 + cy;
  return { appearance: framed, rect: [x - halfWidth, y - halfHeight, x + halfWidth, y + halfHeight] };
}

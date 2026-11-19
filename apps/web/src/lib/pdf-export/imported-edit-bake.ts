import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
} from "pdf-lib";
import type { PDFDocument } from "pdf-lib";
import {
  displayedPageBox,
  normalizePageRotation,
  pctRectToPdfRect,
} from "./coordinate-space";
import { frameRotatedImportedAppearance, framedImportedContent } from "./imported-appearance-frame";
import { PdfExportError } from "./errors";
import { hasImportedShapePaint, importedEditAppearance } from "./imported-edit-appearance";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

const PDFJS_REF_PATTERN = /^([1-9]\d*)R(\d*)$/;

function matchesPdfJsRef(value: unknown, sourceId: string): boolean {
  if (!(value instanceof PDFRef)) return false;
  const match = PDFJS_REF_PATTERN.exec(sourceId);
  if (!match) return false;
  return (
    value.objectNumber === Number(match[1]) &&
    value.generationNumber === Number(match[2] || 0)
  );
}

function isValidNormalFormAppearance(
  value: unknown,
): value is PDFRawStream {
  if (!(value instanceof PDFRawStream)) return false;
  const type = value.dict.lookup(PDFName.of("Type"));
  const subtype = value.dict.lookup(PDFName.of("Subtype"));
  const bbox = value.dict.lookup(PDFName.of("BBox"));
  if (
    !(type instanceof PDFName) ||
    type.decodeText() !== "XObject" ||
    !(subtype instanceof PDFName) ||
    subtype.decodeText() !== "Form" ||
    !(bbox instanceof PDFArray) ||
    bbox.size() !== 4
  ) {
    return false;
  }
  const coordinates = bbox.asArray();
  if (
    coordinates.some(
      (coordinate) =>
        !(coordinate instanceof PDFNumber) ||
        !Number.isFinite(coordinate.asNumber()),
    )
  ) {
    return false;
  }
  const [x1, y1, x2, y2] = coordinates.map((coordinate) =>
    (coordinate as PDFNumber).asNumber(),
  );
  return x2! > x1! && y2! > y1!;
}

export function applyImportedPdfAnnotationEdits(
  pdfDoc: PDFDocument,
  edits: readonly ConfirmedImportedPdfAnnotationEdit[],
): { removed: number; updated: number } {
  let removed = 0;
  let updated = 0;
  for (const edit of edits) {
    if (
      !Number.isInteger(edit.pageIndex) ||
      edit.pageIndex < 0 ||
      edit.pageIndex >= pdfDoc.getPageCount() ||
      !PDFJS_REF_PATTERN.test(edit.sourceId)
    ) {
      throw new PdfExportError("An imported PDF edit has invalid source identity.");
    }
    const page = pdfDoc.getPage(edit.pageIndex);
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) {
      if (edit.hidden) continue;
      throw new PdfExportError(
        "An imported PDF edit no longer matches the source PDF.",
      );
    }
    const matches = annots
      .asArray()
      .map((value, index) => ({ value, index }))
      .filter(({ value }) => matchesPdfJsRef(value, edit.sourceId));
    if (matches.length === 0 && edit.hidden) continue;
    if (matches.length !== 1) {
      throw new PdfExportError(
        "An imported PDF edit no longer matches the source PDF.",
      );
    }
    if (edit.hidden) {
      annots.remove(matches[0]!.index);
      removed += 1;
      continue;
    }

    const annotation = pdfDoc.context.lookup(matches[0]!.value);
    const subtype =
      annotation instanceof PDFDict
        ? annotation.lookup(PDFName.of("Subtype"))
        : null;
    if (
      !(annotation instanceof PDFDict) ||
      !(subtype instanceof PDFName) ||
      (subtype.decodeText() !== "Square" && subtype.decodeText() !== "Circle") ||
      !Number.isFinite(edit.rotationDeg)
    ) {
      throw new PdfExportError(
        "A transformed imported PDF annotation is not supported by this export.",
      );
    }
    const appearance = annotation.lookup(PDFName.of("AP"));
    const normalAppearance =
      appearance instanceof PDFDict
        ? appearance.lookup(PDFName.of("N"))
        : null;
    if (!(appearance instanceof PDFDict) || !isValidNormalFormAppearance(normalAppearance)) {
      throw new PdfExportError(
        "A transformed imported PDF annotation has no supported normal appearance.",
      );
    }
    const media = displayedPageBox(page.getMediaBox(), page.getCropBox());
    const rotation = normalizePageRotation(page.getRotation()?.angle ?? 0);
    const rect = pctRectToPdfRect(edit.box, media, rotation);
    const sourceRect = annotation.lookup(PDFName.of("Rect"));
    let paintedAppearance = appearance;
    if (hasImportedShapePaint(edit.style)) {
      const normal = importedEditAppearance(pdfDoc, page, annotation, edit.style, subtype.decodeText(), rect);
      paintedAppearance = appearance.clone(pdfDoc.context);
      for (const state of ["N", "R", "D"]) {
        const key = PDFName.of(state);
        if (appearance.lookup(key) === normalAppearance) paintedAppearance.set(key, normal);
      }
      annotation.set(PDFName.of("AP"), paintedAppearance);
    }
    if (edit.rotationDeg !== 0 || framedImportedContent(normalAppearance, sourceRect)) {
      const frame = frameRotatedImportedAppearance(pdfDoc, paintedAppearance, rect, edit.rotationDeg, sourceRect);
      annotation.set(PDFName.of("AP"), frame.appearance);
      annotation.set(PDFName.of("Rect"), pdfDoc.context.obj(frame.rect));
    } else {
      annotation.set(PDFName.of("Rect"), pdfDoc.context.obj([rect.x1, rect.y1, rect.x2, rect.y2]));
    }
    annotation.delete(PDFName.of("RD"));
    const sourceFlags = annotation.lookup(PDFName.of("F"));
    const flags = sourceFlags instanceof PDFNumber ? sourceFlags.asNumber() : 0;
    annotation.set(PDFName.of("F"), PDFNumber.of((flags | 4) >>> 0));
    updated += 1;
  }
  return { removed, updated };
}

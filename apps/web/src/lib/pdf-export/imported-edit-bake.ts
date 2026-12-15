import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFHexString,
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
import { samePdf } from "../imported-copy-origin";
import { importedShapeOrder } from "../imported-shape-order";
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
  const targets = new Map<ConfirmedImportedPdfAnnotationEdit, string>();
  const ranks = new Map<number, Map<PDFRef, number>>();
  const deleted = new Map<number, Set<PDFRef>>();
  // Clone each original before geometry, paint, or deletion can change it.
  for (const edit of edits) {
    if (!Number.isInteger(edit.pageIndex) || edit.pageIndex < 0 || edit.pageIndex >= pdfDoc.getPageCount() ||
        !PDFJS_REF_PATTERN.test(edit.copySourceId ?? edit.sourceId)) {
      throw new PdfExportError("An imported PDF edit has invalid source identity.");
    }
    const page = pdfDoc.getPage(edit.pageIndex);
    const origin = edit.copyOrigin;
    if (origin && (!edit.copySourceId || !samePdf(origin, edit) || origin.annotation.id !== edit.copySourceId ||
        origin.sourcePageIndex < 0 || origin.sourcePageIndex >= pdfDoc.getPageCount())) {
      throw new PdfExportError("The copied shape belongs to another PDF.");
    }
    if (origin && edit.hidden) continue;
    if (origin && !page.node.has(PDFName.of("Annots"))) page.node.set(PDFName.of("Annots"), pdfDoc.context.obj([]));
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    let pageRanks = ranks.get(edit.pageIndex);
    if (!pageRanks) {
      pageRanks = new Map();
      annots.asArray().forEach((ref, i) => { if (ref instanceof PDFRef) pageRanks!.set(ref, importedShapeOrder(i)); });
      ranks.set(edit.pageIndex, pageRanks);
    }
    const source = origin ? pdfDoc.getPage(origin.sourcePageIndex).node.Annots() : annots;
    const matches = source?.asArray().filter(value => matchesPdfJsRef(value, edit.copySourceId ?? edit.sourceId));
    const ref = matches?.length === 1 ? matches[0] : undefined;
    if (!(ref instanceof PDFRef)) {
      if (!edit.hidden) throw new PdfExportError("An imported PDF edit no longer matches the source PDF.");
      continue;
    }
    if (edit.copySourceId) {
      if (edit.hidden) continue;
      const original = pdfDoc.context.lookup(ref);
      if (!(original instanceof PDFDict)) throw new PdfExportError("An imported PDF copy no longer matches the source PDF.");
      if (origin && original.lookup(PDFName.of("Subtype")) !== PDFName.of(origin.annotation.subtype)) {
        throw new PdfExportError("The copied shape no longer matches the source page.");
      }
      const clone = original.clone(pdfDoc.context);
      if (origin) {
        clone.set(PDFName.of("P"), page.ref);
        clone.delete(PDFName.of("IRT"));
        clone.delete(PDFName.of("RT"));
      }
      // A popup belongs to one annotation. Sharing it would point the new
      // shape back to the original via /Parent, even after cutting it.
      // Keep /Contents on the copy so readers can show its own note.
      clone.delete(PDFName.of("Popup"));
      clone.set(PDFName.of("NM"), PDFHexString.fromText(edit.sourceId));
      const cloneRef = pdfDoc.context.register(clone);
      targets.set(edit, `${cloneRef.objectNumber}R${cloneRef.generationNumber || ""}`);
      pageRanks.set(cloneRef, importedShapeOrder(annots.size(), edit.style?.order));
      annots.push(cloneRef);
    } else if (edit.style?.order !== undefined) {
      pageRanks.set(ref, edit.style.order);
    }
  }
  for (const edit of edits) {
    if (edit.copySourceId && edit.hidden) continue;
    const sourceId = targets.get(edit) ?? edit.sourceId;
    if (
      !Number.isInteger(edit.pageIndex) ||
      edit.pageIndex < 0 ||
      edit.pageIndex >= pdfDoc.getPageCount() ||
      !PDFJS_REF_PATTERN.test(sourceId)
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
      .filter(({ value }) => matchesPdfJsRef(value, sourceId));
    if (matches.length === 0 && edit.hidden) continue;
    if (matches.length !== 1) {
      throw new PdfExportError(
        "An imported PDF edit no longer matches the source PDF.",
      );
    }
    if (edit.hidden) {
      const parent = matches[0]!.value;
      if (parent instanceof PDFRef) {
        const refs = deleted.get(edit.pageIndex) ?? new Set<PDFRef>();
        refs.add(parent);
        deleted.set(edit.pageIndex, refs);
      }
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
    // Square and Circle annotations may omit /AP. PDF.js draws them from their
    // border and fill; an explicit paint edit can build the same standalone form.
    const appearance = annotation.lookup(PDFName.of("AP")) ?? pdfDoc.context.obj({});
    const sourceNormal = appearance instanceof PDFDict ? appearance.lookup(PDFName.of("N")) : undefined;
    const normalAppearance = isValidNormalFormAppearance(sourceNormal) ? sourceNormal : undefined;
    const style = edit.style;
    const needsPaint = hasImportedShapePaint(style);
    const buildMissingForm = sourceNormal === undefined &&
      (needsPaint || !!edit.copySourceId || style?.locked !== undefined || style?.order !== undefined);
    if (!(appearance instanceof PDFDict) || (!normalAppearance && !buildMissingForm)) {
      throw new PdfExportError(
        "A transformed imported PDF annotation has no supported normal appearance.",
      );
    }
    const media = displayedPageBox(page.getMediaBox(), page.getCropBox());
    const rotation = normalizePageRotation(page.getRotation()?.angle ?? 0);
    const rect = pctRectToPdfRect(edit.box, media, rotation);
    const sourceRect = annotation.lookup(PDFName.of("Rect"));
    let paintedAppearance = appearance;
    if (needsPaint || buildMissingForm) {
      const normal = importedEditAppearance(pdfDoc, page, annotation, style ?? {}, subtype.decodeText(), rect);
      paintedAppearance = appearance.clone(pdfDoc.context);
      paintedAppearance.set(PDFName.of("N"), normal);
      if (normalAppearance) {
        for (const state of ["R", "D"]) {
          const key = PDFName.of(state);
          if (appearance.lookup(key) === normalAppearance) paintedAppearance.set(key, normal);
        }
      }
      annotation.set(PDFName.of("AP"), paintedAppearance);
    }
    if (edit.rotationDeg !== 0 || normalAppearance && framedImportedContent(normalAppearance, sourceRect)) {
      const frame = frameRotatedImportedAppearance(pdfDoc, paintedAppearance, rect, edit.rotationDeg, sourceRect);
      annotation.set(PDFName.of("AP"), frame.appearance);
      annotation.set(PDFName.of("Rect"), pdfDoc.context.obj(frame.rect));
    } else {
      annotation.set(PDFName.of("Rect"), pdfDoc.context.obj([rect.x1, rect.y1, rect.x2, rect.y2]));
    }
    annotation.delete(PDFName.of("RD"));
    const sourceFlags = annotation.lookup(PDFName.of("F"));
    const flags = sourceFlags instanceof PDFNumber ? sourceFlags.asNumber() : 0;
    const lock = edit.style?.locked;
    const finalFlags = lock === undefined ? flags : lock ? flags | 128 : flags & ~128;
    annotation.set(PDFName.of("F"), PDFNumber.of((finalFlags | 4) >>> 0));
    updated += 1;
  }
  for (const [pageIndex, pageRanks] of ranks) {
    const page = pdfDoc.getPage(pageIndex);
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    // A popup and its parent can both be on the page. Keep replies as
    // independent comments, without carrying the deleted text via /IRT.
    const removedParents = deleted.get(pageIndex);
    if (removedParents) {
      for (let i = annots.size() - 1; i >= 0; i--) {
        const entry = annots.lookup(i);
        if (!(entry instanceof PDFDict)) continue;
        const parent = entry.get(PDFName.of("Parent"));
        if (entry.get(PDFName.of("Subtype")) === PDFName.of("Popup") &&
            parent instanceof PDFRef && removedParents.has(parent)) {
          annots.remove(i);
          continue;
        }
        const replyTo = entry.get(PDFName.of("IRT"));
        if (replyTo instanceof PDFRef && removedParents.has(replyTo)) {
          entry.delete(PDFName.of("IRT"));
          entry.delete(PDFName.of("RT"));
        }
      }
    }
    const ordered = annots.asArray().map((ref,i) => ({ref, rank: ref instanceof PDFRef ? pageRanks.get(ref) ?? importedShapeOrder(i) : importedShapeOrder(i)}))
      .sort((a,b) => a.rank - b.rank);
    ordered.forEach(({ref}, i) => annots.set(i, ref));
  }
  return { removed, updated };
}

import { completePageIndices } from "../page-order";
// Source PDF bytes + normalized annotations → new bytes with native annotation
// objects. Exact deterministic /NM matches are replaced; unrelated source
// annotations remain untouched.
//
// Server- or browser-runnable: pdf-lib is isomorphic and this module imports
// nothing Node-specific.

import { PDFArray, PDFName, PDFNumber, PDFWriter } from "pdf-lib";
import type { PDFDocument, PDFPage } from "pdf-lib";
import { writeAndAttach, type AdapterContext } from "./adapters";
import { embedFlattenFonts } from "./survey/textLayout";
import {
  displayedPageBox,
  normalizePageRotation,
  type MediaBoxSize,
  type PageRotation,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportAnnotationsByPage,
} from "./export-annotation";
import { removeNativePdfAnnotationsByExactNames } from "./native-annotation-dedupe";
import { PdfExportError, UnsupportedPdfExportError, throwIfPdfExportAborted } from "./errors";
import {
  PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION,
  PDF_EXPORT_LIMITS,
} from "./limits";
import { enforcePdfSourceStructureLimits } from "./source-structure-preflight";
import { applyImportedPdfAnnotationEdits } from "./imported-edit-bake";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

export type BakeAudit = {
  totalConsidered: number;
  written: number;
  removed: number;
  updated: number;
  bySubtype: Record<string, number>;
};

export type ExportPageLayout = {pageIndex:number;hidden?:true};

export type BakeOptions = {
  pageLayout?: readonly ExportPageLayout[];
  pageOrder?: readonly number[];
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[];
  /** Return { bytes, audit } instead of just bytes. */
  returnAudit?: boolean;
  signal?: AbortSignal;
};

export type BakeResult = { bytes: Uint8Array; audit: BakeAudit };

const PDF_WRITER_OBJECTS_PER_TICK = 50;
const PDF_SAVE_OPTIONS = {
  useObjectStreams: false,
  addDefaultPage: false,
  objectsPerTick: PDF_WRITER_OBJECTS_PER_TICK,
  updateFieldAppearances: false,
} as const satisfies NonNullable<Parameters<PDFDocument["save"]>[0]>;

// Loaded lazily so the ~500KB pdf-lib bundle stays out of the initial viewer
// chunk; export is a user-initiated, rare action.
async function loadPdfDocument(
  pdfBytes: Uint8Array | ArrayBuffer,
): Promise<PDFDocument> {
  const { PDFDocument, EncryptedPDFError } = await import("pdf-lib");
  try {
    return await PDFDocument.load(pdfBytes, { updateMetadata: false });
  } catch (error) {
    // pdf-lib 1.17.1's ES5 Error subclass can lose instanceof identity in its
    // CommonJS build, so compare its exact exported error message as fallback.
    const encryptedErrorMessage = new EncryptedPDFError().message;
    if (
      error instanceof EncryptedPDFError ||
      (error instanceof Error && error.message === encryptedErrorMessage)
    ) {
      throw new UnsupportedPdfExportError(
        "Encrypted PDFs cannot be exported. Open an unencrypted copy and try again.",
      );
    }
    throw new PdfExportError("The source PDF is malformed or unsupported.");
  }
}

function pointCount(annotation: ExportAnnotation): number {
  if (annotation.type === "ink") return annotation.paths.reduce((sum, path) => sum + path.length, 0);
  if (annotation.type === "polygon") return annotation.rings.reduce((sum, ring) => sum + ring.length, 0);
  if (annotation.type === "line") return 2;
  if (annotation.type === "text") return (annotation.corners?.length ?? 4) + (annotation.leader?.length ?? 0);
  return 4;
}

function pageBoxSize(page: PDFPage): MediaBoxSize {
  // pdf-lib exposes the raw boxes separately. pdf.js renders their positive
  // intersection and falls back to MediaBox for an empty intersection.
  return displayedPageBox(page.getMediaBox(), page.getCropBox());
}

function pageRotation(page: PDFPage): PageRotation {
  // pdf-lib's getRotation() returns a { angle } degrees object.
  const angle = page.getRotation()?.angle ?? 0;
  return normalizePageRotation(angle);
}

function pageUserUnit(page: PDFPage): number {
  const value = page.node.context.lookupMaybe(
    page.node.getInheritableAttribute(PDFName.of("UserUnit")),
    PDFNumber,
  );
  const userUnit = value?.asNumber() ?? 1;
  return Number.isFinite(userUnit) && userUnit > 0 ? userUnit : 1;
}

function ensureAnnotsArray(pdfDoc: PDFDocument, page: PDFPage): PDFArray {
  let annots = page.node.lookup(PDFName.of("Annots"));
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  return annots as PDFArray;
}

function enforceSourceNativeAnnotationLimit(pdfDoc: PDFDocument): void {
  let total = 0;
  for (const page of pdfDoc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    total += annots.size();
    if (total > PDF_EXPORT_LIMITS.maxSourceNativeAnnotations) {
      throw new PdfExportError(
        "The source PDF has too many native annotations to export safely.",
      );
    }
  }
}

function subtypeOf(annotation: ExportAnnotation): string {
  switch (annotation.type) {
    case "ink":
      return "Ink";
    case "polygon":
      return "Polygon";
    case "square":
      return "Square";
    case "circle":
      return "Circle";
    case "line":
      return "Line";
    case "text":
      return "FreeText";
    case "highlight":
      return "Highlight";
  }
}

async function enforceOutputAllocationLimit(pdfDoc: PDFDocument): Promise<number> {
  // pdf-lib's pinned uncompressed writer computes its exact output buffer size
  // before allocating. Run the same computation first so an oversized save is
  // rejected without allocating the buffer.
  const writer = PDFWriter.forContext(
    pdfDoc.context,
    PDF_SAVE_OPTIONS.objectsPerTick,
  ) as unknown as {
    computeBufferSize: () => Promise<{ size: number }>;
  };
  const { size } = await writer.computeBufferSize();
  if (size > PDF_EXPORT_LIMITS.maxOutputBytes) {
    throw new PdfExportError("The exported PDF is too large to download safely.");
  }
  return size;
}

/**
 * Bake normalized annotations into `pdfBytes`. `annotationsByPage` is keyed
 * by 1-indexed page number.
 */
export async function bakeAnnotationsIntoPdf(
  pdfBytes: Uint8Array | ArrayBuffer,
  annotationsByPage: ExportAnnotationsByPage,
  options: BakeOptions = {},
): Promise<Uint8Array | BakeResult> {
  if (!pdfBytes) throw new Error("bakeAnnotationsIntoPdf requires pdfBytes");
  if (!annotationsByPage || typeof annotationsByPage !== "object") {
    throw new Error("bakeAnnotationsIntoPdf requires annotationsByPage");
  }

  const sourceByteLength = pdfBytes.byteLength;
  if (sourceByteLength > PDF_EXPORT_LIMITS.maxSourceBytes) {
    throw new PdfExportError("The source PDF is too large to export safely.");
  }
  const allAnnotations = Object.values(annotationsByPage).flat();
  const textAnnotations = allAnnotations.filter(annotation => annotation.type === "text");
  const importedEdits = options.importedEdits ?? [];
  if (!Array.isArray(importedEdits)) {
    throw new PdfExportError("The imported PDF edit snapshot is invalid.");
  }
  if (
    allAnnotations.length + importedEdits.length >
    PDF_EXPORT_LIMITS.maxAnnotations
  ) {
    throw new PdfExportError(
      `This PDF has more than ${PDF_EXPORT_LIMITS.maxAnnotations} annotation records and is too large to export safely.`,
    );
  }
  const totalPoints = allAnnotations.reduce((sum, annotation) => sum + pointCount(annotation), 0);
  if (
    allAnnotations.length * PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION + (textAnnotations.length ? 48 : 0) >
    PDF_EXPORT_LIMITS.maxGeneratedObjects
  ) {
    throw new PdfExportError("The export would create too many PDF objects.");
  }
  if (totalPoints > PDF_EXPORT_LIMITS.maxPoints) {
    throw new PdfExportError("The export contains too many annotation points.");
  }
  await enforcePdfSourceStructureLimits(
    pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes),
  );
  throwIfPdfExportAborted(options.signal);

  const pdfDoc = await loadPdfDocument(pdfBytes);
  throwIfPdfExportAborted(options.signal);
  const pageCount = pdfDoc.getPageCount();
  if (pageCount < 1) {
    throw new PdfExportError("The source PDF does not contain any pages.");
  }
  if (pageCount > PDF_EXPORT_LIMITS.maxPages) {
    throw new PdfExportError(
      `PDFs with more than ${PDF_EXPORT_LIMITS.maxPages} pages cannot be exported safely.`,
    );
  }
  // Scan every page before any mutation. PDFs with excessive native /Annots
  // are rejected even when the saved-annotation snapshot is empty or touches
  // only a different page.
  enforceSourceNativeAnnotationLimit(pdfDoc);
  const audit: BakeAudit = {
    totalConsidered: 0,
    written: 0,
    removed: 0,
    updated: 0,
    bySubtype: {},
  };
  const importedAudit = applyImportedPdfAnnotationEdits(
    pdfDoc,
    importedEdits,
  );
  audit.removed += importedAudit.removed;
  audit.updated += importedAudit.updated;
  // Preserve ordinary source-native annotations. Only a saved annotation's
  // exact deterministic /NM is replaced immediately before its rewrite.
  const textFonts = textAnnotations.length ? await embedFlattenFonts(pdfDoc, textAnnotations.map(annotation => ({ text: annotation.value, fontSize: annotation.fontSizePx }))) : undefined;
  throwIfPdfExportAborted(options.signal);
  for (const [pageKey, annotations] of Object.entries(annotationsByPage)) {
    const pageIndex = Number.parseInt(pageKey, 10) - 1;
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
      throw new PdfExportError("An annotation points to a page missing from the source PDF.");
    }
    const page = pdfDoc.getPage(pageIndex);
    const media = pageBoxSize(page);
    const rotation = pageRotation(page);
    const annots = ensureAnnotsArray(pdfDoc, page);
    audit.removed += removeNativePdfAnnotationsByExactNames(
      pdfDoc,
      annots,
      new Set(annotations.map((annotation) => annotation.id)),
    );
    const context: AdapterContext = {
      pdfDoc,
      page,
      media,
      rotation,
      userUnit: pageUserUnit(page),
      textFonts,
    };

    for (const annotation of annotations) {
      throwIfPdfExportAborted(options.signal);
      audit.totalConsidered += 1;
      try {
        if (!writeAndAttach(annotation, context)) {
          throw new PdfExportError("An annotation has unsupported PDF geometry.");
        }
      } catch (err) {
        if (err instanceof PdfExportError) throw err;
        throw new PdfExportError("An annotation could not be written to the PDF.");
      }
      audit.written += 1;
      const subtype = subtypeOf(annotation);
      audit.bySubtype[subtype] = (audit.bySubtype[subtype] ?? 0) + 1;
    }
  }

  if (options.pageOrder?.length || options.pageLayout?.length) {
    const excluded = new Set<number>();
    const seen = new Set<number>();
    for(const page of options.pageLayout ?? []) {
      if(!Number.isInteger(page.pageIndex) || page.pageIndex<0 || page.pageIndex>=pageCount || seen.has(page.pageIndex) || Object.keys(page).some(key=>key!=="pageIndex"&&key!=="hidden") || (page.hidden!==undefined&&page.hidden!==true)) throw new PdfExportError("Invalid saved page layout.");
      seen.add(page.pageIndex);if(page.hidden)excluded.add(page.pageIndex);
    }
    const order = completePageIndices(pageCount, options.pageOrder ?? []).filter(index=>!excluded.has(index));
    if(!order.length)throw new PdfExportError("This floor has no visible pages to export.");
    if (order.length !== pageCount || order.some((sourceIndex, displayIndex) => sourceIndex !== displayIndex)) {
      const originalPages = pdfDoc.getPages();
      for (let index = pageCount - 1; index >= 0; index -= 1) pdfDoc.removePage(index);
      // Reuse page objects: native destinations, widgets and annotation page refs
      // keep their identities instead of being copied into a different document.
      for (const sourceIndex of order) pdfDoc.addPage(originalPages[sourceIndex]);
    }
  }
  throwIfPdfExportAborted(options.signal);
  // Nothing in this export lane queues embeddable fonts/images, but flushing
  // keeps the size preflight exact if that changes. Default-page insertion and
  // field appearance updates stay disabled so save cannot add objects after it.
  await pdfDoc.flush();
  const expectedOutputSize = await enforceOutputAllocationLimit(pdfDoc);
  const expectedIndirectObjectCount = pdfDoc.context.enumerateIndirectObjects().length;
  throwIfPdfExportAborted(options.signal);
  const bytes = await pdfDoc.save(PDF_SAVE_OPTIONS);
  throwIfPdfExportAborted(options.signal);
  if (
    pdfDoc.context.enumerateIndirectObjects().length !== expectedIndirectObjectCount ||
    bytes.byteLength !== expectedOutputSize
  ) {
    throw new PdfExportError("The PDF changed after its output size was checked.");
  }
  if (bytes.byteLength > PDF_EXPORT_LIMITS.maxOutputBytes) {
    throw new PdfExportError("The exported PDF is too large to download safely.");
  }
  if (options.returnAudit) return { bytes, audit };
  return bytes;
}

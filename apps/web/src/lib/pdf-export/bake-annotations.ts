// Source PDF bytes + normalized annotations → new bytes with native annotation
// objects. Exact deterministic /NM matches are replaced; unrelated source
// annotations remain untouched.
//
// Server- or browser-runnable: pdf-lib is isomorphic and this module imports
// nothing Node-specific.

import { isAddedPageIndex } from "@/lib/page-order";
import { fromCanonical } from "@walkthrough/shared";
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, PDFStream, PDFWriter } from "pdf-lib";
import type { PDFDocument, PDFObject, PDFPage } from "pdf-lib";
import { imageBytes } from "@/lib/inserted-image";
import { textMarkupSubtype } from "@/lib/text-markup";
import { writeAndAttach, type AdapterContext } from "./adapters";
import {
  displayedPageBox,
  displaySizeForPage,
  normalizePageRotation,
  type MediaBoxSize,
  type PageRotation,
  type PctPoint,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportAnnotationsByPage,
} from "./export-annotation";
import { pdfDate } from "./mark-made";
import { createNodeLabelLayout } from "./node-label-layout";
import { stripSourceMarks } from "./strip-source-marks";
import { appendNodeNotes, type NodeKeyEntry, type NodeReportNote } from "./node-notes-appendix";
import { removeNativePdfAnnotationsByExactNames } from "./native-annotation-dedupe";
import { PdfExportError, UnsupportedPdfExportError, throwIfPdfExportAborted } from "./errors";
import {
  PDF_EXPORT_LIMITS,
} from "./limits";
import { applyImportedPdfAnnotationEdits } from "./imported-edit-bake";
import { sanitizeUnappliedRedactionsForExport } from "@/vendor/survey-viewer/src/utils/pdfRedactionSafety.js";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import {
  appendAddedExportPages,
  applyExportPageLayout,
  applyExportPageRotations,
  exportPageIndex,
  placeImportedEditsOnCopies,
  resolveExportPageLayout,
  resolveExportPageRotations,
  type ExportPageLayout,
} from "./page-layout-export";
import type { FormValueRow } from "@/lib/form-values";

export type BakeAudit = {
  totalConsidered: number;
  written: number;
  removed: number;
  updated: number;
  bySubtype: Record<string, number>;
};

export type BakeOptions = {
  importedEdits?: readonly ConfirmedImportedPdfAnnotationEdit[];
  /** Return { bytes, audit } instead of just bytes. */
  returnAudit?: boolean;
  signal?: AbortSignal;
  /** Page order and deleted pages to apply (lib/page-order.ts). */
  pageLayout?: ExportPageLayout;
  /** The walk's own note (the Notes panel), printed before the Node notes (KAL-960). */
  walkNote?: string;
  /** What was typed into the PDF's own form fields. */
  formValues?: readonly FormValueRow[];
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
        "This PDF is locked against changes, so marks can’t be written into it.",
      );
    }
    throw new PdfExportError("The source PDF is malformed or unsupported.");
  }
}

// pdf-lib writes every registered object, including detached annotations.
// Follow the trailer after all edits and embeds so a removed comment's text
// and appearance leave the file, but fonts or images still in use survive.
function dropDetachedObjects({ context }: PDFDocument) {
  const pending: (PDFObject | undefined)[] = Object.values(context.trailerInfo);
  const reached = new Set<PDFRef>();
  while (pending.length) {
    const object = pending.pop();
    if (object instanceof PDFRef) {
      if (reached.has(object)) continue;
      reached.add(object);
      pending.push(context.lookup(object));
    } else if (object instanceof PDFStream) {
      pending.push(object.dict);
    } else if (object instanceof PDFDict) {
      for (const [, value] of object.entries()) pending.push(value);
    } else if (object instanceof PDFArray) {
      for (const value of object.asArray()) pending.push(value);
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!reached.has(ref)) context.delete(ref);
  }
}

function pointCount(annotation: ExportAnnotation): number {
  if (annotation.type === "ink") return annotation.paths.reduce((sum, path) => sum + path.length, 0);
  if (annotation.type === "polygon") return annotation.rings.reduce((sum, ring) => sum + ring.length, 0);
  if (annotation.type === "line") return 2;
  if (annotation.type === "measure-label") return annotation.points.length;
  if (annotation.type === "highlight") return 4 * (annotation.bands?.length || 1);
  return 4;
}

export function pageBoxSize(page: PDFPage): MediaBoxSize {
  // pdf-lib exposes the raw boxes separately. pdf.js renders their positive
  // intersection and falls back to MediaBox for an empty intersection.
  return displayedPageBox(page.getMediaBox(), page.getCropBox());
}

export function pageRotation(page: PDFPage): PageRotation {
  // pdf-lib's getRotation() returns a { angle } degrees object.
  const angle = page.getRotation()?.angle ?? 0;
  return normalizePageRotation(angle);
}

/**
 * A Node is saved on the page before its /Rotate (pin-coords.ts); a drawn mark
 * is saved on the page as it shows. The writers below take the page as it
 * shows, so Nodes are turned first.
 */
function nodesAsShown(
  annotations: readonly ExportAnnotation[],
  rotation: PageRotation,
): readonly ExportAnnotation[] {
  if (rotation === 0) return annotations;
  const shown = ({ xPct, yPct }: PctPoint): PctPoint => {
    const at = fromCanonical({
      coord: { pageIndex: 0, xPct, yPct },
      pageRect: { width: 1, height: 1 },
      rotation,
    });
    return { xPct: at.pxX, yPct: at.pxY };
  };
  return annotations.map((annotation) => {
    if (annotation.type === "circle" && annotation.pinMarker) {
      const { pinMarker } = annotation;
      return { ...annotation, pinMarker: { ...pinMarker, center: shown(pinMarker.center) } };
    }
    if (annotation.type === "text" && annotation.nodeLabel) {
      const { nodeLabel } = annotation;
      return { ...annotation, nodeLabel: { ...nodeLabel, anchor: shown(nodeLabel.anchor) } };
    }
    return annotation;
  });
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
    case "counter":
      return "Circle";
    case "line":
    case "dimension":
      return "Line";
    case "text":
    case "stamp":
    case "measure-label":
      return "FreeText";
    case "highlight":
      return textMarkupSubtype(annotation.markupKind);
    case "image":
      return "Stamp";
    case "link":
      return "Link";
  }
}

/** Embeds each picture once, before any page changes; keyed by annotation id. */
async function embedImages(
  pdfDoc: PDFDocument,
  annotations: readonly ExportAnnotation[],
): Promise<Map<string, PDFRef>> {
  const refs = new Map<string, PDFRef>();
  for (const annotation of annotations) {
    if (annotation.type === "circle") {
      // A Category's picture goes in once, for all its Nodes. A bad one leaves them their letters.
      const src = annotation.pinMarker?.look.picture?.src;
      const icon = src && !refs.has(src) ? imageBytes(src) : null;
      if (src && icon) {
        const embedded = await (icon.kind === "png" ? pdfDoc.embedPng(icon.bytes) : pdfDoc.embedJpg(icon.bytes)).catch(() => null);
        if (embedded) refs.set(src, embedded.ref);
      }
      continue;
    }
    if (annotation.type !== "image") continue;
    const picture = imageBytes(annotation.src);
    if (!picture) throw new UnsupportedPdfExportError("An image annotation could not be read.");
    try {
      const embedded =
        picture.kind === "png" ? await pdfDoc.embedPng(picture.bytes) : await pdfDoc.embedJpg(picture.bytes);
      refs.set(annotation.id, embedded.ref);
    } catch {
      throw new UnsupportedPdfExportError("An image annotation could not be read.");
    }
  }
  return refs;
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
  if (totalPoints > PDF_EXPORT_LIMITS.maxPoints) {
    throw new PdfExportError("The export contains too many annotation points.");
  }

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
  // First, so a copied page carries the filled-in fields too.
  if (options.formValues?.length) {
    (await import("./form-values-export")).writeFormValues(pdfDoc, options.formValues);
  }
  // A place another app marked for redaction goes out as Survey's red outline:
  // its own black box would hide words that the file still holds.
  sanitizeUnappliedRedactionsForExport(pdfDoc);
  const images = await embedImages(pdfDoc, allAnnotations);
  throwIfPdfExportAborted(options.signal);
  const pageLayout = resolveExportPageLayout(options.pageLayout, pageCount);
  const keptPages = pageLayout ? new Set(pageLayout) : null;
  // Added pages (blank pages and copies) go on the end first, so their marks
  // have a page to land on; the layout then moves them into place.
  const addedPages = await appendAddedExportPages(pdfDoc, options.pageLayout, pageLayout);
  const audit: BakeAudit = {
    totalConsidered: 0,
    written: 0,
    removed: 0,
    updated: 0,
    bySubtype: {},
  };
  if (options.pageLayout?.plain || options.pageLayout?.noFileMarks) audit.removed += stripSourceMarks(pdfDoc);
  const importedAudit = applyImportedPdfAnnotationEdits(
    pdfDoc,
    placeImportedEditsOnCopies(pdfDoc, importedEdits, addedPages),
  );
  audit.removed += importedAudit.removed;
  audit.updated += importedAudit.updated;
  // Preserve ordinary source-native annotations. Only a saved annotation's
  // exact deterministic /NM is replaced immediately before its rewrite.
  const writtenAt = pdfDate(new Date());
  const nodeNotes: NodeReportNote[] = [];
  const nodeKey: NodeKeyEntry[] = [];
  for (const [pageKey, savedAnnotations] of Object.entries(annotationsByPage)) {
    const pageIndex = Number.parseInt(pageKey, 10) - 1;
    const added = isAddedPageIndex(pageIndex);
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || (!added && pageIndex >= pageCount)) {
      throw new PdfExportError("An annotation points to a page missing from the source PDF.");
    }
    // Marks on a deleted page leave with it.
    if (keptPages && !keptPages.has(pageIndex)) continue;
    if (added && !addedPages.has(pageIndex)) continue;
    const page = pdfDoc.getPage(exportPageIndex(pageIndex, addedPages));
    const media = pageBoxSize(page);
    const rotation = pageRotation(page);
    const annotations = nodesAsShown(savedAnnotations, rotation);
    const annots = ensureAnnotsArray(pdfDoc, page);
    audit.removed += removeNativePdfAnnotationsByExactNames(
      pdfDoc,
      annots,
      new Set(annotations.map((annotation) => annotation.id)),
    );
    const pinAnchors = annotations.flatMap((annotation) =>
      annotation.type === "circle" && annotation.pinMarker ? [annotation.pinMarker.center] : [],
    );
    const placeNodeLabel = pinAnchors.length
      ? createNodeLabelLayout(displaySizeForPage(media, rotation), pinAnchors)
      : undefined;
    const context: AdapterContext = {
      pdfDoc,
      page,
      media,
      rotation,
      userUnit: pageUserUnit(page),
      images,
      linkPage: (index) => {
        const kept = !keptPages || keptPages.has(index);
        const inFile = isAddedPageIndex(index) ? addedPages.has(index) : index >= 0 && index < pageCount;
        if (!kept || !inFile) return null;
        const opened = pdfDoc.getPage(exportPageIndex(index, addedPages));
        return { page: opened, media: pageBoxSize(opened), rotation: pageRotation(opened) };
      },
      walkPageNumber: (floorId, index) => options.pageLayout?.walkPages?.[`${floorId}:${index}`] ?? null,
      writtenAt,
      placeNodeLabel,
      solidHighlights: new Map(),
      listNodeLabel: (label) => nodeKey.push({ label, planPage: page }),
    };

    for (const annotation of annotations) {
      throwIfPdfExportAborted(options.signal);
      audit.totalConsidered += 1;
      try {
        if (!writeAndAttach(annotation, context)) {
          // A shape too small for one hatch line simply has none.
          if (annotation.type === "ink" && annotation.hatch) continue;
          throw new PdfExportError("An annotation has unsupported PDF geometry.");
        }
      } catch (err) {
        if (err instanceof PdfExportError) throw err;
        throw new PdfExportError("An annotation could not be written to the PDF.");
      }
      if (annotation.type === "text" && annotation.nodeLabel?.note) {
        nodeNotes.push({ ...annotation.nodeLabel.note, planPage: page });
      }
      audit.written += 1;
      const subtype = subtypeOf(annotation);
      audit.bySubtype[subtype] = (audit.bySubtype[subtype] ?? 0) + 1;
    }
  }

  const rotations = resolveExportPageRotations(options.pageLayout, pageCount);
  applyExportPageRotations(
    pdfDoc,
    new Map(
      [...rotations]
        .filter(([index]) => !isAddedPageIndex(index) || addedPages.has(index))
        .map(([index, rotation]) => [exportPageIndex(index, addedPages), rotation]),
    ),
  );
  if (pageLayout) {
    applyExportPageLayout(
      pdfDoc,
      pageLayout.map((index) => exportPageIndex(index, addedPages)),
    );
  }
  throwIfPdfExportAborted(options.signal);
  await appendNodeNotes(pdfDoc, nodeNotes, options.signal, options.walkNote, nodeKey, options.pageLayout?.numbers);
  // Pictures (Images on a page) are queued embeds: flushing writes them now so
  // the size preflight below is exact. Default-page insertion and
  // field appearance updates stay disabled so save cannot add objects after it.
  await pdfDoc.flush();
  if (audit.removed > 0) dropDetachedObjects(pdfDoc);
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

// Top-level bake: source PDF bytes + normalized annotations → new PDF bytes
// with real native annotation objects. Modeled on Survey's
// pdfNativeExport/index.js bake pipeline (adapter dispatch, per-page /Annots,
// audit tally) but adds:
//   - /Rotate compensation via coordinate-space (audit gap finding 4)
//   - imported-annotation edit dedupe: remove-then-(optionally)-rewrite of
//     native annots whose Walkthrough copy was edited or tombstoned.
//
// Server- or browser-runnable: pdf-lib is isomorphic and this module imports
// nothing Node-specific.

import { PDFName } from "pdf-lib";
import type { PDFArray, PDFDocument, PDFPage } from "pdf-lib";
import { writeAndAttach, type AdapterContext } from "./adapters";
import {
  normalizePageRotation,
  type MediaBoxSize,
  type PageRotation,
} from "./coordinate-space";
import type {
  ExportAnnotation,
  ExportAnnotationsByPage,
} from "./export-annotation";
import { removeMatchingNativePdfAnnotation } from "./native-annotation-dedupe";

/** Native annotation removals keyed by 1-indexed page (edits + tombstones). */
export type RemovalsByPage = Record<number, string[]>;

export type BakeAuditReason = string;

export type BakeAudit = {
  totalConsidered: number;
  written: number;
  skipped: number;
  removed: number;
  bySubtype: Record<string, number>;
  droppedByReason: Record<BakeAuditReason, number>;
};

export type BakeOptions = {
  /** Native annotations to drop before writing (imported-edit dedupe). */
  removalsByPage?: RemovalsByPage;
  /** Return { bytes, audit } instead of just bytes. */
  returnAudit?: boolean;
};

export type BakeResult = { bytes: Uint8Array; audit: BakeAudit };

// Loaded lazily so the ~500KB pdf-lib bundle stays out of the initial viewer
// chunk; export is a user-initiated, rare action.
async function loadPdfDocument(
  pdfBytes: Uint8Array | ArrayBuffer,
): Promise<PDFDocument> {
  const { PDFDocument } = await import("pdf-lib");
  return PDFDocument.load(pdfBytes, { ignoreEncryption: true });
}

function pageBoxSize(page: PDFPage): MediaBoxSize {
  // pdf.js renders — and the user draws — against the CropBox (intersected with
  // the MediaBox), i.e. `page.view`. pdf-lib's getCropBox() returns that box's
  // origin AND size (falling back to the MediaBox when there is no CropBox), so
  // annotations on cropped pages, or pages whose MediaBox origin is non-zero,
  // stay pinned to the drawing. getSize() would drop the box origin.
  const box = page.getCropBox();
  return {
    widthPt: box.width,
    heightPt: box.height,
    xPt: box.x,
    yPt: box.y,
  };
}

function pageRotation(page: PDFPage): PageRotation {
  // pdf-lib's getRotation() returns a { angle } degrees object.
  const angle = page.getRotation()?.angle ?? 0;
  return normalizePageRotation(angle);
}

function ensureAnnotsArray(pdfDoc: PDFDocument, page: PDFPage): PDFArray {
  let annots = page.node.lookup(PDFName.of("Annots"));
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    page.node.set(PDFName.of("Annots"), annots);
  }
  return annots as PDFArray;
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
    case "highlight":
      return "Highlight";
  }
}

/**
 * Bake normalized annotations into `pdfBytes`. `annotationsByPage` and
 * `removalsByPage` are keyed by 1-indexed page number.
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

  const pdfDoc = await loadPdfDocument(pdfBytes);
  const pageCount = pdfDoc.getPageCount();
  const audit: BakeAudit = {
    totalConsidered: 0,
    written: 0,
    skipped: 0,
    removed: 0,
    bySubtype: {},
    droppedByReason: {},
  };
  const recordDrop = (reason: BakeAuditReason) => {
    audit.skipped += 1;
    audit.droppedByReason[reason] = (audit.droppedByReason[reason] ?? 0) + 1;
  };

  // 1) Removals (imported-annotation edits + tombstones) run first, so an
  //    edited annotation's stale native copy is gone before its rewrite lands.
  const removalsByPage = options.removalsByPage ?? {};
  for (const [pageKey, ids] of Object.entries(removalsByPage)) {
    const pageIndex = Number.parseInt(pageKey, 10) - 1;
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
      continue;
    }
    const page = pdfDoc.getPage(pageIndex);
    const annots = page.node.lookup(PDFName.of("Annots")) as PDFArray | undefined;
    if (!annots) continue;
    for (const id of ids) {
      audit.removed += removeMatchingNativePdfAnnotation(pdfDoc, annots, id);
    }
  }

  // 2) Write the normalized annotations page by page.
  for (const [pageKey, annotations] of Object.entries(annotationsByPage)) {
    const pageIndex = Number.parseInt(pageKey, 10) - 1;
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
      for (let i = 0; i < annotations.length; i += 1) {
        recordDrop("missing-pdf-page");
      }
      continue;
    }
    const page = pdfDoc.getPage(pageIndex);
    const media = pageBoxSize(page);
    const rotation = pageRotation(page);
    ensureAnnotsArray(pdfDoc, page);
    const context: AdapterContext = { pdfDoc, page, media, rotation };

    for (const annotation of annotations) {
      audit.totalConsidered += 1;
      let ok = false;
      try {
        ok = writeAndAttach(annotation, context);
      } catch (err) {
        recordDrop(
          `adapter-threw:${err instanceof Error ? err.message : "unknown"}`,
        );
        continue;
      }
      if (!ok) {
        recordDrop("adapter-returned-null");
        continue;
      }
      audit.written += 1;
      const subtype = subtypeOf(annotation);
      audit.bySubtype[subtype] = (audit.bySubtype[subtype] ?? 0) + 1;
    }
  }

  const bytes = await pdfDoc.save();
  if (options.returnAudit) return { bytes, audit };
  return bytes;
}

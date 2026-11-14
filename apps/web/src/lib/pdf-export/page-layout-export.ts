import { PDFArray, PDFDict, PDFName, PDFRef, degrees } from "pdf-lib";
import type { PDFDocument } from "pdf-lib";
import {
  addedBlankPages,
  floorExportPageLayout,
  isAddedPageIndex,
  pageRotations,
  type PageOrderReference,
} from "@/lib/page-order";
import { PdfExportError } from "./errors";

/** The page order to apply to one floor's file while exporting it. */
export type ExportPageLayout = {
  floorId: string;
  assetId: string;
  order: readonly PageOrderReference[];
};

/** Source pages (0-based) in output order, or null to keep the file as it is. */
export function resolveExportPageLayout(
  layout: ExportPageLayout | undefined,
  pageCount: number,
): number[] | null {
  if (!layout) return null;
  const pages = floorExportPageLayout(layout.floorId, layout.assetId, pageCount, layout.order);
  if (pages.length === 0) {
    throw new PdfExportError("Every page of this file is deleted, so there is nothing to export.");
  }
  const unchanged = pages.length === pageCount && pages.every((page, index) => page === index);
  return unchanged ? null : pages;
}

/** Source pages (0-based) the salesperson turned, with the clockwise turn. */
export function resolveExportPageRotations(
  layout: ExportPageLayout | undefined,
  pageCount: number,
): Map<number, number> {
  if (!layout) return new Map();
  const pages = Array.from({ length: pageCount }, (_, pageIndex) => ({
    floorId: layout.floorId,
    assetId: layout.assetId,
    pageIndex,
  }));
  const all = [...pages, ...addedBlankPages(layout.floorId, layout.assetId, layout.order)];
  const turned = pageRotations(all, layout.order);
  return new Map(
    all.flatMap((page) => {
      const rotation = turned[`${page.floorId}:${page.pageIndex}`];
      return rotation ? [[page.pageIndex, rotation] as const] : [];
    }),
  );
}

/**
 * Adds the blank pages the layout shows to the end of the file, each the size
 * its source page shows at, and returns where each one landed. Deleted blank
 * pages are not added.
 */
export function appendBlankExportPages(
  pdfDoc: PDFDocument,
  layout: ExportPageLayout | undefined,
  shown: readonly number[] | null,
): Map<number, number> {
  const placed = new Map<number, number>();
  if (!layout || !shown) return placed;
  const visible = new Set(shown);
  const pages = pdfDoc.getPages();
  for (const blank of addedBlankPages(layout.floorId, layout.assetId, layout.order)) {
    if (!visible.has(blank.pageIndex)) continue;
    const source = pages[blank.sourcePageIndex];
    if (!source) throw new PdfExportError("A blank page takes its size from a page missing from the PDF.");
    const { width, height } = source.getSize();
    const turned = source.getRotation().angle % 180 !== 0;
    pdfDoc.addPage(turned ? [height, width] : [width, height]);
    placed.set(blank.pageIndex, pdfDoc.getPageCount() - 1);
  }
  return placed;
}

/** A layout or rotation index in the file after blank pages were added. */
export function exportPageIndex(index: number, placed: ReadonlyMap<number, number>) {
  if (!isAddedPageIndex(index)) return index;
  const at = placed.get(index);
  if (at === undefined) throw new PdfExportError("The page order points to a blank page that was not added.");
  return at;
}

/**
 * Adds the view turn to each page's own /Rotate, so the file opens the way
 * the page shows in Walkthru. Marks are written in page space before this,
 * so they turn with the page.
 */
export function applyExportPageRotations(pdfDoc: PDFDocument, rotations: ReadonlyMap<number, number>) {
  const pages = pdfDoc.getPages();
  for (const [index, rotation] of rotations) {
    const page = pages[index];
    if (!page) throw new PdfExportError("The page order points to a page missing from the PDF.");
    const current = page.getRotation().angle;
    page.setRotation(degrees((((current + rotation) % 360) + 360) % 360));
  }
}

function refsIn(value: unknown): PDFRef[] {
  if (value instanceof PDFRef) return [value];
  if (value instanceof PDFArray) return value.asArray().flatMap(refsIn);
  return [];
}

/**
 * Puts the pages in display order and drops deleted ones. A dropped page's
 * own objects (the page, its content streams, its marks and their drawings)
 * are removed too, so a deleted page's content does not ride along unseen in
 * the file. Fonts and images other pages may share are kept.
 */
export function applyExportPageLayout(pdfDoc: PDFDocument, layout: readonly number[]) {
  const pages = pdfDoc.getPages();
  const keep = new Set(layout);
  const kept = layout.map((index) => {
    const page = pages[index];
    if (!page) throw new PdfExportError("The page order points to a page missing from the PDF.");
    return page;
  });
  const dropped = pages.filter((_, index) => !keep.has(index));

  for (let index = pages.length - 1; index >= 0; index -= 1) pdfDoc.removePage(index);
  kept.forEach((page, index) => pdfDoc.insertPage(index, page));

  const ownedBy = (page: (typeof pages)[number]) => {
    const refs = [page.ref, ...refsIn(page.node.get(PDFName.of("Contents")))];
    const annots = page.node.get(PDFName.of("Annots"));
    const annotRefs = refsIn(annots);
    const annotsArray = annots instanceof PDFRef ? pdfDoc.context.lookup(annots) : annots;
    if (annots instanceof PDFRef) refs.push(annots);
    for (const ref of [...annotRefs, ...refsIn(annotsArray)]) {
      refs.push(ref);
      const annot = pdfDoc.context.lookup(ref);
      if (!(annot instanceof PDFDict)) continue;
      const popup = annot.get(PDFName.of("Popup"));
      refs.push(...refsIn(popup));
      const ap = annot.lookup(PDFName.of("AP"));
      if (ap instanceof PDFDict) {
        for (const key of ["N", "D", "R"]) refs.push(...refsIn(ap.get(PDFName.of(key))));
      }
    }
    return refs;
  };
  const keptRefs = new Set(kept.flatMap(ownedBy).map((ref) => ref.toString()));
  for (const page of dropped) {
    for (const ref of ownedBy(page)) {
      if (!keptRefs.has(ref.toString())) pdfDoc.context.delete(ref);
    }
  }
}

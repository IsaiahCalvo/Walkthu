import { LineCapStyle, PDFArray, PDFDict, PDFName, PDFRef, degrees, rgb } from "pdf-lib";
import type { PDFDocument, PDFPage } from "pdf-lib";
import { clearCutPages, dropPointersToCutPages } from "@/vendor/survey-viewer/src/utils/pdfCutPages.js";
import { drawPaperOnPdfPage, pagePaperMarks } from "@/vendor/survey-viewer/src/utils/blankPagePaper.js";
import { keepLayers, noteLayers } from "@/vendor/survey-look/pdfOwnPictures.js";
import {
  addedPages,
  blankPageSizePt,
  floorExportPageLayout,
  isAddedPageIndex,
  pageRotations,
  type PageOrderReference,
} from "@/lib/page-order";
import { PdfExportError } from "./errors";
import { shownPageBox } from "./upright-boxes";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";

/** The page order to apply to one floor's file while exporting it. */
export type ExportPageLayout = {
  floorId: string;
  assetId: string;
  order: readonly PageOrderReference[];
  /** Only these of the plan's own pages (1-based, in shown order); missing is every page. */
  pages?: readonly number[];
  /** When this plan is one part of a walk's file: each written page's number in that file. */
  numbers?: readonly number[];
  /** And the number of every page in that file, by "floorId:pageIndex", for links between plans. */
  walkPages?: Readonly<Record<string, number>>;
  /** No marks at all, not even the ones the PDF came with. */
  plain?: boolean;
  /** The marks the PDF came with stay out: their layer is hidden. */
  noFileMarks?: boolean;
};

/** Source pages (0-based) in output order, or null to keep the file as it is. */
export function resolveExportPageLayout(
  layout: ExportPageLayout | undefined,
  pageCount: number,
): number[] | null {
  if (!layout) return null;
  const shown = floorExportPageLayout(layout.floorId, layout.assetId, pageCount, layout.order);
  if (shown.length === 0) {
    throw new PdfExportError("Every page of this file is deleted, so there is nothing to export.");
  }
  const picked = layout.pages ? new Set(layout.pages) : null;
  const pages = picked ? shown.filter((_, index) => picked.has(index + 1)) : shown;
  if (pages.length === 0) throw new PdfExportError("None of the pages you picked are in this PDF.");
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
  const all = [...pages, ...addedPages(layout.floorId, layout.assetId, layout.order)];
  const turned = pageRotations(all, layout.order);
  return new Map(
    all.flatMap((page) => {
      const rotation = turned[`${page.floorId}:${page.pageIndex}`];
      return rotation ? [[page.pageIndex, rotation] as const] : [];
    }),
  );
}

const LAYER_PARTS = { PDFArray, PDFDict, PDFName };

/** Where each added page landed, and which file page a copy was copied from. */
export type PlacedExportPages = Map<number, { at: number; copyOf?: number }>;

/** A Template page's lines, as its page shows them. */
export function drawPagePaper(page: PDFPage, paper: string | undefined) {
  if (paper) drawPaperOnPdfPage(page, pagePaperMarks(paper, page.getSize()), { rgb, LineCapStyle });
}

/**
 * Adds the added pages the layout shows to the end of the file and returns
 * where each one landed. A blank page is empty and sized like the page its
 * source shows at; a copy is a full copy of its source page, drawing and the
 * file's own marks included. Deleted added pages are not added. Run this
 * before imported edits change the source pages, so copies start from the
 * page as the file has it, the same way Walkthru shows them.
 */
export async function appendAddedExportPages(
  pdfDoc: PDFDocument,
  layout: ExportPageLayout | undefined,
  shown: readonly number[] | null,
): Promise<PlacedExportPages> {
  const placed: PlacedExportPages = new Map();
  if (!layout || !shown) return placed;
  const visible = new Set(shown);
  const pages = pdfDoc.getPages();
  for (const added of addedPages(layout.floorId, layout.assetId, layout.order)) {
    if (!visible.has(added.pageIndex)) continue;
    const source = pages[added.sourcePageIndex];
    if (!source) throw new PdfExportError("An added page points to a page missing from the PDF.");
    if (added.blank) {
      const picked = blankPageSizePt(added);
      if (picked) {
        drawPagePaper(pdfDoc.addPage([picked.widthPt, picked.heightPt]), added.paper);
        placed.set(added.pageIndex, { at: pdfDoc.getPageCount() - 1 });
        continue;
      }
      const { widthPt: width, heightPt: height } = shownPageBox(source);
      const turned = source.getRotation().angle % 180 !== 0;
      drawPagePaper(pdfDoc.addPage(turned ? [height, width] : [width, height]), added.paper);
      placed.set(added.pageIndex, { at: pdfDoc.getPageCount() - 1 });
    } else {
      // The copy keeps the layers its maker switched off switched off.
      noteLayers(LAYER_PARTS, pdfDoc);
      const [copy] = await pdfDoc.copyPages(pdfDoc, [added.sourcePageIndex]);
      keepLayers(LAYER_PARTS, pdfDoc);
      pdfDoc.addPage(copy);
      placed.set(added.pageIndex, { at: pdfDoc.getPageCount() - 1, copyOf: added.sourcePageIndex });
    }
  }
  return placed;
}

const PDFJS_REF = /^([1-9]\d*)R(\d*)$/;

function annotRefs(page: ReturnType<PDFDocument["getPage"]>): unknown[] {
  const annots = page.node.lookup(PDFName.of("Annots"));
  return annots instanceof PDFArray ? annots.asArray() : [];
}

/**
 * Points each imported edit made on a copied page at the copy's own mark.
 * Copied marks keep their spot in the page's mark list, so the edit's source
 * mark is found on the source page and the mark at that spot on the copy is
 * the one it names. Edits on added pages that were not added are dropped.
 */
export function placeImportedEditsOnCopies(
  pdfDoc: PDFDocument,
  edits: readonly ConfirmedImportedPdfAnnotationEdit[],
  placed: PlacedExportPages,
): ConfirmedImportedPdfAnnotationEdit[] {
  return edits.flatMap((edit) => {
    if (!isAddedPageIndex(edit.pageIndex)) return [edit];
    const added = placed.get(edit.pageIndex);
    if (added && edit.copyOrigin) return [{ ...edit, pageIndex: added.at }];
    if (!added || added.copyOf === undefined) return [];
    const match = PDFJS_REF.exec(edit.copySourceId ?? edit.sourceId);
    const sourceRefs = annotRefs(pdfDoc.getPage(added.copyOf));
    const index = match
      ? sourceRefs.findIndex(
          (ref) =>
            ref instanceof PDFRef &&
            ref.objectNumber === Number(match[1]) &&
            ref.generationNumber === Number(match[2] || 0),
        )
      : -1;
    const copied = index >= 0 ? annotRefs(pdfDoc.getPage(added.at))[index] : undefined;
    if (!(copied instanceof PDFRef)) {
      if (edit.hidden) return [];
      throw new PdfExportError("An imported PDF edit no longer matches the source PDF.");
    }
    const sourceId = `${copied.objectNumber}R${copied.generationNumber ? copied.generationNumber : ""}`;
    return [{ ...edit, pageIndex: added.at, ...(edit.copySourceId ? { copySourceId: sourceId } : { sourceId }) }];
  });
}

/** A layout or rotation index in the file after added pages were added. */
export function exportPageIndex(index: number, placed: PlacedExportPages) {
  if (!isAddedPageIndex(index)) return index;
  const added = placed.get(index);
  if (added === undefined) throw new PdfExportError("The page order points to an added page that was not added.");
  return added.at;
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

  // Bookmarks, links and form fields of a dropped page go with it, as in Survey.
  const cut = dropPointersToCutPages(pdfDoc, kept);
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
  clearCutPages(pdfDoc, cut);
}

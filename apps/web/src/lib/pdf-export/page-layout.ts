import {
  PDFArray,
  PDFName,
  PDFNumber,
  PDFRef,
  degrees,
  type PDFDocument,
  type PDFPage,
} from "pdf-lib";
import { parsePageOrder, type PageOrderReference } from "../page-order";
import { displayedPageBox, normalizePageRotation } from "./coordinate-space";
import { blankPageSize } from "@/components/viewer/survey/utils/blankPageSize";
import { mirrorPdfPage } from "./mirror-page";
import { PDF_EXPORT_LIMITS } from "./limits";
import { PdfExportError } from "./errors";
export type ExportPageLayout = Omit<PageOrderReference, "floorId" | "assetId">;
const UUID = "11111111-1111-4111-8111-111111111111";
function annotationRef(value: unknown) {
  return value instanceof PDFRef
    ? `${value.objectNumber}R${value.generationNumber || ""}`
    : null;
}
export async function prepareExportPageLayout(
  doc: PDFDocument,
  layout: readonly ExportPageLayout[] = [],
) {
  if (
    layout.some(
      (page) =>
        !page ||
        Object.keys(page).some(
          (key) =>
            ![
              "pageIndex",
              "sourcePageIndex",
              "blank",
              "hidden",
              "rotation",
              "mirrorH",
              "mirrorV",
            ].includes(key),
        ),
    )
  )
    throw new PdfExportError("Invalid saved page layout.");
  if (layout.length && layout.every((page) => page.hidden))
    throw new PdfExportError("This floor has no visible pages to export.");
  const parsed = parsePageOrder(
    layout.map((page) => ({ ...page, floorId: UUID, assetId: UUID })),
  );
  if (!parsed) throw new PdfExportError("Invalid saved page layout.");
  const originalCount = doc.getPageCount(),
    pages = new Map<number, PDFPage>(
      doc.getPages().map((page, index) => [index, page]),
    ),
    indices = new Map<number, number>(
      doc.getPages().map((_, index) => [index, index]),
    ),
    annotationRefs = new Map<string, string>();
  const hiddenIndices = new Set(
    parsed.filter((page) => page.hidden).map((page) => page.pageIndex),
  );
  if (
    originalCount -
      [...hiddenIndices].filter((index) => index < originalCount).length +
      parsed.filter(
        (page) => page.sourcePageIndex !== undefined && !page.hidden,
      ).length >
    PDF_EXPORT_LIMITS.maxPages
  )
    throw new PdfExportError(
      "The document has too many visible pages to export safely.",
    );
  let nativeCount = doc
    .getPages()
    .reduce(
      (sum, page, index) =>
        sum +
        (hiddenIndices.has(index)
          ? 0
          : (page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)?.size() ??
            0)),
      0,
    );
  for (const entry of parsed) {
    if (entry.sourcePageIndex === undefined) {
      if (entry.pageIndex >= originalCount)
        throw new PdfExportError("Invalid saved page layout.");
      continue;
    }
    if (entry.sourcePageIndex >= originalCount)
      throw new PdfExportError("Invalid saved page source.");
    if (entry.hidden) continue;
    const source = doc.getPage(entry.sourcePageIndex);
    let page: PDFPage;
    if (!entry.blank) {
      nativeCount +=
        source.node.lookupMaybe(PDFName.of("Annots"), PDFArray)?.size() ?? 0;
      if (nativeCount > PDF_EXPORT_LIMITS.maxSourceNativeAnnotations)
        throw new PdfExportError(
          "The copied pages have too many native annotations to export safely.",
        );
    }
    if (entry.blank) {
      const box = displayedPageBox(source.getMediaBox(), source.getCropBox()),
        unit =
          source.node.context
            .lookupMaybe(
              source.node.getInheritableAttribute(PDFName.of("UserUnit")),
              PDFNumber,
            )
            ?.asNumber() ?? 1;
      const size = blankPageSize({
        width: box.widthPt * unit,
        height: box.heightPt * unit,
        rotation: source.getRotation().angle,
      });
      page = doc.addPage([size.width, size.height]);
    } else {
      const [copied] = await doc.copyPages(doc, [entry.sourcePageIndex]);
      page = doc.addPage(copied);
      const originals =
          source.node.lookupMaybe(PDFName.of("Annots"), PDFArray)?.asArray() ??
          [],
        clones =
          page.node.lookupMaybe(PDFName.of("Annots"), PDFArray)?.asArray() ??
          [];
      originals.forEach((ref, index) => {
        const before = annotationRef(ref),
          after = annotationRef(clones[index]);
        if (before && after)
          annotationRefs.set(`${entry.pageIndex}:${before}`, after);
      });
    }
    pages.set(entry.pageIndex, page);
    indices.set(entry.pageIndex, doc.getPageCount() - 1);
  }
  return {
    pages,
    indices,
    annotationRefs,
    finish(requested: readonly number[] = []) {
      const seen = new Set<number>(),
        ordered: number[] = [];
      for (const index of [
        ...(requested.length
          ? requested
          : parsed.map((page) => page.pageIndex)),
        ...pages.keys(),
      ])
        if (pages.has(index) && !seen.has(index)) {
          seen.add(index);
          ordered.push(index);
        }
      const hidden = new Set(
          parsed.filter((page) => page.hidden).map((page) => page.pageIndex),
        ),
        visible = ordered.filter((index) => !hidden.has(index));
      if (!visible.length)
        throw new PdfExportError("This floor has no visible pages to export.");
      for (const entry of parsed) {
        const page = pages.get(entry.pageIndex);
        if (!page) continue;
        if (entry.rotation) {
          page.setRotation(
            degrees(
              normalizePageRotation(page.getRotation().angle + entry.rotation),
            ),
          );
          for (const value of page.node
            .lookupMaybe(PDFName.of("Annots"), PDFArray)
            ?.asArray() ?? []) {
            const annotation = doc.context.lookup(value);
            if (
              annotation &&
              "lookupMaybe" in annotation &&
              "set" in annotation
            ) {
              const flags = (annotation as import("pdf-lib").PDFDict)
                .lookupMaybe(PDFName.of("F"), PDFNumber)
                ?.asNumber();
              if (flags !== undefined)
                (annotation as import("pdf-lib").PDFDict).set(
                  PDFName.of("F"),
                  PDFNumber.of(flags & ~16),
                );
            }
          }
        }
        mirrorPdfPage(
          doc,
          page,
          Boolean(entry.mirrorH),
          Boolean(entry.mirrorV),
        );
      }
      const current = doc.getPages();
      if (
        visible.length !== current.length ||
        visible.some(
          (index, position) => pages.get(index) !== current[position],
        )
      ) {
        for (let index = current.length - 1; index >= 0; index--)
          doc.removePage(index);
        for (const index of visible) doc.addPage(pages.get(index)!);
      }
    },
  };
}

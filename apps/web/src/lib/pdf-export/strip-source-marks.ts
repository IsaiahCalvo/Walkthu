import { PDFArray, PDFDict, PDFName } from "pdf-lib";
import type { PDFDocument } from "pdf-lib";

// Kept by Plain, as in Survey, and when the marks' layer is hidden: links still jump, and form fields are part of
// the drawing.
const PLAIN_KEEPS = new Set(["/Link", "/Widget"]);

/**
 * Plain: takes every mark the PDF came with off its pages (comments, ink,
 * shapes, stamps), and Survey's own hidden copy of its marks with them, or
 * opening the file in Survey would bring them back. Returns how many went.
 */
export function stripSourceMarks(pdfDoc: PDFDocument): number {
  let removed = 0;
  for (const page of pdfDoc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    const all = annots.asArray();
    const keep = all.filter((ref) => {
      const annot = pdfDoc.context.lookup(ref);
      return annot instanceof PDFDict && PLAIN_KEEPS.has(annot.get(PDFName.of("Subtype"))?.toString() ?? "");
    });
    removed += all.length - keep.length;
    if (keep.length === all.length) continue;
    if (keep.length) page.node.set(PDFName.of("Annots"), pdfDoc.context.obj(keep));
    else page.node.delete(PDFName.of("Annots"));
  }
  const surveyLayers = PDFName.of("SurveyAppLayerState");
  if (pdfDoc.catalog.get(surveyLayers)) {
    pdfDoc.catalog.delete(surveyLayers);
    removed += 1;
  }
  return removed;
}

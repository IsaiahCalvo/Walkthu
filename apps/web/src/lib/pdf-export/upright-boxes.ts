import { PDFArray, PDFName, PDFNumber, type PDFDocument, type PDFPage } from "pdf-lib";
import { displayedPageBox, type MediaBoxSize } from "./coordinate-space";

const BOXES = ["MediaBox", "CropBox", "BleedBox", "TrimBox", "ArtBox"].map((name) => PDFName.of(name));

/**
 * A PDF may give a box's corners in either order ([612 792 0 0]). pdf.js shows
 * such a page as usual; pdf-lib reads a width below 0, and Export PDF failed.
 * Writes the same boxes with the lower left corner first.
 */
export function uprightPageBoxes(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    for (const name of BOXES) {
      const box = page.node.context.lookup(page.node.getInheritableAttribute(name));
      if (!(box instanceof PDFArray) || box.size() !== 4) continue;
      const at = box.asArray().map((value) => page.node.context.lookup(value));
      if (!at.every((value) => value instanceof PDFNumber)) continue;
      const [x1, y1, x2, y2] = at.map((value) => (value as PDFNumber).asNumber()) as [number, number, number, number];
      if (x1 <= x2 && y1 <= y2) continue;
      page.node.set(name, page.node.context.obj([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]));
    }
  }
  return doc;
}

/** The part of a page that shows, as pdf.js shows it, before any turn. */
export function shownPageBox(page: PDFPage): MediaBoxSize {
  return displayedPageBox(page.getMediaBox(), page.getCropBox());
}

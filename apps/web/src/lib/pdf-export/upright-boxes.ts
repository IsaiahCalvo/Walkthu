import { PDFArray, PDFName, PDFNumber, type PDFDocument, type PDFPage } from "pdf-lib";
import { displayedPageBox, type MediaBoxSize } from "./coordinate-space";

const BOXES = ["MediaBox", "CropBox", "BleedBox", "TrimBox", "ArtBox"].map((name) => PDFName.of(name));

/** A page's box with room in it, or null: some programs leave the size out, or write one that says nothing. */
function roomIn(page: PDFPage, name: PDFName): readonly [number, number, number, number] | null {
  const box = page.node.context.lookup(page.node.getInheritableAttribute(name));
  const at = box instanceof PDFArray ? box.asArray().map((value) => page.node.context.lookup(value)) : [];
  if (at.length !== 4 || !at.every((value) => value instanceof PDFNumber)) return null;
  const [x1, y1, x2, y2] = at.map((value) => (value as PDFNumber).asNumber()) as [number, number, number, number];
  return x1 !== x2 && y1 !== y2 ? [x1, y1, x2, y2] : null;
}

/**
 * A page with no usable size is a letter page to pdf.js and every reader, a
 * crop with no room and a turn that is no quarter turn count for nothing.
 * pdf-lib stops at such a page, and Export PDF failed.
 */
function sizePage(page: PDFPage) {
  const [media, crop, rotate] = ["MediaBox", "CropBox", "Rotate"].map((name) => PDFName.of(name)) as [PDFName, PDFName, PDFName];
  if (!roomIn(page, media)) page.node.set(media, page.node.context.obj([0, 0, 612, 792]));
  if (page.node.getInheritableAttribute(crop) && !roomIn(page, crop)) page.node.set(crop, page.node.MediaBox());
  const turn = page.node.context.lookup(page.node.getInheritableAttribute(rotate));
  if (turn && !(turn instanceof PDFNumber && turn.asNumber() % 90 === 0)) page.node.set(rotate, PDFNumber.of(0));
}

/**
 * A PDF may give a box's corners in either order ([612 792 0 0]). pdf.js shows
 * such a page as usual; pdf-lib reads a width below 0, and Export PDF failed.
 * Writes the same boxes with the lower left corner first.
 */
export function uprightPageBoxes(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    sizePage(page);
    for (const name of BOXES) {
      const at = roomIn(page, name);
      if (!at) continue;
      const [x1, y1, x2, y2] = at;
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

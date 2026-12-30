import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFDocument, type PDFPage } from "pdf-lib";
import { dropLinksAway, keepLayers, keepOwnPictures, noteLayers } from "../../vendor/survey-look/pdfOwnPictures.js";

const PARTS = { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream };

/**
 * One page of `from` added to `to`, with only what it draws. The layers its maker switched off stay off. A page of a linked
 * set brought every page it links to, so a job file of 40 such pages held the
 * set 40 times (KAL-1055). `from` loses those links: use a copy nobody saves.
 */
export async function copyPageAlone(from: PDFDocument, to: PDFDocument, index: number): Promise<PDFPage> {
  const page = from.getPage(index);
  keepOwnPictures(PARTS, from, page);
  dropLinksAway(PARTS, from, page);
  noteLayers(PARTS, from);
  const [copied] = await to.copyPages(from, [index]);
  const added = to.addPage(copied!);
  keepLayers(PARTS, to);
  return added;
}

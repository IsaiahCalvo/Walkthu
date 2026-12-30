// Walkthru's types for Survey's pdfOwnPictures.js (copied byte for byte; see README.md).
import type { PDFDocument, PDFPage } from "pdf-lib";

export type PdfLibParts = Pick<
  typeof import("pdf-lib"),
  "PDFArray" | "PDFDict" | "PDFName" | "PDFRawStream" | "PDFRef" | "PDFStream" | "decodePDFRawStream"
>;
export declare function keepOwnPictures(pdfLib: PdfLibParts, doc: PDFDocument, page: PDFPage): void;
/** Only these three are used for layers. */
export type PdfLayerParts = Pick<PdfLibParts, "PDFArray" | "PDFDict" | "PDFName">;
export declare function noteLayers(pdfLib: PdfLayerParts, doc: PDFDocument): void;
export declare function keepLayers(pdfLib: PdfLayerParts, doc: PDFDocument): void;
export declare function dropLinksAway(pdfLib: PdfLibParts, doc: PDFDocument, page: PDFPage, kept?: PDFPage[]): void;

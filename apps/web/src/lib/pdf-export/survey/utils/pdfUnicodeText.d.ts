import type { PDFHexString, PDFString } from "pdf-lib";
import type { TextFontRun } from "../textLayout";
export function widthOfTextRunsAtSize(runs: TextFontRun[], size: number): number;
export function pdfTextString(value: string): PDFString | PDFHexString;

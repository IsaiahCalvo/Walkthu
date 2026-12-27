import type { PDFDocument, PDFPage, PDFRef } from "pdf-lib";

export type CutPages = { isCut: (ref: unknown) => ref is PDFRef };
export function dropPointersToCutPages(doc: PDFDocument, kept: readonly PDFPage[]): CutPages | null;
export function clearCutPages(doc: PDFDocument, cut: CutPages | null): void;
export function dropUnreachableObjects(doc: PDFDocument): number;

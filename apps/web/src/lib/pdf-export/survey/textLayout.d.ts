import type { PDFDocument, PDFFont, PDFImage } from "pdf-lib";
export type SurveyTextFonts = { regular: PDFFont; unicodeFallbacks?: unknown[]; emojiRasters?: unknown; [key: string]: unknown };
export type TextFontRun = { text: string; font: PDFFont; emojiImage?: PDFImage; emojiAdvanceEm?: number };
export type SurveyTextLayout = { font: PDFFont; fontSize: number; wantsUnderline: boolean; wantsLinethrough: boolean; droppedCodePoints: Set<number>; lines: Array<{ text: string; runs: TextFontRun[]; lineWidth: number; textX: number; appBaseline: number }> };
export function embedFlattenFonts(doc: PDFDocument, texts?: Array<string | { text: string; fontSize?: number }>): Promise<SurveyTextFonts>;
export function layoutFlattenedText(object: Record<string, unknown>, fonts: SurveyTextFonts): SurveyTextLayout;
export function pickFlattenedTextFont(object: Record<string, unknown>, fonts: SurveyTextFonts): PDFFont;

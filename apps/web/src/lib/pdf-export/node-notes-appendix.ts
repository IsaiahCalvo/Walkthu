import {
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  scale,
  StandardFonts,
  translate,
  type PDFDocument,
  type PDFPage,
} from "pdf-lib";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { measureStandardPdfText } from "./node-label-layout";
import { PDF_EXPORT_LIMITS } from "./limits";
import { createNodeTextMeasurer, unicodeNodeLabelImage } from "./unicode-text-appearance";

export type NodeReportNote = { title: string; text: string; planPage: PDFPage };

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 48;
const TEXT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const LINE_HEIGHT = 15;

function* wrapLines(value: string, measure: (line: string) => number) {
  for (const paragraph of value.split(/\r\n|\r|\n/)) {
    let line = "";
    for (const word of paragraph.replace(/\t/g, " ").match(/\S+\s*|\s+/g) ?? []) {
      if (measure(line + word.trimEnd()) <= TEXT_WIDTH) {
        line += word;
        continue;
      }
      if (line.trimEnd()) yield line.trimEnd();
      line = "";
      if (measure(word.trimEnd()) <= TEXT_WIDTH) {
        line = word.trimStart();
        continue;
      }
      for (const char of word.trimStart()) {
        if (line && measure(line + char) > TEXT_WIDTH) {
          yield line;
          line = "";
        }
        line += char;
      }
    }
    yield line.trimEnd();
  }
}

export function appendNodeNotes(
  doc: PDFDocument,
  notes: readonly NodeReportNote[],
  signal?: AbortSignal,
) {
  if (notes.length === 0) return;
  const pageNumbers = new Map(doc.getPages().map((page, index) => [page, index + 1]));
  const ordered = [...notes].sort((first, second) => pageNumbers.get(first.planPage)! - pageNumbers.get(second.planPage)!);
  const regular = doc.embedStandardFont(StandardFonts.Helvetica);
  const bold = doc.embedStandardFont(StandardFonts.HelveticaBold);
  const regularWidth = measureStandardPdfText(regular, 10);
  const boldWidth = measureStandardPdfText(bold, 12);
  const supported = new Set(regular.getCharacterSet());
  const isNative = (text: string) => Array.from(text).every((char) => supported.has(char.codePointAt(0)!));
  const safeText = (text: string) => Array.from(text, (char) => supported.has(char.codePointAt(0)!) ? char : "?").join("");
  let browserMeasure: ReturnType<typeof createNodeTextMeasurer> | undefined;
  let page: PDFPage;
  let y = 0;
  let added = 0;

  function nextPage() {
    throwIfPdfExportAborted(signal);
    if (added >= PDF_EXPORT_LIMITS.maxPages) {
      throw new PdfExportError("The Node notes are too long to export safely.");
    }
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    page.drawText("Node notes", { x: MARGIN, y: PAGE_HEIGHT - MARGIN, size: 18, font: bold });
    y = PAGE_HEIGHT - MARGIN - 30;
    added += 1;
  }

  function printLines(value: string, heading: boolean) {
    const size = heading ? 12 : 10;
    const font = heading ? bold : regular;
    const nativeWidth = heading ? boldWidth : regularWidth;
    const measure = (text: string) => {
      if (isNative(text)) return nativeWidth(text);
      browserMeasure ??= createNodeTextMeasurer();
      return browserMeasure?.(text, size, heading) ?? nativeWidth(safeText(text));
    };
    for (const line of wrapLines(value, measure)) {
      if (y < MARGIN) nextPage();
      if (line) {
        const native = isNative(line);
        const width = Math.min(TEXT_WIDTH, Math.ceil(measure(line) + 2));
        const image = !native && unicodeNodeLabelImage(doc, {
          lines: [line], widthPt: width, heightPt: LINE_HEIGHT,
          titleFontPt: size, subFontPt: size, lineHeightPt: LINE_HEIGHT,
          padX: 0, padY: 0, titleColor: "#111827", subColor: "#111827",
          titleBold: heading,
        });
        if (image) {
          const name = page.node.newXObject("Note", image);
          page.pushOperators(
            pushGraphicsState(), translate(MARGIN, y + size * 0.88 - LINE_HEIGHT),
            scale(width, LINE_HEIGHT), drawObject(name), popGraphicsState(),
          );
        } else {
          page.drawText(native ? line : safeText(line), { x: MARGIN, y, size, font });
        }
      }
      y -= LINE_HEIGHT;
    }
  }

  nextPage();
  for (const note of ordered) {
    throwIfPdfExportAborted(signal);
    if (y < MARGIN + LINE_HEIGHT * 2) nextPage();
    printLines(`Page ${pageNumbers.get(note.planPage)} | ${note.title}`, true);
    printLines(note.text, false);
    y -= LINE_HEIGHT;
  }
}

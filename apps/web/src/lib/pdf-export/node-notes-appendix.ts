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

export type NodeReportPhoto = { jpeg: Uint8Array; width: number; height: number };
export type NodeReportNote = {
  title: string;
  text: string;
  planPage: PDFPage;
  photos?: ReadonlyArray<NodeReportPhoto>;
  photosLeftOut?: number;
};

/** A Node whose name had no room on the plan; its number is its place in the list. */
export type NodeKeyEntry = { label: string; planPage: PDFPage };

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 48;
const TEXT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const LINE_HEIGHT = 15;
// Two photos side by side under a Node's note, each no taller than this.
const PHOTO_GAP = 12;
const PHOTO_WIDTH = (TEXT_WIDTH - PHOTO_GAP) / 2;
const PHOTO_MAX_HEIGHT = 200;
const PHOTO_TOP_GAP = 4;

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

export async function appendNodeNotes(
  doc: PDFDocument,
  notes: readonly NodeReportNote[],
  signal?: AbortSignal,
  walkNote?: string,
  nodeKey: readonly NodeKeyEntry[] = [],
  /** Each page's number in the walk's file, when this plan is one part of it. */
  numbers: readonly number[] = [],
) {
  const walkText = walkNote?.trim() ?? "";
  if (notes.length === 0 && !walkText && nodeKey.length === 0) return;
  const pageNumbers = new Map(doc.getPages().map((page, index) => [page, numbers[index] ?? index + 1]));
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

  // The walk's own note (KAL-960) comes first, under its own heading.
  let heading = "";
  // The Node being printed. A page it runs on to names it again, so no photo
  // sits on a page with nothing to say whose it is.
  let running = "";

  function startSection(title: string) {
    heading = title;
    nextPage();
  }

  function nextPage() {
    throwIfPdfExportAborted(signal);
    if (added >= PDF_EXPORT_LIMITS.maxPages) {
      throw new PdfExportError("The Node notes are too long to export safely.");
    }
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    page.drawText(heading, { x: MARGIN, y: PAGE_HEIGHT - MARGIN, size: 18, font: bold });
    y = PAGE_HEIGHT - MARGIN - 30;
    added += 1;
    if (running) printLines(`${running}, continued`, true);
  }

  function lineMeasure(heading: boolean) {
    const nativeWidth = heading ? boldWidth : regularWidth;
    return (text: string) => {
      if (isNative(text)) return nativeWidth(text);
      browserMeasure ??= createNodeTextMeasurer();
      return browserMeasure?.(text, heading ? 12 : 10, heading) ?? nativeWidth(safeText(text));
    };
  }

  const heightOf = (value: string, heading: boolean) =>
    [...wrapLines(value, lineMeasure(heading))].length * LINE_HEIGHT;

  function printLines(value: string, heading: boolean) {
    const size = heading ? 12 : 10;
    const font = heading ? bold : regular;
    const measure = lineMeasure(heading);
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

  async function photoRow(photos: ReadonlyArray<NodeReportPhoto>, start: number) {
    const row: { image: Awaited<ReturnType<PDFDocument["embedJpg"]>>; w: number; h: number }[] = [];
    for (const photo of photos.slice(start, start + 2)) {
      throwIfPdfExportAborted(signal);
      try {
        const image = await doc.embedJpg(photo.jpeg);
        const fit = Math.min(PHOTO_WIDTH / image.width, PHOTO_MAX_HEIGHT / image.height);
        row.push({ image, w: image.width * fit, h: image.height * fit });
      } catch {
        // Not a picture this file can hold.
      }
    }
    return { row, height: Math.max(0, ...row.map((entry) => entry.h)) };
  }

  function printPhotoRow({ row, height }: Awaited<ReturnType<typeof photoRow>>) {
    if (row.length === 0) return;
    // The line above leaves `y` at the next baseline; a photo starts just under it.
    if (y + LINE_HEIGHT * 0.7 - PHOTO_TOP_GAP - height < MARGIN) nextPage();
    const top = y + LINE_HEIGHT * 0.7 - PHOTO_TOP_GAP;
    row.forEach((entry, index) => {
      page.drawImage(entry.image, {
        x: MARGIN + index * (PHOTO_WIDTH + PHOTO_GAP),
        y: top - entry.h,
        width: entry.w,
        height: entry.h,
      });
    });
    y = top - height - PHOTO_GAP;
  }

  if (walkText) {
    startSection("Walk notes");
    printLines(walkText, false);
  }
  if (nodeKey.length) {
    startSection("Node key");
    let planPage: PDFPage | null = null;
    nodeKey.forEach((entry, index) => {
      if (entry.planPage !== planPage) {
        if (planPage) y -= LINE_HEIGHT;
        planPage = entry.planPage;
        printLines(`Page ${pageNumbers.get(planPage)}`, true);
      }
      printLines(`${index + 1}. ${entry.label}`, false);
    });
  }
  if (ordered.length) startSection("Node notes");
  for (const note of ordered) {
    throwIfPdfExportAborted(signal);
    const title = `Page ${pageNumbers.get(note.planPage)} | ${note.title}`;
    const photos = note.photos ?? [];
    const firstRow = await photoRow(photos, 0);
    // The name, the note and the first photos stay on one page when one page
    // can hold them.
    const block = firstRow.row.length
      ? heightOf(title, true) + (note.text ? heightOf(note.text, false) : 0) + firstRow.height
      : 0;
    const fresh = PAGE_HEIGHT - MARGIN - 30;
    if (y < MARGIN + LINE_HEIGHT * 2 || (y < fresh && y - block < MARGIN && fresh - block >= MARGIN)) nextPage();
    printLines(title, true);
    running = note.title;
    if (note.text) printLines(note.text, false);
    printPhotoRow(firstRow);
    for (let start = 2; start < photos.length; start += 2) printPhotoRow(await photoRow(photos, start));
    if (note.photosLeftOut) {
      printLines(
        note.photosLeftOut === 1
          ? "1 more photo is not in this file."
          : `${note.photosLeftOut} more photos are not in this file.`,
        false,
      );
    }
    running = "";
    y -= LINE_HEIGHT;
  }
}

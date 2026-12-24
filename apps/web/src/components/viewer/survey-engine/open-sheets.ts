// The sheets open on screen, for whoever shows a page small (the sheet list):
// the page engine keeps a small picture of every page and has workers that
// draw one off the page's own thread (Survey's utils/pageFarDraws.js), so the
// list opens filled and draws nothing itself while it slides out (KAL-1002).

import { getPageFarDraws } from "@/vendor/survey-viewer/src/utils/pageFarDraws.js";
import type { SheetDocument } from "./sheet-document";

export type PagePicture = { src: string; width: number; height: number };

const JPEG_QUALITY = 0.72;
const openSheets = new Set<SheetDocument>();

export function registerOpenSheet(sheet: SheetDocument): () => void {
  openSheets.add(sheet);
  return () => {
    openSheets.delete(sheet);
  };
}

function findPage(pageKey: string) {
  for (const sheet of openSheets) {
    const pageNumber = sheet.pageNumberOf(pageKey);
    const draws = pageNumber > 0 ? getPageFarDraws(sheet) : null;
    if (draws) return { sheet, draws, index: pageNumber - 1, turn: sheet.turnAt(pageNumber) };
  }
  return null;
}

/** The engine's small picture of a page as it is now, or null. A turned page has none: the list turns its pictures itself. */
export function keptPagePicture(pageKey: string): PagePicture | null {
  const page = findPage(pageKey);
  if (!page || page.turn) return null;
  const canvas = page.draws.preview(page.sheet, page.index)?.canvas;
  if (!canvas?.width || !canvas.height) return null;
  try {
    return { src: canvas.toDataURL("image/jpeg", JPEG_QUALITY), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

/** Whether the engine's workers can draw this page now. */
export function canDrawPagePicture(pageKey: string): boolean {
  const page = findPage(pageKey);
  return Boolean(page?.draws.canDraw(page.sheet, page.index));
}

/**
 * A page drawn upright by the engine's workers, with the PDF's own marks,
 * `dpr` picture px to each px of `scaleFor(page width, height in points)`. Null when
 * they can't draw it.
 */
export async function drawPagePicture(
  pageKey: string,
  { scaleFor, dpr, isFirst }: { scaleFor: (widthPt: number, heightPt: number) => number; dpr: number; isFirst: boolean },
): Promise<PagePicture | null> {
  const page = findPage(pageKey);
  if (!page?.draws.canDraw(page.sheet, page.index)) return null;
  const pdfPage = await page.sheet.getPage(page.index + 1);
  const upright = pdfPage.getViewport({ scale: 1, rotation: pdfPage.rotate - page.turn });
  const scale = scaleFor(upright.width, upright.height);
  const drawn = await page.draws.draw(page.sheet, page.index, {
    scale: scale * dpr,
    rotation: -page.turn,
    kind: isFirst ? "fill" : "sharpen",
    annotations: true,
  }).promise;
  if (!drawn) return null;
  const canvas = document.createElement("canvas");
  try {
    canvas.width = drawn.bitmap.width;
    canvas.height = drawn.bitmap.height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.drawImage(drawn.bitmap, 0, 0);
    return {
      src: canvas.toDataURL("image/jpeg", JPEG_QUALITY),
      width: upright.width * scale,
      height: upright.height * scale,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** How big a page shows, turned as it is, in PDF points. Null when no open sheet has it. */
export async function shownPageSizePt(pageKey: string): Promise<{ widthPt: number; heightPt: number } | null> {
  for (const sheet of openSheets) {
    const pageNumber = sheet.pageNumberOf(pageKey);
    if (!pageNumber) continue;
    try {
      const { width, height } = (await sheet.getPage(pageNumber)).getViewport({ scale: 1 });
      return { widthPt: width, heightPt: height };
    } catch {
      return null;
    }
  }
  return null;
}

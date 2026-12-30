// Turning, moving, adding or deleting a page builds a new sheet document, and
// the engine opens that like a new file: at the top of page 1, fitted. This
// keeps the reader's view across it: the same page at the same spot, or the
// nearest page left when that page was deleted.

import type { SurveyEngineHandle } from "@/vendor/survey-viewer";
import type { ZoomMode } from "../zoom-controls-model";
import type { SheetDocument } from "./sheet-document";

export type KeptSheetView = {
  doc: SheetDocument;
  pageKey: string;
  /** The engine's zoom, Survey's %. */
  zoomPct: number;
  zoomMode: ZoomMode;
  /** The page's corner on screen, from the scroller's own, in px. */
  offset: { x: number; y: number } | null;
  /** The page's drawn size on screen then, in px. */
  size?: { width: number; height: number } | null;
  /** The scroller's own place then. */
  scroll?: { left: number; top: number } | null;
};

/** Whether a jump to a page can scroll yet: a page has its place and size. */
export function hasPagesLaidOut(engine: SurveyEngineHandle): boolean {
  const page = engine.element?.querySelector<HTMLElement>(".survey-pdfjs-page-div");
  return Boolean(page && page.offsetHeight > 0);
}

function pageOffset(engine: SurveyEngineHandle, pageNumber: number) {
  const scroller = engine.element;
  const page = scroller?.querySelector<HTMLElement>(`.survey-pdfjs-page-div[data-page-number="${pageNumber}"]`);
  if (!scroller || !page) return null;
  const from = scroller.getBoundingClientRect();
  const box = page.getBoundingClientRect();
  return { x: box.left - from.left, y: box.top - from.top };
}

/** Read just before a new sheet replaces `doc`. */
export function keepSheetView(engine: SurveyEngineHandle, doc: SheetDocument, pageKey: string, zoomMode: ZoomMode): KeptSheetView {
  const pageNumber = doc.pageNumberOf(pageKey);
  return {
    doc,
    pageKey,
    zoomPct: engine.getZoomValue(),
    zoomMode,
    offset: pageNumber ? pageOffset(engine, pageNumber) : null,
    size: pageNumber ? pageDrawnSize(engine, pageNumber) : null,
    scroll: engine.element ? { left: engine.element.scrollLeft, top: engine.element.scrollTop } : null,
  };
}

/** The kept page in the new sheet, else the page that took its place, else the one before. */
export function nearestPageLeft(kept: Pick<KeptSheetView, "doc" | "pageKey">, next: SheetDocument): string | null {
  if (next.pageNumberOf(kept.pageKey)) return kept.pageKey;
  const old = kept.doc.specs.map((spec) => spec.key);
  const at = old.indexOf(kept.pageKey);
  const order = at < 0 ? [] : [...old.slice(at + 1), ...old.slice(0, at).reverse()];
  return order.find((key) => next.pageNumberOf(key) > 0) ?? next.pageKeyAt(1);
}

/** Whether the kept spot on the page still means the same place. */
export function sameSpot(kept: KeptSheetView, next: SheetDocument, pageKey: string): boolean {
  return (
    pageKey === kept.pageKey &&
    kept.offset !== null &&
    kept.doc.turnAt(kept.doc.pageNumberOf(pageKey)) === next.turnAt(next.pageNumberOf(pageKey))
  );
}

/**
 * Where the page's corner goes when the page was turned: the turned page
 * stays centred on the same line with its top where it was, and keeps the zoom
 * it had, as in Survey.
 */
export function turnedOffset(kept: KeptSheetView, next: SheetDocument, pageKey: string): { x: number; y: number } | null {
  if (pageKey !== kept.pageKey || !kept.offset || !kept.size) return null;
  const turn = next.turnAt(next.pageNumberOf(pageKey)) - kept.doc.turnAt(kept.doc.pageNumberOf(pageKey));
  if (!turn) return null;
  if (turn % 180 === 0) return kept.offset;
  const shift = (kept.size.width - kept.size.height) / 2;
  return { x: kept.offset.x + shift, y: kept.offset.y };
}

function pageDrawnSize(engine: SurveyEngineHandle, pageNumber: number) {
  const page = engine.element?.querySelector<HTMLElement>(`.survey-pdfjs-page-div[data-page-number="${pageNumber}"]`);
  const box = page?.getBoundingClientRect();
  return box ? { width: box.width, height: box.height } : null;
}

/** The page's drawn width on screen, which changes when a new zoom is laid out. */
export function pageDrawnWidth(engine: SurveyEngineHandle, pageNumber: number): number {
  const page = engine.element?.querySelector<HTMLElement>(`.survey-pdfjs-page-div[data-page-number="${pageNumber}"]`);
  return page?.getBoundingClientRect().width ?? 0;
}

/** Scrolls so page `pageNumber` sits where it was on screen. */
export function restorePageOffset(engine: SurveyEngineHandle, pageNumber: number, offset: { x: number; y: number }) {
  const now = pageOffset(engine, pageNumber);
  const scroller = engine.element;
  if (!now || !scroller) return;
  scroller.scrollTop += now.y - offset.y;
  scroller.scrollLeft += now.x - offset.x;
}

/**
 * The same for pages in rows (Double, Cover, Grid), where a page added before
 * this one moves it to another place in its row. It keeps its place the way
 * the pages run; the other way the row keeps its own, or the page's old edge
 * would push half the row under an open side panel.
 */
export function restoreRowOffset(
  engine: SurveyEngineHandle,
  pageNumber: number,
  /** No offset: the page read before is gone, so only the row's own place counts. */
  kept: { offset: { x: number; y: number } | null; scroll: { left: number; top: number } },
  across: boolean,
) {
  const now = pageOffset(engine, pageNumber);
  const scroller = engine.element;
  if (!now || !scroller) return;
  if (across) scroller.scrollTop = kept.scroll.top;
  else scroller.scrollLeft = kept.scroll.left;
  if (!kept.offset) return;
  if (across) scroller.scrollLeft += now.x - kept.offset.x;
  else scroller.scrollTop += now.y - kept.offset.y;
}

import type { SheetEntry } from "./floor-rail-model";
import type { SheetThumbnailRecord } from "./floor-rail-sheets-panel";

const SNAPSHOT_WIDTH_PX = 200;

/**
 * A small copy of a page the viewer has already drawn: the quickest first
 * picture for the Pages panel, there before pdf.js has opened the file for
 * it (Survey's PagesPanel.jsx seedThumbnailFromViewer). The panel's own
 * render replaces it. Null for a page that is not drawn, is turned, or sits
 * in a tab behind.
 */
export function snapshotViewerPage(entry: SheetEntry): SheetThumbnailRecord | null {
  if (typeof document === "undefined" || entry.rotation || entry.blank) return null;
  for (const box of document.querySelectorAll<HTMLElement>("[data-survey-engine-page]")) {
    if (box.dataset.pageKey !== entry.key) continue;
    const page = box.closest(".survey-pdfjs-page-div");
    const source = page?.querySelector<HTMLCanvasElement>(":scope > canvas");
    // An empty canvas is 300 by 150 until the engine sizes and draws it.
    if (!source?.width || !source.height || (source.width === 300 && source.height === 150)) continue;
    if (!source.getClientRects().length) continue;
    const width = Math.min(source.width, SNAPSHOT_WIDTH_PX);
    const height = Math.max(1, Math.round((width * source.height) / source.width));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    try {
      context.imageSmoothingQuality = "high";
      context.drawImage(source, 0, 0, width, height);
      return { src: canvas.toDataURL("image/jpeg", 0.8), width, height };
    } catch {
      return null;
    }
  }
  return null;
}

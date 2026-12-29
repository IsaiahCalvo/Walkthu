import { pageFormRenderOptions, type PageFormRenderOptions } from "@/vendor/survey-viewer/src/utils/pdfFormPaint.js";
import { paintLivePageMarks } from "../live-thumbnail-capture";
import type { SheetDocument } from "../survey-engine/sheet-document";

type Paint = { canvasContext: CanvasRenderingContext2D; viewport: unknown };
type PdfPage = {
  getViewport: (options: { scale: number }) => { width: number; height: number };
  getAnnotations?: Parameters<typeof pageFormRenderOptions>[0]["getAnnotations"];
  render: (paint: Paint & PageFormRenderOptions) => { promise: Promise<unknown> };
};
export type SnapshotPages = {
  getPage: (pageNumber: number) => Promise<{
    getViewport: PdfPage["getViewport"];
    render: (paint: Paint) => { promise: Promise<void> };
  }>;
};

/** The document's pages as Copy area as image takes them: each with the marks and Nodes on screen. */
export function snapshotPages(sheet: SheetDocument): SnapshotPages {
  return {
    async getPage(pageNumber) {
      const page = (await sheet.getPage(pageNumber)) as unknown as PdfPage;
      const pageKey = sheet.pageKeyAt(pageNumber);
      const paint = async (options: Paint) => {
        // The viewer draws the PDF's own marks itself, as they are now. Its form
        // fields are live boxes over the page, so the picture asks for them.
        await page.render({ ...options, ...(await pageFormRenderOptions(page)) }).promise;
        if (pageKey) await paintLivePageMarks(options.canvasContext, pageKey);
      };
      return {
        getViewport: (options) => page.getViewport(options),
        render: (options) => ({ promise: paint(options) }),
      };
    },
  };
}

import { paintLivePageMarks } from "../live-thumbnail-capture";
import type { SheetDocument } from "../survey-engine/sheet-document";

type Paint = { canvasContext: CanvasRenderingContext2D; viewport: unknown };
type PdfPage = {
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (paint: Paint & { annotationMode: number }) => { promise: Promise<unknown> };
};
export type SnapshotPages = {
  getPage: (pageNumber: number) => Promise<{
    getViewport: PdfPage["getViewport"];
    render: (paint: Paint) => { promise: Promise<void> };
  }>;
};

/** pdf.js AnnotationMode.DISABLE: the viewer draws the PDF's own marks itself, as they are now. */
const WITHOUT_MARKS = 0;

/** The document's pages as Copy area as image takes them: each with the marks and Nodes on screen. */
export function snapshotPages(sheet: SheetDocument): SnapshotPages {
  return {
    async getPage(pageNumber) {
      const page = (await sheet.getPage(pageNumber)) as unknown as PdfPage;
      const pageKey = sheet.pageKeyAt(pageNumber);
      const paint = async (options: Paint) => {
        await page.render({ ...options, annotationMode: WITHOUT_MARKS }).promise;
        if (pageKey) await paintLivePageMarks(options.canvasContext, pageKey);
      };
      return {
        getViewport: (options) => page.getViewport(options),
        render: (options) => ({ promise: paint(options) }),
      };
    },
  };
}

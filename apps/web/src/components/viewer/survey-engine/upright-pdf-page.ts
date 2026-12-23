import type { PdfAnnotationPage } from "../use-pdf-imported-annotations";
import type { PdfPageLike, ViewportLike } from "./sheet-document";

type RectViewport = ViewportLike & {
  convertToViewportPoint: (x: number, y: number) => number[];
  convertToViewportRectangle: (rect: number[]) => number[];
};

export type UprightPdfPage = Omit<PdfAnnotationPage, "getViewport"> & {
  rotate: number;
  getViewport: (options: { scale: number }) => RectViewport;
};

/**
 * A file's page the way Walkthru boxes it: `rotation` is the file's own turn,
 * so a page the user turned still reads upright (the box itself is turned in
 * CSS). pdf.js 6 dropped convertToViewportRectangle, which the mark reader
 * asks for, so the viewport gets it back here.
 */
export function uprightPdfPage(page: PdfPageLike, rotation: number): UprightPdfPage {
  const source = page as unknown as PdfAnnotationPage;
  return {
    rotate: rotation,
    getAnnotations: (params) => source.getAnnotations(params),
    getOperatorList: (params) => source.getOperatorList(params),
    render: (params) => source.render(params),
    getViewport: ({ scale }) => {
      const viewport = page.getViewport({ scale, rotation }) as RectViewport;
      viewport.convertToViewportRectangle = ([x1, y1, x2, y2]) => [
        ...viewport.convertToViewportPoint(x1!, y1!),
        ...viewport.convertToViewportPoint(x2!, y2!),
      ];
      return viewport;
    },
  };
}

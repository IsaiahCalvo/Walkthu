import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url&no-inline";

export { pdfWorkerUrl };

export const pdfjsFontOptions = {
  cMapUrl: "/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/standard_fonts/",
};

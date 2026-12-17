// The worker and assets for react-pdf's pdf.js (5.4.296), which every viewer
// path but Survey's page engine uses. react-pdf pins its own pdf.js, so the
// matching worker comes from the `pdfjs-dist-v5` alias; the app's own
// `pdfjs-dist` is 6.4.299, Survey's engine's (vendor/survey-viewer).
import pdfWorkerUrl from "pdfjs-dist-v5/build/pdf.worker.min.mjs?url&no-inline";

export { pdfWorkerUrl };

export const pdfjsFontOptions = {
  cMapUrl: "/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/standard_fonts/",
};

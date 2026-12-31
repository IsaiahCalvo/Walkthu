// The worker and assets for react-pdf's pdf.js (5.4.296), which every viewer
// path but Survey's page engine uses. react-pdf pins its own pdf.js, so the
// matching worker comes from the `pdfjs-dist-v5` alias; the app's own
// `pdfjs-dist` is 6.4.299, Survey's engine's (vendor/survey-viewer). The legacy
// build works in browsers from before 2024; the plain one throws there.
import pdfWorkerUrl from "pdfjs-dist-v5/legacy/build/pdf.worker.min.mjs?url&no-inline";

export { pdfWorkerUrl };

export const pdfjsFontOptions = {
  cMapUrl: "/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/standard_fonts/",
  // JPEG 2000 pictures, as many scanners save a plan. Without it the scan is left off the page.
  wasmUrl: "/wasm/",
};

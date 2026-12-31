// The phone plan page's stand-in for @/lib/pdfjs-assets (KAL-953 step 2):
// react-pdf's pdf.js 5.4 (text highlight, the rail's text search) is not on
// the phone page, which draws with the engine's own pdf.js 6.4.
export const pdfWorkerUrl = "";

export const pdfjsFontOptions = {
  cMapUrl: "",
  cMapPacked: true,
  standardFontDataUrl: "",
  wasmUrl: "",
};

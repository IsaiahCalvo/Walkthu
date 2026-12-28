// Walkthru stand-in for Survey's src/utils/plainPdf.js (KAL-1018). Walkthru's
// own file, never synced.
//
// Only Survey's withFormAnswers asks for this, and nothing in Walkthru calls
// it: Walkthru's exports unlock a PDF first, in lib/pdf-export/plain-pdf.ts.
// Never import that file here. The server code reaches this one (through
// form-values-export.ts), and neither server build, Cloudflare's or Vercel's,
// can read the .wasm file it loads: the live deploy fails.
/** The same PDF bytes, as given. */
export async function plainPdfBytes(bytes) {
  return bytes;
}

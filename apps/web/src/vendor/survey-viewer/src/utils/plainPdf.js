// Walkthru stand-in for Survey's src/utils/plainPdf.js (KAL-1018). Survey takes
// a maker's lock off with qpdf; Walkthru does it with the PDF engine it already
// loads (lib/pdf-export/plain-pdf.ts). Walkthru's own file, never synced.
/** The same PDF bytes, unlocked when they were locked. */
export async function plainPdfBytes(bytes) {
  const { plainPdf } = await import('@/lib/pdf-export/plain-pdf');
  return plainPdf(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
}

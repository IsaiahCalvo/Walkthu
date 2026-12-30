import { PDFDocument } from "pdf-lib";

/**
 * `PDFDocument.load` for a PDF someone brought. Many drawings open for anyone
 * but were locked against changes by their maker: their pages are stored
 * scrambled, and pdf-lib refuses the file. `@cantoo/pdf-lib` (as Survey and
 * Plot use) can read it, on the server too. It is big, so it is fetched only
 * for a locked file. `bytes` are the ones to keep: the same PDF with no lock.
 * Throws when the file needs a password to open.
 */
export async function openBroughtPdf(bytes: Uint8Array): Promise<{ doc: PDFDocument; bytes: Uint8Array }> {
  try {
    return { doc: await PDFDocument.load(bytes, { updateMetadata: false }), bytes };
  } catch (error) {
    // pdf-lib's own error class does not survive its build, so its words are all there is to go by.
    if (!(error instanceof Error && /is encrypted/.test(error.message))) throw error;
    const { PDFDocument: Unlocker } = await import("@cantoo/pdf-lib");
    const locked = await Unlocker.load(bytes, { password: "", updateMetadata: false });
    const plain = await locked.save({ useObjectStreams: false, updateFieldAppearances: false });
    return { doc: await PDFDocument.load(plain, { updateMetadata: false }), bytes: plain };
  }
}

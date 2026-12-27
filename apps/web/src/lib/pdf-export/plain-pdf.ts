import { PdfExportError } from "./errors";

type Task<T> = { toPromise: () => Promise<T> };
type UnlockEngine = {
  openDocumentBuffer: (file: { id: string; content: ArrayBuffer }, options?: { password?: string; normalizeRotation?: boolean }) => Task<unknown>;
  removeEncryption: (doc: never) => Task<boolean>;
  saveAsCopy: (doc: never) => Task<ArrayBuffer>;
  closeDocument: (doc: never) => Task<boolean>;
  destroy?: () => Task<boolean>;
};

const ENCRYPT = [..."/Encrypt"].map((char) => char.charCodeAt(0));

/** A byte scan, so it can only be wrong the safe way: a spare unlock. */
export function looksLocked(bytes: Uint8Array): boolean {
  for (let at = bytes.indexOf(ENCRYPT[0]!); at !== -1; at = bytes.indexOf(ENCRYPT[0]!, at + 1)) {
    if (ENCRYPT.every((byte, index) => bytes[at + index] === byte)) return true;
  }
  return false;
}

async function defaultEngine(): Promise<UnlockEngine> {
  const [{ createPdfiumEngine }, { default: wasmUrl }] = await Promise.all([
    import("@embedpdf/engines/pdfium-direct-engine"),
    import("@embedpdf/pdfium/pdfium.wasm?url"),
  ]);
  return (await createPdfiumEngine(wasmUrl)) as unknown as UnlockEngine;
}

/**
 * The same PDF with no lock on it. Many drawings open for anyone but were
 * locked against changes by their maker, and a mark can't be written into a
 * locked file. The stored plan is not touched. `password` is the one typed in
 * this visit for a PDF that asks for one.
 */
export async function plainPdf(
  bytes: Uint8Array,
  password?: string,
  createEngine: () => Promise<UnlockEngine> = defaultEngine,
): Promise<Uint8Array> {
  if (!looksLocked(bytes)) return bytes;
  const engine = await createEngine();
  try {
    const doc = (await engine.openDocumentBuffer(
      { id: `plain-${Math.random().toString(36).slice(2)}`, content: bytes.slice().buffer },
      { normalizeRotation: false, ...(password ? { password } : {}) },
    ).toPromise()) as never;
    try {
      await engine.removeEncryption(doc).toPromise();
      return new Uint8Array(await engine.saveAsCopy(doc).toPromise());
    } finally {
      await engine.closeDocument(doc).toPromise().catch(() => {});
    }
  } catch (cause) {
    throw new PdfExportError("This PDF is locked, and Walkthru could not unlock it for the export. Open it once with its password, then try again.", { cause });
  } finally {
    await engine.destroy?.().toPromise().catch(() => {});
  }
}

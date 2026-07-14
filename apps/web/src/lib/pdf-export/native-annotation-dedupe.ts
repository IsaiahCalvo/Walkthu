import { PDFName } from "pdf-lib";
import type { PDFArray, PDFDocument, PDFRef } from "pdf-lib";

function decodeName(pdfDoc: PDFDocument, ref: PDFRef): string | null {
  try {
    const dict = pdfDoc.context.lookup(ref) as {
      get?: (name: PDFName) => { decodeText?: () => string } | undefined;
    };
    const decoded = dict.get?.(PDFName.of("NM"))?.decodeText?.();
    return typeof decoded === "string" ? decoded : null;
  } catch {
    return null;
  }
}

/** Remove native annotations only when /NM is an exact deterministic match. */
export function removeNativePdfAnnotationByExactName(
  pdfDoc: PDFDocument,
  annots: PDFArray | null | undefined,
  expectedName: string,
): number {
  if (!annots || !expectedName) return 0;
  const refs = annots.asArray() as PDFRef[];
  let removed = 0;
  for (let index = refs.length - 1; index >= 0; index -= 1) {
    const ref = refs[index]!;
    if (decodeName(pdfDoc, ref) === expectedName) {
      annots.remove(index);
      removed += 1;
    }
  }
  return removed;
}

export function removeNativePdfAnnotationsByExactNames(
  pdfDoc: PDFDocument,
  annots: PDFArray,
  expectedNames: ReadonlySet<string>,
): number {
  if (expectedNames.size === 0) return 0;
  const refs = annots.asArray() as PDFRef[];
  let removed = 0;
  for (let index = refs.length - 1; index >= 0; index -= 1) {
    const ref = refs[index]!;
    const name = decodeName(pdfDoc, ref);
    if (name !== null && expectedNames.has(name)) {
      annots.remove(index);
      removed += 1;
    }
  }
  return removed;
}

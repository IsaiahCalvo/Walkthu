// Remove native PDF annotations that a Walkthrough edit rewrites or deletes.
// Ported from Survey's removeMatchingNativePdfAnnotation
// (pdfAnnotationsPdfLib.js): when an imported PDF annotation is edited or
// tombstoned in Walkthrough, the original native annotation must be dropped
// before (for edits) the rewritten version is baked, or the page would carry
// both the stale original and the edited copy.
//
// Matching is by /NM name OR by the annotation's PDF object number, so both
// the app-assigned NM ids (from the exporter) and pdfjs's "objNN" ids resolve.

import { PDFName } from "pdf-lib";
import type { PDFArray, PDFDocument, PDFRef } from "pdf-lib";

/**
 * Parse a trailing object number from a pdfjs-style id like "12R3" / "obj12" /
 * "12". Returns null when no number can be recovered.
 */
export function parsePdfAnnotationObjectNumber(
  pdfAnnotationId: string | null | undefined,
): number | null {
  if (typeof pdfAnnotationId !== "string") return null;
  const match = pdfAnnotationId.match(/(\d+)/);
  if (!match) return null;
  const value = Number.parseInt(match[1]!, 10);
  return Number.isFinite(value) ? value : null;
}

function decodeName(
  pdfDoc: PDFDocument,
  ref: PDFRef | unknown,
): string | null {
  try {
    const dict = pdfDoc.context.lookup(ref as PDFRef);
    // PDFDict at runtime exposes .get; narrow defensively.
    const nm = (dict as { get?: (name: PDFName) => unknown } | null)?.get?.(
      PDFName.of("NM"),
    );
    const decoded = (nm as { decodeText?: () => string } | undefined)
      ?.decodeText?.();
    return typeof decoded === "string" ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Remove every annotation in `annots` whose /NM equals `pdfAnnotationId` or
 * whose ref object number matches the id's numeric part. Returns the count
 * removed. Mutates `annots` in place.
 */
export function removeMatchingNativePdfAnnotation(
  pdfDoc: PDFDocument,
  annots: PDFArray | null | undefined,
  pdfAnnotationId: string | null | undefined,
): number {
  if (!pdfDoc || !annots || !pdfAnnotationId) return 0;
  const asArray = (annots as unknown as { asArray?: () => PDFRef[] }).asArray;
  const remove = (annots as unknown as { remove?: (index: number) => void })
    .remove;
  if (typeof asArray !== "function" || typeof remove !== "function") return 0;

  const objectNumber = parsePdfAnnotationObjectNumber(pdfAnnotationId);
  const refs = asArray.call(annots);
  let removed = 0;
  for (let index = refs.length - 1; index >= 0; index -= 1) {
    const ref = refs[index];
    const name = decodeName(pdfDoc, ref);
    const matchesObjectNumber =
      objectNumber !== null &&
      Number((ref as { objectNumber?: number })?.objectNumber) === objectNumber;
    const matchesName = Boolean(name) && name === pdfAnnotationId;
    if (matchesObjectNumber || matchesName) {
      remove.call(annots, index);
      removed += 1;
    }
  }
  return removed;
}

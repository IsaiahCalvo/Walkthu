import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from "pdf-lib";
import { REDACTION_OUTLINE, type PctRect } from "@/lib/text-markup";
import { applyPermanentPdfRedactions as applyJsx } from "@/vendor/survey-viewer/src/utils/permanentPdfRedaction.js";
import type { ExportAnnotationsByPage, ExportHighlight } from "./export-annotation";
import { annotationName } from "./pdf-export-shared";

/** Boxes on one page of a plan to black out for good, as fractions of the page. */
export type RedactionBoxes = { id: string; pageIndex: number; rects: readonly PctRect[] };

export type RedactionProgress = { pageNumber: number; pageCount: number };

type RedactionPage = {
  objects: { data: { type: "text-markup"; markupType: "redact"; quads: readonly unknown[] } }[];
};
const applyPermanentPdfRedactions = applyJsx as unknown as (options: {
  annotatedPdfBytes: Uint8Array;
  annotationsByPage: Record<number, RedactionPage>;
  onProgress?: (progress: RedactionProgress) => void;
}) => Promise<Uint8Array>;

/** The page's marks with only the boxes asked for marked to redact: others waiting on the plan are left out, as in Survey. */
export function withOnlyTheseRedactions(
  annotationsByPage: ExportAnnotationsByPage,
  boxes: readonly RedactionBoxes[],
): ExportAnnotationsByPage {
  const next: ExportAnnotationsByPage = {};
  for (const [page, annotations] of Object.entries(annotationsByPage)) {
    const kept = annotations.filter((mark) => mark.type !== "highlight" || mark.markupKind !== "redact");
    if (kept.length > 0) next[Number(page)] = kept;
  }
  for (const { id, pageIndex, rects } of boxes) (next[pageIndex + 1] ??= []).push(redactionMark(id, rects));
  return next;
}

function redactionMark(id: string, rects: readonly PctRect[]): ExportHighlight {
  const bands = rects.map(({ left, top, right, bottom }) => ({
    leftPct: left, topPct: top, widthPct: right - left, heightPct: bottom - top,
  }));
  const leftPct = Math.min(...bands.map((band) => band.leftPct));
  const topPct = Math.min(...bands.map((band) => band.topPct));
  return {
    type: "highlight",
    id,
    markupKind: "redact",
    bands,
    leftPct,
    topPct,
    widthPct: Math.max(...bands.map((band) => band.leftPct + band.widthPct)) - leftPct,
    heightPct: Math.max(...bands.map((band) => band.topPct + band.heightPct)) - topPct,
    color: REDACTION_OUTLINE.color,
    opacity: 1,
  };
}

/**
 * A copy of the marked-up PDF with the asked for boxes cut out for good.
 * PDFium applies every redaction it finds on a page, so those that came with
 * the file are taken out first.
 */
export async function permanentlyRedact(
  annotatedPdf: Uint8Array,
  boxes: readonly RedactionBoxes[],
  onProgress?: (progress: RedactionProgress) => void,
): Promise<Uint8Array> {
  const asked = new Set(boxes.map(({ id }) => annotationName(id)));
  const doc = await PDFDocument.load(annotatedPdf, { updateMetadata: false });
  const annotationsByPage: Record<number, RedactionPage> = {};
  let found = 0;
  doc.getPages().forEach((page, index) => {
    const annots = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
    if (!annots) return;
    for (let at = annots.size() - 1; at >= 0; at -= 1) {
      const dict = annots.lookup(at);
      if (!(dict instanceof PDFDict) || dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Redact")) continue;
      const name = dict.lookup(PDFName.of("NM"));
      const words = name instanceof PDFString || name instanceof PDFHexString ? name.decodeText() : "";
      if (!asked.has(words)) {
        annots.remove(at);
        continue;
      }
      found += 1;
      (annotationsByPage[index + 1] ??= { objects: [] }).objects.push({
        data: { type: "text-markup", markupType: "redact", quads: [words] },
      });
    }
  });
  // A copy that says it is redacted must have every box cut out.
  if (found !== asked.size) throw new Error("Some of the redactions did not reach the PDF.");
  return applyPermanentPdfRedactions({
    // Survey reads its page-mirror tag from the bytes, so nothing is packed.
    annotatedPdfBytes: await doc.save({ addDefaultPage: false, useObjectStreams: false }),
    annotationsByPage,
    onProgress,
  });
}

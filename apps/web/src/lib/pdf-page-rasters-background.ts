import type { PdfPageRasterTarget } from "./pdf-page-rasters";

/**
 * Fire and forget, for callers that have just finished an upload. The PDF code
 * loads only here, so pages that can start an upload stay small.
 */
export function savePdfPageRastersInBackground(file: File, target: PdfPageRasterTarget) {
  if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") return;
  void import("./pdf-page-rasters")
    .then(({ savePdfPageRasters }) => savePdfPageRasters(file, target))
    .catch(() => undefined);
}

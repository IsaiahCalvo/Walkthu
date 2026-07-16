import type { ExportAnnotationsByPage } from "./export-annotation";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import { PdfExportError } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";

export type PdfExportSnapshotByteBudget = {
  consumeJson(value: unknown): void;
};

export function createPdfExportSnapshotByteBudget(): PdfExportSnapshotByteBudget {
  let consumedBytes = 0;
  return {
    consumeJson(value) {
      let bytes: number;
      try {
        bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
      } catch {
        throw new PdfExportError("The confirmed PDF snapshot data is invalid.");
      }
      if (
        !Number.isSafeInteger(bytes) ||
        bytes < 0 ||
        consumedBytes + bytes > PDF_EXPORT_LIMITS.maxSnapshotJsonBytes
      ) {
        throw new PdfExportError(
          "The confirmed PDF snapshot data is too large to export safely.",
        );
      }
      consumedBytes += bytes;
    },
  };
}

export function assertCombinedPdfExportSnapshotBounds(
  annotationsByPage: ExportAnnotationsByPage,
  importedEdits: readonly ConfirmedImportedPdfAnnotationEdit[],
): void {
  const savedCount = Object.values(annotationsByPage).reduce(
    (sum, annotations) => sum + annotations.length,
    0,
  );
  if (savedCount + importedEdits.length > PDF_EXPORT_LIMITS.maxAnnotations) {
    throw new PdfExportError(
      `This PDF has more than ${PDF_EXPORT_LIMITS.maxAnnotations} annotation records and is too large to export safely.`,
    );
  }
  let bytes: number;
  try {
    bytes = new TextEncoder().encode(
      JSON.stringify([annotationsByPage, importedEdits]),
    ).byteLength;
  } catch {
    throw new PdfExportError("The confirmed PDF snapshot data is invalid.");
  }
  if (bytes > PDF_EXPORT_LIMITS.maxSnapshotJsonBytes) {
    throw new PdfExportError(
      "The confirmed PDF snapshot data is too large to export safely.",
    );
  }
}

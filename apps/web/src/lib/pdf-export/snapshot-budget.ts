import type { ExportAnnotationsByPage } from "./export-annotation";
import type { ConfirmedImportedPdfAnnotationEdit } from "./imported-edit-snapshot";
import { PdfExportError } from "./errors";
import {
  PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION,
  PDF_EXPORT_LIMITS,
} from "./limits";

export type PdfExportSnapshotByteBudget = {
  readonly remainingBytes: number;
  consumeBytes(bytes: number): void;
  consumeJson(value: unknown): void;
};

export function createPdfExportSnapshotByteBudget(): PdfExportSnapshotByteBudget {
  let consumedBytes = 0;
  const consumeBytes = (bytes: number) => {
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
  };
  return {
    get remainingBytes() {
      return PDF_EXPORT_LIMITS.maxSnapshotJsonBytes - consumedBytes;
    },
    consumeBytes,
    consumeJson(value) {
      let bytes: number;
      try {
        bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength;
      } catch {
        throw new PdfExportError("The confirmed PDF snapshot data is invalid.");
      }
      consumeBytes(bytes);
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
  if (
    savedCount * PDF_EXPORT_GENERATED_OBJECTS_PER_ANNOTATION >
    PDF_EXPORT_LIMITS.maxGeneratedObjects
  ) {
    throw new PdfExportError("The export would create too many PDF objects.");
  }
  let bytes: number;
  try {
    bytes = new TextEncoder().encode(
      // Node photos have their own limits (node-photo-export.ts) and are
      // bytes, not snapshot data.
      JSON.stringify([annotationsByPage, importedEdits], (key, value) =>
        key === "photos" && Array.isArray(value) ? undefined : value),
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

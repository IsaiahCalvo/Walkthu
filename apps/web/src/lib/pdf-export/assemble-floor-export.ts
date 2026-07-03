// Assemble a single floor's export payload from the viewer's stored annotation
// records. The viewer holds annotations keyed by `${floorId}:${pageIndex}`
// (0-indexed pages); the bake pipeline wants a 1-indexed page map of
// normalized ExportAnnotations. This module bridges the two and stays pure so
// the wiring hook is trivial and testable.

import { mapSourceAnnotations, type ExportSourceAnnotation } from "./annotation-mapping";
import type { ExportAnnotationsByPage } from "./export-annotation";

/** The subset of an AnnotationRecord this module needs (read-model shape). */
export type FloorExportAnnotationRecord = {
  id: string;
  floor_id: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: ExportSourceAnnotation["stroke"];
};

/**
 * Build a 1-indexed ExportAnnotationsByPage for one floor from the viewer's
 * `${floorId}:${pageIndex}` annotation map. Records for other floors are
 * ignored; unmappable strokes are dropped by mapSourceAnnotations.
 */
export function assembleFloorExportAnnotations(
  annotationsByPageKey: Record<string, FloorExportAnnotationRecord[]>,
  floorId: string,
): ExportAnnotationsByPage {
  const byPage: ExportAnnotationsByPage = {};
  for (const records of Object.values(annotationsByPageKey)) {
    for (const record of records) {
      if ((record.floor_id ?? null) !== floorId) continue;
      const pageNumber = record.pageIndex + 1; // 0-indexed → 1-indexed
      if (!Number.isInteger(pageNumber) || pageNumber < 1) continue;
      const source: ExportSourceAnnotation = {
        id: record.id,
        kind: record.kind,
        stroke: record.stroke,
      };
      const [mapped] = mapSourceAnnotations([source]);
      if (!mapped) continue;
      (byPage[pageNumber] ??= []).push(mapped);
    }
  }
  return byPage;
}

/** True when a floor has at least one exportable annotation. */
export function floorHasExportableAnnotations(
  annotationsByPageKey: Record<string, FloorExportAnnotationRecord[]>,
  floorId: string,
): boolean {
  const byPage = assembleFloorExportAnnotations(annotationsByPageKey, floorId);
  return Object.values(byPage).some((list) => list.length > 0);
}

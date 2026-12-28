import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { mapSourceAnnotations } from "./annotation-mapping";
import type { ExportAnnotationsByPage } from "./export-annotation";
import { PdfExportError } from "./errors";
import type { MarkMade } from "./mark-made";

export type FloorExportAnnotationRecord = {
  id: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
  revision: number;
  /** Who drew it, and when; a no-account file has no owner. */
  ownerId?: string;
  createdAt?: string;
};

export function assembleFloorExportAnnotations(
  records: ReadonlyArray<FloorExportAnnotationRecord>,
  floorId: string,
  /** Layers (Nightly): marks on hidden layers are left out. */
  leaveOut?: (record: FloorExportAnnotationRecord) => boolean,
  madeOf?: (record: FloorExportAnnotationRecord) => MarkMade,
): ExportAnnotationsByPage {
  const byPage: ExportAnnotationsByPage = {};
  for (const record of records) {
    if (record.floorId !== floorId) {
      throw new PdfExportError("The annotation snapshot changed plans during export.");
    }
    const pageNumber = record.pageIndex + 1;
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new PdfExportError("The annotation snapshot contains an invalid page.");
    }
    if (leaveOut?.(record)) continue;
    const mapped = mapSourceAnnotations([
      { id: record.id, kind: record.kind, stroke: record.stroke, floorId: record.floorId },
    ]);
    const made = madeOf?.(record);
    if (made) for (const part of mapped) part.made = made;
    if (mapped.length > 0) (byPage[pageNumber] ??= []).push(...mapped);
  }
  return byPage;
}

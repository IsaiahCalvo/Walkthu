import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { mapSourceAnnotations } from "./annotation-mapping";
import type { ExportAnnotationsByPage } from "./export-annotation";
import { PdfExportError } from "./errors";

export type FloorExportAnnotationRecord = {
  id: string;
  walkthroughId: string;
  floorId: string;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
  revision: number;
};

export function assembleFloorExportAnnotations(
  records: ReadonlyArray<FloorExportAnnotationRecord>,
  floorId: string,
): ExportAnnotationsByPage {
  const byPage: ExportAnnotationsByPage = {};
  const sourcesByPage = new Map<number, FloorExportAnnotationRecord[]>();
  for (const record of records) {
    if (record.floorId !== floorId) {
      throw new PdfExportError("The annotation snapshot changed floors during export.");
    }
    const pageNumber = record.pageIndex + 1;
    if (!Number.isInteger(pageNumber) || pageNumber < 1) {
      throw new PdfExportError("The annotation snapshot contains an invalid page.");
    }
    const rows=sourcesByPage.get(pageNumber)??[];
    rows.push(record);sourcesByPage.set(pageNumber,rows);
  }
  for(const [pageNumber,rows] of sourcesByPage){
    const mapped=mapSourceAnnotations(rows);
    if(mapped.length)byPage[pageNumber]=mapped;
  }
  return byPage;
}

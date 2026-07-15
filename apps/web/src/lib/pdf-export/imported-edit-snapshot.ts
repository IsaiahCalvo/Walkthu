import {
  encodedImportedPdfAnnotationEditBytes,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX,
  isImportedPdfAnnotationEditUuid,
  parsePersistedImportedPdfAnnotationEdit,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";

const PDFJS_INDIRECT_ANNOTATION_ID = /^[1-9]\d*R\d*$/;

type QueryResult = { data: unknown[] | null; error: unknown };
type ImportedEditQuery = PromiseLike<QueryResult> & {
  eq(column: string, value: string): ImportedEditQuery;
  order(column: string, options: { ascending: boolean }): ImportedEditQuery;
  limit(count: number): ImportedEditQuery;
  abortSignal(signal: AbortSignal): ImportedEditQuery;
};
type ImportedEditClient = {
  from(table: "imported_pdf_annotation_edits"): {
    select(columns: string): ImportedEditQuery;
  };
};

export type ConfirmedImportedPdfAnnotationEdit =
  PersistedImportedPdfAnnotationEdit & {
    walkthroughId: string;
    floorId: string;
    assetId: string;
    sourceAssetId: string;
    pageIndex: number;
  };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function fetchConfirmedImportedPdfAnnotationEditSnapshot({
  client,
  walkthroughId,
  floorId,
  assetId,
  sourceAssetId,
  signal,
}: {
  client: unknown;
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  signal: AbortSignal;
}): Promise<ConfirmedImportedPdfAnnotationEdit[]> {
  if (
    !isImportedPdfAnnotationEditUuid(walkthroughId) ||
    !isImportedPdfAnnotationEditUuid(floorId) ||
    !isImportedPdfAnnotationEditUuid(assetId) ||
    !isImportedPdfAnnotationEditUuid(sourceAssetId)
  ) {
    throw new PdfExportError("The active PDF identity is invalid.");
  }
  throwIfPdfExportAborted(signal);

  const query = (client as ImportedEditClient)
    .from("imported_pdf_annotation_edits")
    .select(
      "walkthrough_id,floor_id,asset_id,source_asset_id,page_index,source_annotation_id,left_pct,top_pct,width_pct,height_pct,rotation_deg,hidden,revision,updated_at",
    )
    .eq("walkthrough_id", walkthroughId)
    .eq("floor_id", floorId)
    .eq("asset_id", assetId)
    .eq("source_asset_id", sourceAssetId)
    .order("page_index", { ascending: true })
    .order("source_annotation_id", { ascending: true })
    .limit(PDF_EXPORT_LIMITS.maxAnnotations + 1)
    .abortSignal(signal);
  const { data, error } = await query;
  throwIfPdfExportAborted(signal);
  if (error || !Array.isArray(data)) {
    throw new PdfExportError(
      "Could not load confirmed imported PDF edits for this PDF.",
    );
  }
  if (data.length > PDF_EXPORT_LIMITS.maxAnnotations) {
    throw new PdfExportError(
      `This PDF has more than ${PDF_EXPORT_LIMITS.maxAnnotations} imported annotation edits and is too large to export safely.`,
    );
  }

  const identities = new Set<string>();
  let totalJsonBytes = 0;
  return data.map((row) => {
    if (
      !isRecord(row) ||
      row.walkthrough_id !== walkthroughId ||
      row.floor_id !== floorId ||
      row.asset_id !== assetId ||
      row.source_asset_id !== sourceAssetId ||
      !Number.isInteger(row.page_index) ||
      Number(row.page_index) < 0 ||
      Number(row.page_index) > IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX
    ) {
      throw new PdfExportError("Confirmed imported PDF edits contain invalid data.");
    }
    const parsed = parsePersistedImportedPdfAnnotationEdit({
      sourceId: row.source_annotation_id,
      box: {
        leftPct: row.left_pct,
        topPct: row.top_pct,
        widthPct: row.width_pct,
        heightPct: row.height_pct,
      },
      rotationDeg: row.rotation_deg,
      hidden: row.hidden,
      revision: row.revision,
      updatedAt: row.updated_at,
    });
    if (!parsed) {
      throw new PdfExportError("Confirmed imported PDF edits contain invalid data.");
    }
    if (!PDFJS_INDIRECT_ANNOTATION_ID.test(parsed.sourceId)) {
      throw new PdfExportError(
        "An imported PDF edit does not have an exact source annotation identity.",
      );
    }
    const identity = `${row.page_index}:${parsed.sourceId}`;
    if (identities.has(identity)) {
      throw new PdfExportError("Confirmed imported PDF edits contain duplicates.");
    }
    identities.add(identity);
    totalJsonBytes += encodedImportedPdfAnnotationEditBytes(row);
    if (totalJsonBytes > PDF_EXPORT_LIMITS.maxSnapshotJsonBytes) {
      throw new PdfExportError(
        "The imported PDF edit data is too large to export safely.",
      );
    }
    return {
      walkthroughId,
      floorId,
      assetId,
      sourceAssetId,
      pageIndex: Number(row.page_index),
      ...parsed,
    };
  });
}

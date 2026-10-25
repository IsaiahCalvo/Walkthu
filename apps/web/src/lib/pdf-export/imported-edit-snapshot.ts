import {
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX,
  isImportedPdfAnnotationEditUuid,
  parsePersistedImportedPdfAnnotationEdit,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";
import {
  createPdfExportSnapshotByteBudget,
  type PdfExportSnapshotByteBudget,
} from "./snapshot-budget";
import {
  fetchBoundedPdfSnapshotRows,
  type PdfExportSnapshotTransport,
} from "./snapshot-stream";

const PDFJS_INDIRECT_ANNOTATION_ID = /^[1-9]\d*R\d*$/;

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
  transport,
  walkthroughId,
  floorId,
  assetId,
  sourceAssetId,
  signal,
  byteBudget,
}: {
  transport: PdfExportSnapshotTransport;
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  signal: AbortSignal;
  byteBudget?: PdfExportSnapshotByteBudget;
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

  const activeBudget = byteBudget ?? createPdfExportSnapshotByteBudget();
  const url = new URL(
    "/rest/v1/imported_pdf_annotation_edits",
    transport.supabaseUrl,
  );
  url.searchParams.set(
    "select",
    "walkthrough_id,floor_id,asset_id,source_asset_id,page_index,source_annotation_id,left_pct,top_pct,width_pct,height_pct,rotation_deg,hidden,style,copy_source_id,copy_origin,revision,updated_at",
  );
  url.searchParams.set("walkthrough_id", `eq.${walkthroughId}`);
  url.searchParams.set("floor_id", `eq.${floorId}`);
  url.searchParams.set("asset_id", `eq.${assetId}`);
  url.searchParams.set("source_asset_id", `eq.${sourceAssetId}`);
  url.searchParams.set("order", "page_index.asc,source_annotation_id.asc");
  url.searchParams.set(
    "limit",
    String(PDF_EXPORT_LIMITS.maxAnnotations + 1),
  );
  const data = await fetchBoundedPdfSnapshotRows({
    url,
    accessToken: transport.accessToken,
    publishableKey: transport.publishableKey,
    signal,
    byteBudget: activeBudget,
    fetchImpl: transport.fetchImpl,
    failureMessage: "Could not load confirmed imported PDF edits for this PDF.",
  });
  throwIfPdfExportAborted(signal);
  if (data.length > PDF_EXPORT_LIMITS.maxAnnotations) {
    throw new PdfExportError(
      `This PDF has more than ${PDF_EXPORT_LIMITS.maxAnnotations} imported annotation edits and is too large to export safely.`,
    );
  }

  const identities = new Set<string>();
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
      ...(row.style?{style:row.style}:{}),
      ...(row.copy_source_id?{copySourceId:row.copy_source_id}:{}),
      ...(row.copy_origin?{copyOrigin:row.copy_origin}:{}),
      revision: row.revision,
      updatedAt: row.updated_at,
    });
    if (!parsed) {
      throw new PdfExportError("Confirmed imported PDF edits contain invalid data.");
    }
    if (!PDFJS_INDIRECT_ANNOTATION_ID.test(parsed.sourceId) && !(parsed.copySourceId&&PDFJS_INDIRECT_ANNOTATION_ID.test(parsed.copySourceId))) {
      throw new PdfExportError(
        "An imported PDF edit does not have an exact source annotation identity.",
      );
    }
    const identity = `${row.page_index}:${parsed.sourceId}`;
    if (identities.has(identity)) {
      throw new PdfExportError("Confirmed imported PDF edits contain duplicates.");
    }
    identities.add(identity);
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

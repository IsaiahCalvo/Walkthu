import { normalizeAnnotationStroke, sortByStackOrder } from "@/lib/annotation-mutation";
import type { FloorExportAnnotationRecord } from "./assemble-floor-export";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";
import {
  createPdfExportSnapshotByteBudget,
  type PdfExportSnapshotByteBudget,
} from "./snapshot-budget";
import {
  fetchAllBoundedPdfSnapshotRows,
  type PdfExportSnapshotTransport,
} from "./snapshot-stream";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export async function fetchConfirmedFloorAnnotationSnapshot({
  transport,
  walkthroughId,
  floorId,
  signal,
  byteBudget,
}: {
  transport: PdfExportSnapshotTransport;
  walkthroughId: string;
  floorId: string;
  signal: AbortSignal;
  byteBudget?: PdfExportSnapshotByteBudget;
}): Promise<FloorExportAnnotationRecord[]> {
  if (!isUuid(walkthroughId) || !isUuid(floorId)) {
    throw new PdfExportError("The active PDF identity is invalid.");
  }
  throwIfPdfExportAborted(signal);

  const activeBudget = byteBudget ?? createPdfExportSnapshotByteBudget();
  const url = new URL("/rest/v1/annotations", transport.supabaseUrl);
  url.searchParams.set(
    "select",
    "id,walkthrough_id,floor_id,page_index,kind,stroke,version,updated_at,owner_id,created_at",
  );
  url.searchParams.set("walkthrough_id", `eq.${walkthroughId}`);
  url.searchParams.set("floor_id", `eq.${floorId}`);
  url.searchParams.set("deleted_at", "is.null");
  url.searchParams.set("order", "created_at.asc,id.asc");
  const data = await fetchAllBoundedPdfSnapshotRows({
    url,
    maxRows: PDF_EXPORT_LIMITS.maxAnnotations,
    accessToken: transport.accessToken,
    publishableKey: transport.publishableKey,
    dbSchema: transport.dbSchema,
    signal,
    byteBudget: activeBudget,
    fetchImpl: transport.fetchImpl,
    failureMessage: "Could not load confirmed annotations for this PDF.",
  });
  throwIfPdfExportAborted(signal);
  if (data.length > PDF_EXPORT_LIMITS.maxAnnotations) {
    throw new PdfExportError(
      `This plan has more than ${PDF_EXPORT_LIMITS.maxAnnotations} annotations and is too large to export safely.`,
    );
  }

  let totalPoints = 0;
  const snapshot: FloorExportAnnotationRecord[] = [];
  for (const row of data) {
    if (
      !isRecord(row) ||
      !isUuid(row.id) ||
      row.walkthrough_id !== walkthroughId ||
      row.floor_id !== floorId ||
      !Number.isInteger(row.page_index) ||
      Number(row.page_index) < 0 ||
      (row.kind !== "pen" && row.kind !== "highlighter") ||
      !Number.isInteger(row.version) ||
      Number(row.version) < 1
    ) {
      throw new PdfExportError("Confirmed annotations contain invalid data.");
    }
    const normalized = normalizeAnnotationStroke(row.stroke);
    if (!normalized.ok) {
      throw new PdfExportError("Confirmed annotations contain unsupported geometry.");
    }
    totalPoints += normalized.points;
    if (totalPoints > PDF_EXPORT_LIMITS.maxPoints) {
      throw new PdfExportError(
        `This plan has more than ${PDF_EXPORT_LIMITS.maxPoints.toLocaleString()} annotation points and is too large to export safely.`,
      );
    }
    snapshot.push({
      id: row.id.toLowerCase(),
      walkthroughId,
      floorId,
      pageIndex: Number(row.page_index),
      kind: row.kind,
      stroke: normalized.value,
      revision: Number(row.version),
      ...(typeof row.owner_id === "string" ? { ownerId: row.owner_id } : {}),
      ...(typeof row.created_at === "string" ? { createdAt: row.created_at } : {}),
    });
  }
  // Bring to front / Send to back: later entries draw on top.
  return sortByStackOrder(snapshot);
}

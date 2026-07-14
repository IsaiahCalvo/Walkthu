import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import type { FloorExportAnnotationRecord } from "./assemble-floor-export";
import { PdfExportError, throwIfPdfExportAborted } from "./errors";
import { PDF_EXPORT_LIMITS } from "./limits";

type QueryResult = { data: unknown[] | null; error: unknown };
type AnnotationQuery = PromiseLike<QueryResult> & {
  eq(column: string, value: string): AnnotationQuery;
  is(column: string, value: null): AnnotationQuery;
  order(column: string, options: { ascending: boolean }): AnnotationQuery;
  limit(count: number): AnnotationQuery;
  abortSignal(signal: AbortSignal): AnnotationQuery;
};
type AnnotationClient = {
  from(table: "annotations"): {
    select(columns: string): AnnotationQuery;
  };
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function utf8Bytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

export async function fetchConfirmedFloorAnnotationSnapshot({
  client,
  walkthroughId,
  floorId,
  signal,
}: {
  client: unknown;
  walkthroughId: string;
  floorId: string;
  signal: AbortSignal;
}): Promise<FloorExportAnnotationRecord[]> {
  if (!isUuid(walkthroughId) || !isUuid(floorId)) {
    throw new PdfExportError("The active PDF identity is invalid.");
  }
  throwIfPdfExportAborted(signal);

  const query = (client as AnnotationClient)
    .from("annotations")
    .select("id,walkthrough_id,floor_id,page_index,kind,stroke,version,updated_at")
    .eq("walkthrough_id", walkthroughId)
    .eq("floor_id", floorId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(PDF_EXPORT_LIMITS.maxAnnotations + 1)
    .abortSignal(signal);
  const { data, error } = await query;
  throwIfPdfExportAborted(signal);
  if (error || !Array.isArray(data)) {
    throw new PdfExportError("Could not load confirmed annotations for this PDF.");
  }
  if (data.length > PDF_EXPORT_LIMITS.maxAnnotations) {
    throw new PdfExportError(
      `This floor has more than ${PDF_EXPORT_LIMITS.maxAnnotations} annotations and is too large to export safely.`,
    );
  }

  let totalPoints = 0;
  let totalJsonBytes = 0;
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
    totalJsonBytes += utf8Bytes(row.stroke);
    if (totalPoints > PDF_EXPORT_LIMITS.maxPoints) {
      throw new PdfExportError(
        `This floor has more than ${PDF_EXPORT_LIMITS.maxPoints.toLocaleString()} annotation points and is too large to export safely.`,
      );
    }
    if (totalJsonBytes > PDF_EXPORT_LIMITS.maxSnapshotJsonBytes) {
      throw new PdfExportError("The annotation data is too large to export safely.");
    }
    snapshot.push({
      id: row.id.toLowerCase(),
      walkthroughId,
      floorId,
      pageIndex: Number(row.page_index),
      kind: row.kind,
      stroke: normalized.value,
      revision: Number(row.version),
    });
  }
  return snapshot;
}

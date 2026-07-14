import { pgrErrorFields } from "./errors";
import { mapAnnotationsByPage, type RawAnnotation } from "./details-mappers";
import { parsePersistedImportedPdfAnnotationEdit } from "@/components/viewer/pdf-imported-annotation-edits";
import type {
  AnnotationRecord,
  ImportedPdfAnnotationEditRecord,
} from "./types";

type QueryResult<T> = { data: T | null; error: unknown };

type QueryBuilder<T> = PromiseLike<QueryResult<T>> & {
  eq(column: string, value: string | number): QueryBuilder<T>;
  is(column: string, value: null): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
};

type TableBuilder<T> = {
  select(columns: string): QueryBuilder<T>;
};

type SupabaseClient = {
  from<T = unknown>(table: string): TableBuilder<T>;
};

export async function loadAnnotationsByPage({
  supabase,
  walkthroughId,
}: {
  supabase: unknown;
  walkthroughId: string;
}): Promise<Record<string, AnnotationRecord[]>> {
  const db = supabase as SupabaseClient;
  const { data: annotationRows, error: annotationsErr } = await db
    .from<RawAnnotation[]>("annotations")
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at")
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });

  if (annotationsErr) {
    console.error("[getWalkthroughDetails:annotations]", {
      walkthroughId,
      ...pgrErrorFields(annotationsErr),
    });
  }

  return mapAnnotationsByPage(annotationRows);
}

export async function loadAnnotationsForPage({
  supabase,
  walkthroughId,
  floorId,
  pageIndex,
}: {
  supabase: unknown;
  walkthroughId: string;
  floorId: string | null;
  pageIndex: number;
}): Promise<AnnotationRecord[]> {
  const db = supabase as SupabaseClient;
  let query = db
    .from<RawAnnotation[]>("annotations")
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at")
    .eq("walkthrough_id", walkthroughId)
    .eq("page_index", pageIndex)
    .is("deleted_at", null);

  query = floorId === null ? query.is("floor_id", null) : query.eq("floor_id", floorId);

  const { data: annotationRows, error: annotationsErr } = await query.order(
    "created_at",
    { ascending: true },
  );

  if (annotationsErr) {
    console.error("[annotations:page]", {
      walkthroughId,
      floorId,
      pageIndex,
      ...pgrErrorFields(annotationsErr),
    });
  }

  return mapAnnotationsByPage(annotationRows)[annotationPageKey(floorId, pageIndex)] ?? [];
}

export type RawImportedPdfAnnotationEdit = {
  asset_id: unknown;
  source_asset_id: unknown;
  page_index: unknown;
  source_annotation_id: unknown;
  left_pct: unknown;
  top_pct: unknown;
  width_pct: unknown;
  height_pct: unknown;
  rotation_deg: unknown;
  hidden: unknown;
  revision: unknown;
  updated_at: unknown;
};

export async function loadImportedPdfAnnotationEditsByAssetPage({
  supabase,
  walkthroughId,
}: {
  supabase: unknown;
  walkthroughId: string;
}): Promise<Record<string, ImportedPdfAnnotationEditRecord[]>> {
  const db = supabase as SupabaseClient;
  const { data, error } = await db
    .from<RawImportedPdfAnnotationEdit[]>("imported_pdf_annotation_edits")
    .select(
      "asset_id, source_asset_id, page_index, source_annotation_id, left_pct, top_pct, width_pct, height_pct, rotation_deg, hidden, revision, updated_at",
    )
    .eq("walkthrough_id", walkthroughId)
    .order("source_annotation_id", { ascending: true });

  if (error) {
    console.error("[getWalkthroughDetails:imported-pdf-annotation-edits]", {
      walkthroughId,
      ...pgrErrorFields(error),
    });
    return {};
  }

  return mapImportedPdfAnnotationEditsByAssetPage(data);
}

export function mapImportedPdfAnnotationEditsByAssetPage(
  rows: RawImportedPdfAnnotationEdit[] | null | undefined,
): Record<string, ImportedPdfAnnotationEditRecord[]> {
  const grouped: Record<string, ImportedPdfAnnotationEditRecord[]> = {};
  for (const row of rows ?? []) {
    if (
      typeof row.asset_id !== "string" ||
      row.asset_id.length === 0 ||
      typeof row.source_asset_id !== "string" ||
      row.source_asset_id.length === 0 ||
      !Number.isInteger(row.page_index) ||
      (row.page_index as number) < 0
    ) {
      continue;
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
    if (!parsed) continue;
    const pageIndex = row.page_index as number;
    const key = importedPdfAnnotationEditPageKey(row.asset_id, pageIndex);
    (grouped[key] ??= []).push({
      assetId: row.asset_id,
      sourceAssetId: row.source_asset_id,
      pageIndex,
      ...parsed,
    });
  }
  return grouped;
}

export function importedPdfAnnotationEditPageKey(
  assetId: string,
  pageIndex: number,
): string {
  return `${assetId}:${pageIndex}`;
}

export type AnnotationPageRequest =
  | { ok: true; floorId: string | null; pageIndex: number }
  | { ok: false; status: 400; error: string };

export function parseAnnotationPageSearchParams(
  searchParams: URLSearchParams,
): AnnotationPageRequest {
  const floorIdParam = searchParams.get("floorId");
  if (!floorIdParam) {
    return { ok: false, status: 400, error: "Missing floorId" };
  }

  const pageIndexParam = searchParams.get("pageIndex");
  if (!pageIndexParam) {
    return { ok: false, status: 400, error: "Missing pageIndex" };
  }

  const pageIndex = Number(pageIndexParam);
  if (!Number.isInteger(pageIndex) || pageIndex < 0) {
    return { ok: false, status: 400, error: "Invalid pageIndex" };
  }

  return {
    ok: true,
    floorId: floorIdParam === "all" ? null : floorIdParam,
    pageIndex,
  };
}

function annotationPageKey(floorId: string | null, pageIndex: number): string {
  return `${floorId ?? "all"}:${pageIndex}`;
}

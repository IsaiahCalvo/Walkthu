import { readCuePages } from "@/lib/transcript-cue-pages";
import { pgrErrorFields } from "./errors";
import { mapAnnotationsByPage, type RawAnnotation } from "./details-mappers";
import {
  isImportedPdfAnnotationEditPageIndex,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_READ_ROWS,
  isImportedPdfAnnotationEditUuid,
  parsePersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import type {
  AnnotationRecord,
  ImportedPdfAnnotationEditRecord,
} from "./types";

type QueryResult<T> = { data: T | null; error: unknown };

type QueryBuilder<T> = PromiseLike<QueryResult<T>> & {
  eq(column: string, value: string | number): QueryBuilder<T>;
  is(column: string, value: null): QueryBuilder<T>;
  range(start: number, end: number): QueryBuilder<T>;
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
  const { data: annotationRows, error: annotationsErr } = await readCuePages<RawAnnotation>((start, end) =>
    db
      .from<RawAnnotation[]>("annotations")
      .select("id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at, created_at, owner_id")
      .eq("walkthrough_id", walkthroughId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(start, end),
  );

  if (annotationsErr) {
    console.error("[getWalkthroughDetails:annotations]", {
      walkthroughId,
      ...pgrErrorFields(annotationsErr),
    });
    // An empty answer would show a page as if nothing were drawn on it.
    throw new Error("Could not read the annotations.");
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
  const { data: annotationRows, error: annotationsErr } = await readCuePages<RawAnnotation>((start, end) => {
    const query = db
      .from<RawAnnotation[]>("annotations")
      .select("id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at, created_at, owner_id")
      .eq("walkthrough_id", walkthroughId)
      .eq("page_index", pageIndex)
      .is("deleted_at", null);
    return (floorId === null ? query.is("floor_id", null) : query.eq("floor_id", floorId))
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(start, end);
  });

  if (annotationsErr) {
    console.error("[annotations:page]", {
      walkthroughId,
      floorId,
      pageIndex,
      ...pgrErrorFields(annotationsErr),
    });
    // An empty answer would show a page as if nothing were drawn on it.
    throw new Error("Could not read the annotations.");
  }

  return mapAnnotationsByPage(annotationRows)[annotationPageKey(floorId, pageIndex)] ?? [];
}

export type RawImportedPdfAnnotationEdit = {
  walkthrough_id: unknown;
  floor_id: unknown;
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
  copy_source_id?: unknown;
  copy_origin?: unknown;
  style?: unknown;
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
  const { data, error } = await readCuePages<RawImportedPdfAnnotationEdit>((start, end) => db
    .from<RawImportedPdfAnnotationEdit[]>("imported_pdf_annotation_edits")
    .select(
      "walkthrough_id, floor_id, asset_id, source_asset_id, page_index, source_annotation_id, left_pct, top_pct, width_pct, height_pct, rotation_deg, hidden, style, copy_source_id, copy_origin, revision, updated_at",
    )
    .eq("walkthrough_id", walkthroughId)
    .order("asset_id", { ascending: true })
    .order("page_index", { ascending: true })
    .order("source_annotation_id", { ascending: true })
    .range(start, end), IMPORTED_PDF_ANNOTATION_EDIT_MAX_READ_ROWS);

  if (error) {
    console.error("[getWalkthroughDetails:imported-pdf-annotation-edits]", {
      walkthroughId,
      ...pgrErrorFields(error),
    });
    return {};
  }

  return mapImportedPdfAnnotationEditsByAssetPage(data, walkthroughId);
}

export function mapImportedPdfAnnotationEditsByAssetPage(
  rows: RawImportedPdfAnnotationEdit[] | null | undefined,
  expectedWalkthroughId: string,
): Record<string, ImportedPdfAnnotationEditRecord[]> {
  if (
    !Array.isArray(rows) ||
    rows.length > IMPORTED_PDF_ANNOTATION_EDIT_MAX_READ_ROWS ||
    !isImportedPdfAnnotationEditUuid(expectedWalkthroughId)
  ) {
    return {};
  }
  const grouped: Record<string, ImportedPdfAnnotationEditRecord[]> = {};
  const identities = new Set<string>();
  for (const row of rows) {
    if (
      row.walkthrough_id !== expectedWalkthroughId ||
      !isImportedPdfAnnotationEditUuid(row.floor_id) ||
      !isImportedPdfAnnotationEditUuid(row.asset_id) ||
      !isImportedPdfAnnotationEditUuid(row.source_asset_id) ||
      !isImportedPdfAnnotationEditPageIndex(row.page_index)
    ) {
      return {};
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
      ...(row.copy_origin == null ? {} : { copyOrigin: row.copy_origin }),
    ...(row.copy_source_id == null ? {} : {copySourceId: row.copy_source_id}),
      ...(row.style === undefined ? {} : { style: row.style }),
      revision: row.revision,
      updatedAt: row.updated_at,
    });
    if (!parsed) return {};
    const pageIndex = row.page_index as number;
    const identity = `${row.asset_id}:${pageIndex}:${parsed.sourceId}`;
    if (identities.has(identity)) return {};
    identities.add(identity);
    const key = importedPdfAnnotationEditPageKey(row.asset_id, pageIndex);
    (grouped[key] ??= []).push({
      walkthroughId: expectedWalkthroughId,
      floorId: row.floor_id,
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

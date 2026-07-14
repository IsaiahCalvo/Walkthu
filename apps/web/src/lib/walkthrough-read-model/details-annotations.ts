import { pgrErrorFields } from "./errors";
import { mapAnnotationsByPage, type RawAnnotation } from "./details-mappers";
import type { AnnotationRecord } from "./types";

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
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at")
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
    .select("id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at")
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

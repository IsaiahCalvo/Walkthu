"use server";

import { samePdf } from "@/lib/imported-copy-origin";
import { isDeepStrictEqual } from "node:util";
import { requireUser } from "@/lib/auth";
import {
  encodedImportedPdfAnnotationEditBytes,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH,
  isImportedPdfAnnotationEditPageIndex,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAYLOAD_BYTES,
  IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON,
  isImportedPdfAnnotationEditUuid,
  parsePersistedImportedPdfAnnotationEdit,
  validateImportedPdfAnnotationEditProposal,
  type ImportedPdfAnnotationConflictState,
  type ImportedPdfAnnotationEditProposal,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { isRevisionConflictCode } from "@/lib/postgres-conflict";

export type CommitImportedPdfAnnotationEditsInput = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
  mutationId: string;
  edits: ImportedPdfAnnotationEditProposal[];
};

export type CommitImportedPdfAnnotationEditsResult =
  | {
      ok: true;
      idempotent: boolean;
      edits: PersistedImportedPdfAnnotationEdit[];
    }
  | {
      ok: false;
      conflict: true;
      reason: string;
      currentEdits: ImportedPdfAnnotationConflictState[];
    }
  | { ok: false; reason: string };

type CommitRpcRow = {
  status?: unknown;
  walkthrough_id?: unknown;
  floor_id?: unknown;
  asset_id?: unknown;
  source_asset_id?: unknown;
  page_index?: unknown;
  source_id?: unknown;
  present?: unknown;
  left_pct?: unknown;
  top_pct?: unknown;
  width_pct?: unknown;
  height_pct?: unknown;
  rotation_deg?: unknown;
  hidden?: unknown;
  copy_source_id?: unknown;
  copy_origin?: unknown;
  style?: unknown;
  revision?: unknown;
  updated_at?: unknown;
};

function validateInput(
  input: CommitImportedPdfAnnotationEditsInput,
): string | null {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    !hasExactInputKeys(input) ||
    !isImportedPdfAnnotationEditUuid(input.walkthroughId) ||
    !isImportedPdfAnnotationEditUuid(input.floorId) ||
    !isImportedPdfAnnotationEditUuid(input.assetId) ||
    !isImportedPdfAnnotationEditUuid(input.sourceAssetId) ||
    !isImportedPdfAnnotationEditUuid(input.mutationId) ||
    !isImportedPdfAnnotationEditPageIndex(input.pageIndex)
  ) {
    return "Invalid edit scope.";
  }
  if (
    !Array.isArray(input.edits) ||
    input.edits.length < 1 ||
    input.edits.length > IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH ||
    encodedImportedPdfAnnotationEditBytes(input.edits) >
      IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAYLOAD_BYTES
  ) {
    return "Invalid edit batch.";
  }
  const sourceIds = new Set<string>();
  for (const edit of input.edits) {
    const validationError = validateImportedPdfAnnotationEditProposal(edit);
    if (validationError) return validationError;
    if (edit.copyOrigin && !samePdf(input, edit.copyOrigin)) return "Invalid copy scope.";
    if (sourceIds.has(edit.sourceId)) return "Duplicate edit source id.";
    sourceIds.add(edit.sourceId);
  }
  return null;
}

function hasExactInputKeys(input: object): boolean {
  const expected = [
    "walkthroughId",
    "floorId",
    "assetId",
    "sourceAssetId",
    "pageIndex",
    "mutationId",
    "edits",
  ];
  const keys = Object.keys(input);
  return (
    keys.length === expected.length &&
    expected.every((key) => Object.prototype.hasOwnProperty.call(input, key))
  );
}

function hasExactScope(
  row: CommitRpcRow,
  input: CommitImportedPdfAnnotationEditsInput,
  requestedSources: ReadonlySet<string>,
): row is CommitRpcRow & { source_id: string } {
  return (
    row.walkthrough_id === input.walkthroughId &&
    row.floor_id === input.floorId &&
    row.asset_id === input.assetId &&
    row.source_asset_id === input.sourceAssetId &&
    row.page_index === input.pageIndex &&
    typeof row.source_id === "string" &&
    requestedSources.has(row.source_id)
  );
}

function parsePresentRow(
  row: CommitRpcRow & { source_id: string },
): PersistedImportedPdfAnnotationEdit | null {
  if (row.present !== true) return null;
  return parsePersistedImportedPdfAnnotationEdit({
    sourceId: row.source_id,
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
}

function isExactCommittedEdit(
  edit: PersistedImportedPdfAnnotationEdit,
  requested: ImportedPdfAnnotationEditProposal,
): boolean {
  return (
    edit.sourceId === requested.sourceId &&
    edit.revision === requested.expectedRevision + 1 &&
    edit.box.leftPct === requested.box.leftPct &&
    edit.box.topPct === requested.box.topPct &&
    edit.box.widthPct === requested.box.widthPct &&
    edit.box.heightPct === requested.box.heightPct &&
    edit.rotationDeg === requested.rotationDeg &&
    edit.hidden === requested.hidden &&
    edit.copySourceId === requested.copySourceId &&
    isDeepStrictEqual(edit.copyOrigin, requested.copyOrigin) &&
    (requested.style === undefined || isDeepStrictEqual(edit.style, requested.style))
  );
}

function parseConflictRow(
  row: CommitRpcRow & { source_id: string },
): ImportedPdfAnnotationConflictState | null {
  if (row.present === true) {
    const edit = parsePresentRow(row);
    return edit
      ? { sourceId: row.source_id, present: true, revision: edit.revision, edit }
      : null;
  }
  if (
    row.present !== false ||
    row.revision !== 0 ||
    row.left_pct !== null ||
    row.top_pct !== null ||
    row.width_pct !== null ||
    row.height_pct !== null ||
    row.rotation_deg !== null ||
    row.hidden !== null ||
    row.updated_at !== null
  ) {
    return null;
  }
  return { sourceId: row.source_id, present: false, revision: 0 };
}

export async function commitImportedPdfAnnotationEditsAction(
  input: CommitImportedPdfAnnotationEditsInput,
): Promise<CommitImportedPdfAnnotationEditsResult> {
  const validationError = validateInput(input);
  if (validationError) return { ok: false, reason: validationError };

  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };

  const flatEdits = input.edits.map((edit) => ({
    sourceId: edit.sourceId,
    expectedRevision: edit.expectedRevision,
    ...edit.box,
    rotationDeg: edit.rotationDeg,
    hidden: edit.hidden,
  }));
  const styled = input.edits.some((edit) => edit.style !== undefined || edit.copySourceId !== undefined);
  const { floorId, assetId, sourceAssetId, pageIndex } = input;
  const scope = { floorId, assetId, sourceAssetId, pageIndex };
  async function loadCurrent(sourceIds: string[]) {
    const { data, error } = await supabase.from("imported_pdf_annotation_edits")
      .select("source_annotation_id, left_pct, top_pct, width_pct, height_pct, rotation_deg, hidden, style, copy_source_id, copy_origin, revision, updated_at")
      .eq("walkthrough_id", input.walkthroughId).eq("floor_id", floorId)
      .eq("asset_id", assetId).eq("source_asset_id", sourceAssetId)
      .eq("page_index", pageIndex).in("source_annotation_id", sourceIds);
    if (error || !Array.isArray(data)) throw new Error("Could not load current edits.");
    const current = new Map<string, PersistedImportedPdfAnnotationEdit>();
    for (const row of data) {
      const parsed = parsePresentRow({ ...row, source_id: row.source_annotation_id, present: true });
      if (!parsed || !sourceIds.includes(parsed.sourceId) || current.has(parsed.sourceId)) {
        throw new Error("Could not confirm current edits.");
      }
      current.set(parsed.sourceId, parsed);
    }
    return current;
  }

  let rpcResult: { data: unknown; error: unknown };
  try {
    if (styled) {
      const preserve = input.edits.filter((edit) => edit.style === undefined && edit.expectedRevision > 0);
      const current = preserve.length ? await loadCurrent(preserve.map((edit) => edit.sourceId)) : undefined;
      const edits = flatEdits.map((edit, i) => ({
        ...edit,
        style: input.edits[i]!.style ?? current?.get(edit.sourceId)?.style ?? {},
        copySourceId: input.edits[i]!.copySourceId ?? null,
        ...(input.edits[i]!.copyOrigin ? { copyOrigin: input.edits[i]!.copyOrigin } : {}),
      }));
      const { data, error } = await supabase.rpc("commit_selected_annotation_edits", {
        p_walkthrough_id: input.walkthroughId,
        p_mutation_id: input.mutationId,
        p_native_operations: [],
        p_imported_groups: [{ ...scope, edits }],
      });
      if (isRevisionConflictCode(error?.code)) {
        const latest = await loadCurrent(flatEdits.map((edit) => edit.sourceId));
        const currentEdits: ImportedPdfAnnotationConflictState[] = flatEdits.map(({ sourceId }) => {
          const edit = latest.get(sourceId);
          return edit ? { sourceId, present: true, revision: edit.revision, edit } : { sourceId, present: false, revision: 0 };
        });
        return { ok: false, conflict: true, reason: "Imported PDF annotations changed. Try again.", currentEdits };
      }
      const group = data?.imported?.[0];
      if (error || data?.imported?.length !== 1 || !isDeepStrictEqual(group?.scope, scope)) {
        return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
      }
      rpcResult = { data: group.rows, error: null };
    } else {
      rpcResult = await supabase.rpc("commit_imported_pdf_annotation_edits", {
        p_actor_id: user.id,
        p_walkthrough_id: input.walkthroughId,
        p_floor_id: floorId,
        p_asset_id: assetId,
        p_source_asset_id: sourceAssetId,
        p_page_index: pageIndex,
        p_mutation_id: input.mutationId,
        p_edits: flatEdits,
      });
    }
  } catch {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }

  if (rpcResult.error || !Array.isArray(rpcResult.data)) {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }
  const rawRows = rpcResult.data;
  if (
    rawRows.length !== input.edits.length ||
    rawRows.some(
      (row) => !row || typeof row !== "object" || Array.isArray(row),
    )
  ) {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }
  const rows = rawRows as CommitRpcRow[];
  const statuses = new Set(rows.map((row) => row.status));
  const status = rows[0]?.status;
  if (
    statuses.size !== 1 ||
    (status !== "committed" &&
      status !== "idempotent" &&
      status !== "conflict")
  ) {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }

  const requestedSources = new Set(input.edits.map((edit) => edit.sourceId));
  const requestedBySource = new Map(
    input.edits.map((edit) => [edit.sourceId, edit]),
  );
  const scopedRows = rows.filter((row) =>
    hasExactScope(row, input, requestedSources),
  );
  const returnedSources = new Set(scopedRows.map((row) => row.source_id));
  if (
    scopedRows.length !== rows.length ||
    returnedSources.size !== requestedSources.size ||
    Array.from(requestedSources).some(
      (sourceId) => !returnedSources.has(sourceId),
    )
  ) {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }

  if (status === "conflict") {
    const currentEdits = scopedRows.map(parseConflictRow);
    if (currentEdits.some((edit) => edit === null)) {
      return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
    }
    return {
      ok: false,
      conflict: true,
      reason: "Imported PDF annotations changed. Try again.",
      currentEdits: currentEdits as ImportedPdfAnnotationConflictState[],
    };
  }

  const edits = scopedRows.map(parsePresentRow);
  if (
    edits.some((edit) => edit === null) ||
    edits.some((edit) => {
      if (!edit) return true;
      const requested = requestedBySource.get(edit.sourceId);
      return !requested || !isExactCommittedEdit(edit, requested);
    })
  ) {
    return { ok: false, reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON };
  }
  return {
    ok: true,
    idempotent: status === "idempotent",
    edits: edits as PersistedImportedPdfAnnotationEdit[],
  };
}

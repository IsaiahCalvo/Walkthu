"use server";
import {commitDrawingHistory} from "@/lib/drawing-history-mutation";
import type {HistoryDirection} from "@/lib/drawing-history";

import {commitSelectedAnnotationEditsAction} from "./selected-annotation-actions";
import { requireUser } from "@/lib/auth";
import {
  encodedImportedPdfAnnotationEditBytes,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH,
  IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX,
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
    !Number.isInteger(input.pageIndex) ||
    input.pageIndex < 0 ||
    input.pageIndex > IMPORTED_PDF_ANNOTATION_EDIT_MAX_PAGE_INDEX ||
    (input.pageIndex>9999&&input.pageIndex<1000001)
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
    edit.hidden === requested.hidden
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
  direction: HistoryDirection = "commit",
): Promise<CommitImportedPdfAnnotationEditsResult> {
  const validationError = validateInput(input);
  if (validationError) return { ok: false, reason: validationError };

  if(input.edits.some(edit=>edit.style!==undefined||edit.copySourceId!==undefined||edit.copyOrigin!==undefined)){
    const result=await commitSelectedAnnotationEditsAction({walkthroughId:input.walkthroughId,mutationId:input.mutationId,operations:[],groups:[{floorId:input.floorId,assetId:input.assetId,sourceAssetId:input.sourceAssetId,pageIndex:input.pageIndex,edits:input.edits}]},direction);
    return result.ok?{ok:true,idempotent:false,edits:result.groups[0]!.edits}:result;
  }
  const user = await requireUser();
  const supabase = await createClient();
  const access = await authorizeWalkthroughAction({
    supabase,
    userId: user.id,
    walkthroughId: input.walkthroughId,
    permission: "write",
  });
  if (!access) return { ok: false, reason: "Walkthrough unavailable." };

  let rpcResult: { data: unknown; error: unknown };
  try {
    rpcResult = await commitDrawingHistory(supabase,"imported",{
      p_actor_id: user.id,
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
      p_source_asset_id: input.sourceAssetId,
      p_page_index: input.pageIndex,
      p_mutation_id: input.mutationId,
      p_edits: input.edits.map((edit) => ({
        sourceId: edit.sourceId,
        expectedRevision: edit.expectedRevision,
        leftPct: edit.box.leftPct,
        topPct: edit.box.topPct,
        widthPct: edit.box.widthPct,
        heightPct: edit.box.heightPct,
        rotationDeg: edit.rotationDeg,
        hidden: edit.hidden,
      })),
    },direction);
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

"use server";

import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import {
  parsePersistedImportedPdfAnnotationEdit,
  validateImportedPdfAnnotationEditProposal,
  type ImportedPdfAnnotationEditProposal,
  type PersistedImportedPdfAnnotationEdit,
} from "@/components/viewer/pdf-imported-annotation-edits";
import { createClient } from "@/utils/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ATOMIC_EDITS = 64;

export type CommitImportedPdfAnnotationEditsInput = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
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
      currentEdits: PersistedImportedPdfAnnotationEdit[];
    }
  | { ok: false; reason: string };

type CommitRpcRow = {
  status?: unknown;
  asset_id?: unknown;
  source_asset_id?: unknown;
  source_id?: unknown;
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
    !UUID_PATTERN.test(input.walkthroughId) ||
    !UUID_PATTERN.test(input.floorId) ||
    !UUID_PATTERN.test(input.assetId) ||
    !UUID_PATTERN.test(input.mutationId) ||
    !Number.isInteger(input.pageIndex) ||
    input.pageIndex < 0
  ) {
    return "Invalid edit scope.";
  }
  if (
    !Array.isArray(input.edits) ||
    input.edits.length < 1 ||
    input.edits.length > MAX_ATOMIC_EDITS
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

function parseRpcRow(
  row: CommitRpcRow,
  assetId: string,
  requestedSources: ReadonlySet<string>,
): PersistedImportedPdfAnnotationEdit | null {
  if (
    row.asset_id !== assetId ||
    typeof row.source_asset_id !== "string" ||
    !UUID_PATTERN.test(row.source_asset_id) ||
    typeof row.source_id !== "string" ||
    !requestedSources.has(row.source_id)
  ) {
    return null;
  }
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

  let rpcResult: { data: unknown; error: unknown };
  try {
    rpcResult = await supabase.rpc("commit_imported_pdf_annotation_edits", {
      p_actor_id: user.id,
      p_walkthrough_id: input.walkthroughId,
      p_floor_id: input.floorId,
      p_asset_id: input.assetId,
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
    });
  } catch {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }

  if (rpcResult.error || !Array.isArray(rpcResult.data)) {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }
  const rows = rpcResult.data as CommitRpcRow[];
  if (rows.length !== input.edits.length) {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }
  const statuses = new Set(rows.map((row) => row.status));
  if (
    statuses.size !== 1 ||
    !["committed", "idempotent", "conflict"].includes(String(rows[0]?.status))
  ) {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }

  const requestedSources = new Set(input.edits.map((edit) => edit.sourceId));
  const returnedSources = new Set(
    rows
      .map((row) => row.source_id)
      .filter((sourceId): sourceId is string => typeof sourceId === "string"),
  );
  if (
    returnedSources.size !== requestedSources.size ||
    Array.from(requestedSources).some(
      (sourceId) => !returnedSources.has(sourceId),
    )
  ) {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }
  const parsedEdits = rows
    .map((row) => parseRpcRow(row, input.assetId, requestedSources))
    .filter(
      (edit): edit is PersistedImportedPdfAnnotationEdit => edit !== null,
    );
  const status = rows[0]?.status;
  if (status === "conflict") {
    return {
      ok: false,
      conflict: true,
      reason: "Annotations changed. Reloaded the latest edits.",
      currentEdits: parsedEdits,
    };
  }
  if (parsedEdits.length !== input.edits.length) {
    return { ok: false, reason: "Could not save imported PDF edits." };
  }
  return {
    ok: true,
    idempotent: status === "idempotent",
    edits: parsedEdits,
  };
}

// Move a no-account PDF into the signed-in account (KAL-673).
//
// The file becomes a walkthrough: the PDF is uploaded the usual way, then its
// layers, page order, marks and moved PDF marks are saved through the same
// server actions the viewer uses. Each step is written to the browser record
// as it lands, so a move cut short carries on in the same walkthrough next
// time. The browser copy is removed only once the account has everything.

import { normalizeAnnotationStroke, type AnnotationMutationResult } from "@/lib/annotation-mutation";
import type { AnnotationLayerState } from "@/lib/annotation-layers";
import type { FormValueRow } from "@/lib/form-values";
import type { PageOrderReference } from "@/lib/page-order";
import type { ImportedPdfAnnotationEditProposal } from "@/lib/imported-pdf-annotation-edit-contract";
import type { DeviceAnnotation, DeviceMove, DeviceWalkthrough } from "./model";

/** What a move needs from the server and the browser. Real ones in `move-to-account-client.ts`. */
export type MoveDeps = {
  upload: (
    file: File,
  ) => Promise<{ ok: true; walkthroughId: string; floorId: string; assetId?: string } | { ok: false; reason: string }>;
  saveLayers: (input: {
    walkthroughId: string;
    expectedRevision: number;
    layers: AnnotationLayerState;
  }) => Promise<{ ok: true } | { ok: false; conflict: true; revision: number } | { ok: false; reason: string }>;
  savePageOrder: (input: {
    walkthroughId: string;
    expectedRevision: number;
    order: PageOrderReference[];
  }) => Promise<{ ok: true } | { ok: false; conflict: true; revision: number } | { ok: false; reason: string }>;
  mutateMarks: (input: unknown) => Promise<AnnotationMutationResult>;
  commitEdits: (input: {
    walkthroughId: string;
    floorId: string;
    assetId: string;
    sourceAssetId: string;
    pageIndex: number;
    mutationId: string;
    edits: ImportedPdfAnnotationEditProposal[];
  }) => Promise<{ ok: boolean }>;
  /** Hands typed form fields to the account's walk. True once they can't be lost. */
  saveFormValues: (walkthroughId: string, rows: FormValueRow[]) => Promise<boolean>;
  readFile: (id: string) => Promise<DeviceWalkthrough | null>;
  readBytes: (id: string) => Promise<ArrayBuffer | null>;
  saveProgress: (id: string, move: DeviceMove) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  newId: () => string;
};

export type MoveResult =
  | { ok: true; walkthroughId: string }
  | { ok: false; reason: string; walkthroughId?: string };

const GONE = "This file is no longer on this device.";
const NOT_SAVED = "Part of this file could not be saved to your account. Your copy on this device is kept. Try again.";

/** Mark batches stay well inside the server's limits (50 changes, 20,000 points, 512 KB). */
const MAX_BATCH_OPERATIONS = 40;
const MAX_BATCH_POINTS = 15_000;
const MAX_BATCH_BYTES = 250_000;

function pointCount(stroke: unknown): number {
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.points : 0;
}

export function markBatches(marks: DeviceAnnotation[]): DeviceAnnotation[][] {
  const batches: DeviceAnnotation[][] = [];
  let batch: DeviceAnnotation[] = [];
  let bytes = 0;
  let points = 0;
  for (const mark of marks) {
    const size = JSON.stringify(mark.stroke).length;
    const count = pointCount(mark.stroke);
    if (
      batch.length > 0 &&
      (batch.length >= MAX_BATCH_OPERATIONS || bytes + size > MAX_BATCH_BYTES || points + count > MAX_BATCH_POINTS)
    ) {
      batches.push(batch);
      batch = [];
      bytes = 0;
      points = 0;
    }
    batch.push(mark);
    bytes += size;
    points += count;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/** The device's page order, pointed at the account's plan and file. */
export function accountPageOrder(order: PageOrderReference[], move: DeviceMove): PageOrderReference[] {
  return order.map((page) => ({ ...page, floorId: move.floorId, assetId: move.assetId }));
}

function createOperations(marks: DeviceAnnotation[], move: DeviceMove) {
  return marks.map((mark) => ({
    type: "create" as const,
    annotationId: mark.id,
    floorId: mark.floorId === null ? null : move.floorId,
    pageIndex: mark.pageIndex,
    kind: mark.kind,
    stroke: mark.stroke,
  }));
}

/** Save with the revision a new walkthrough starts at; on a clash, once more with the server's. */
async function saveFresh(
  save: (expectedRevision: number) => Promise<{ ok: true } | { ok: false; conflict: true; revision: number } | { ok: false; reason: string }>,
): Promise<boolean> {
  const first = await save(0);
  if (first.ok) return true;
  if ("conflict" in first && first.conflict) return (await save(first.revision)).ok;
  return false;
}

export async function moveDeviceWalkthroughToAccount(id: string, deps: MoveDeps): Promise<MoveResult> {
  const file = await deps.readFile(id);
  if (!file) return { ok: false, reason: GONE };

  let move = file.move ?? null;
  const keep = async (next: DeviceMove) => {
    move = next;
    return deps.saveProgress(id, next);
  };

  if (!move) {
    const bytes = await deps.readBytes(id);
    if (!bytes) return { ok: false, reason: GONE };
    const uploaded = await deps.upload(new File([bytes], file.filename || `${file.name}.pdf`, { type: "application/pdf" }));
    if (!uploaded.ok) return { ok: false, reason: uploaded.reason };
    if (!uploaded.assetId) return { ok: false, reason: NOT_SAVED, walkthroughId: uploaded.walkthroughId };
    const started: DeviceMove = {
      walkthroughId: uploaded.walkthroughId,
      floorId: uploaded.floorId,
      assetId: uploaded.assetId,
      layersSaved: false,
      pageOrderSaved: false,
      marksSaved: [],
      pendingMarks: null,
      editPagesSaved: [],
    };
    // Without this note a second try would upload the file again.
    if (!(await keep(started))) return { ok: false, reason: NOT_SAVED, walkthroughId: started.walkthroughId };
  }
  const current = (): DeviceMove => move as DeviceMove;
  const failed = (): MoveResult => ({ ok: false, reason: NOT_SAVED, walkthroughId: current().walkthroughId });
  const walkthroughId = current().walkthroughId;

  // Layers first: marks name the layer they sit on.
  if (!current().layersSaved) {
    if (file.layers) {
      const saved = await saveFresh((expectedRevision) =>
        deps.saveLayers({ walkthroughId, expectedRevision, layers: file.layers as AnnotationLayerState }),
      );
      if (!saved) return failed();
    }
    if (!(await keep({ ...current(), layersSaved: true }))) return failed();
  }

  // Page order before marks, so marks on added pages land on pages that exist.
  if (!current().pageOrderSaved) {
    if (file.pageOrder.length > 0) {
      const order = accountPageOrder(file.pageOrder, current());
      const saved = await saveFresh((expectedRevision) => deps.savePageOrder({ walkthroughId, expectedRevision, order }));
      if (!saved) return failed();
    }
    if (!(await keep({ ...current(), pageOrderSaved: true }))) return failed();
  }

  // A batch sent last time but never confirmed goes again with the same id,
  // so the server keeps it once.
  const pending = current().pendingMarks;
  if (pending) {
    const marks = file.annotations.filter((mark) => pending.ids.includes(mark.id));
    const result = await deps.mutateMarks({
      walkthroughId,
      mutationId: pending.mutationId,
      operations: createOperations(marks, current()),
    });
    if (!result.ok) return failed();
    const done = { ...current(), marksSaved: [...current().marksSaved, ...pending.ids], pendingMarks: null };
    if (!(await keep(done))) return failed();
  }

  const saved = new Set(current().marksSaved);
  const left = file.annotations.filter((mark) => mark.deletedAt === null && !saved.has(mark.id));
  for (const batch of markBatches(left)) {
    const sending = { mutationId: deps.newId(), ids: batch.map((mark) => mark.id) };
    if (!(await keep({ ...current(), pendingMarks: sending }))) return failed();
    const result = await deps.mutateMarks({
      walkthroughId,
      mutationId: sending.mutationId,
      operations: createOperations(batch, current()),
    });
    if (!result.ok) return failed();
    const done = { ...current(), marksSaved: [...current().marksSaved, ...sending.ids], pendingMarks: null };
    if (!(await keep(done))) return failed();
  }

  // Marks that came inside the PDF and were moved, turned or hidden.
  const pages = new Map<number, ImportedPdfAnnotationEditProposal[]>();
  for (const edit of file.importedEdits ?? []) {
    if (current().editPagesSaved.includes(edit.pageIndex)) continue;
    const list = pages.get(edit.pageIndex) ?? [];
    list.push({ sourceId: edit.sourceId, ...(edit.copyOrigin ? { copyOrigin: edit.copyOrigin } : {}), ...(edit.copySourceId ? { copySourceId: edit.copySourceId } : {}), box: edit.box, rotationDeg: edit.rotationDeg, hidden: edit.hidden, ...(edit.style ? { style: edit.style } : {}), expectedRevision: 0 });
    pages.set(edit.pageIndex, list);
  }
  for (const [pageIndex, edits] of pages) {
    // Like marks: the id is written down before sending, so a resend after a
    // lost answer is kept once.
    let mutationId = current().editMutations?.[String(pageIndex)];
    if (!mutationId) {
      mutationId = deps.newId();
      const editMutations = { ...current().editMutations, [String(pageIndex)]: mutationId };
      if (!(await keep({ ...current(), editMutations }))) return failed();
    }
    const result = await deps.commitEdits({
      walkthroughId,
      floorId: current().floorId,
      assetId: current().assetId,
      sourceAssetId: current().assetId,
      pageIndex,
      mutationId,
      edits: edits.map((proposal) => {
        const origin = proposal.copyOrigin;
        return origin ? { ...proposal, copyOrigin: { ...origin, walkthroughId, floorId: current().floorId,
          assetId: current().assetId, sourceAssetId: current().assetId } } : proposal;
      }),
    });
    if (!result.ok) return failed();
    if (!(await keep({ ...current(), editPagesSaved: [...current().editPagesSaved, pageIndex] }))) return failed();
  }

  // What was typed into the PDF's own form fields. The file was read when the
  // move began, so ask again for anything typed since.
  const formValues = (await deps.readFile(id))?.formValues ?? file.formValues ?? [];
  if (formValues.length) {
    const rows = formValues.map((row) => ({ ...row, assetId: current().assetId }));
    if (!(await deps.saveFormValues(walkthroughId, rows))) return failed();
  }

  // Everything is in the account. A copy left here would only confuse.
  await deps.remove(id);
  return { ok: true, walkthroughId };
}

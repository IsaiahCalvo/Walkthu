// A PDF opened with no account (KAL-666). The file, its page order and its
// marks stay in this browser's own storage and never reach the server, the
// way Drawboard PDF treats a no-account file. These are the rules the server
// applies to an account's walkthrough, kept in plain functions so the store
// and the tests share them.

import {
  normalizeAnnotationMutation,
  normalizeAnnotationStroke,
  parseAnnotationMutationResult,
  type AnnotationMutationResult,
  type CanonicalAnnotationStroke,
} from "@/lib/annotation-mutation";
import type { FormValueRow } from "@/lib/form-values";
import { normalizeLayerState, type AnnotationLayerState } from "@/lib/annotation-layers";
import { pageOrderKey, parsePageOrder, type PageOrderReference } from "@/lib/page-order";
import {
  validateImportedPdfAnnotationEditProposal,
  type ImportedPdfAnnotationConflictState,
  type ImportedPdfAnnotationEditProposal,
  type PersistedImportedPdfAnnotationEdit,
} from "@/lib/imported-pdf-annotation-edit-contract";
import { OWN_AUTHOR } from "@/lib/walkthrough-read-model/types";
import type {
  AnnotationRecord,
  ImportedPdfAnnotationEditRecord,
  WalkthroughDetails,
} from "@/lib/walkthrough-read-model/types";

export const DEVICE_WALKTHROUGH_OWNER = "device";

export type DeviceAnnotation = {
  id: string;
  floorId: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: CanonicalAnnotationStroke;
  revision: number;
  updatedAt: string;
  deletedAt: string | null;
};

/** A change to a mark that came inside the PDF (moved, turned or hidden). */
export type DeviceImportedEdit = PersistedImportedPdfAnnotationEdit & {
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
};

/**
 * How far a move into the account got (KAL-673). Kept on the record so a
 * second try carries on in the same walkthrough instead of making another.
 */
export type DeviceMove = {
  walkthroughId: string;
  floorId: string;
  assetId: string;
  layersSaved: boolean;
  pageOrderSaved: boolean;
  /** Marks the account already has, by id. */
  marksSaved: string[];
  /** A batch of marks sent but not yet confirmed: resent with the same id. */
  pendingMarks: { mutationId: string; ids: string[] } | null;
  /** Pages whose moved or hidden PDF marks the account already has. */
  editPagesSaved: number[];
  /** The id each page's moved PDF marks were sent with, so a resend is kept once. */
  editMutations?: Record<string, string>;
};

export type DeviceWalkthrough = {
  id: string;
  floorId: string;
  assetId: string;
  name: string;
  /** The picked file's name, with its extension. */
  filename: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  /** When it was last opened, for Home's Last opened. */
  openedAt?: string;
  pageOrder: PageOrderReference[];
  pageOrderRevision: number;
  annotations: DeviceAnnotation[];
  layers: AnnotationLayerState | null;
  layersRevision: number;
  importedEdits: DeviceImportedEdit[];
  /** What was typed into the PDF's own form fields. */
  formValues?: FormValueRow[];
  move?: DeviceMove;
};

type Clock = () => string;
const nowIso: Clock = () => new Date().toISOString();

export function newDeviceWalkthrough(input: {
  id: string;
  floorId: string;
  assetId: string;
  filename: string;
  size: number;
  now?: string;
}): DeviceWalkthrough {
  const now = input.now ?? nowIso();
  return {
    id: input.id,
    floorId: input.floorId,
    assetId: input.assetId,
    name: displayName(input.filename),
    filename: input.filename,
    size: input.size,
    createdAt: now,
    updatedAt: now,
    pageOrder: [],
    pageOrderRevision: 0,
    annotations: [],
    layers: null,
    layersRevision: 0,
    importedEdits: [],
  };
}

const text = (value: unknown, fallback: string) => (typeof value === "string" && value ? value : fallback);
const revision = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const list = <T>(value: unknown): T[] =>
  Array.isArray(value) ? value.filter((each) => each !== null && typeof each === "object") : [];

/**
 * A saved record with a part missing or broken keeps everything else it
 * holds. One bad record must never hide the other files or stop its own from
 * opening. Null only when there is no id to open it by.
 */
export function mendDeviceWalkthrough(row: unknown): DeviceWalkthrough | null {
  if (!row || typeof row !== "object") return null;
  const file = row as Partial<DeviceWalkthrough>;
  if (typeof file.id !== "string" || !file.id) return null;
  const createdAt = text(file.createdAt, text(file.updatedAt, new Date(0).toISOString()));
  const filename = text(file.filename, `${text(file.name, "Untitled")}.pdf`);
  return {
    ...file,
    id: file.id,
    floorId: text(file.floorId, file.id),
    assetId: text(file.assetId, file.id),
    name: text(file.name, displayName(filename)),
    filename,
    size: revision(file.size),
    createdAt,
    updatedAt: text(file.updatedAt, createdAt),
    pageOrder: list(file.pageOrder),
    pageOrderRevision: revision(file.pageOrderRevision),
    annotations: list<DeviceAnnotation>(file.annotations).filter((mark) => mark.stroke && typeof mark.stroke === "object"),
    layers: file.layers ?? null,
    layersRevision: revision(file.layersRevision),
    importedEdits: list(file.importedEdits),
  };
}

/** "Level 2 plan.pdf" reads as "Level 2 plan". */
export function displayName(filename: string): string {
  const clean = filename.trim().replace(/\.pdf$/i, "").trim();
  return clean || "Untitled";
}

/**
 * What the viewer opens: the same shape an account's walkthrough has, with
 * one PDF and nothing that needs an account (nodes, media, recordings).
 */
export function deviceWalkthroughDetails(
  file: DeviceWalkthrough,
  pdfUrl: string,
): WalkthroughDetails {
  const annotationsByPage: Record<string, AnnotationRecord[]> = {};
  for (const mark of file.annotations) {
    if (mark.deletedAt !== null) continue;
    const key = `${mark.floorId}:${mark.pageIndex}`;
    (annotationsByPage[key] ??= []).push({
      id: mark.id,
      walkthrough_id: file.id,
      floor_id: mark.floorId,
      pageIndex: mark.pageIndex,
      kind: mark.kind,
      stroke: mark.stroke,
      revision: mark.revision,
      updated_at: mark.updatedAt,
      authorId: OWN_AUTHOR,
    });
  }
  const importedPdfAnnotationEditsByAssetPage: Record<string, ImportedPdfAnnotationEditRecord[]> = {};
  for (const edit of file.importedEdits ?? []) {
    (importedPdfAnnotationEditsByAssetPage[`${edit.assetId}:${edit.pageIndex}`] ??= []).push({
      walkthroughId: file.id,
      ...edit,
    });
  }
  return {
    id: file.id,
    name: file.name,
    address: null,
    status: "draft",
    updated_at: file.updatedAt,
    owner_id: DEVICE_WALKTHROUGH_OWNER,
    detailLevel: "full",
    pageOrder: file.pageOrder,
    pageOrderRevision: file.pageOrderRevision,
    nodeContentAudit: {},
    nodeContentAuditComplete: true,
    floors: [
      {
        id: file.floorId,
        name: file.name,
        level_index: 0,
        active_asset_id: file.assetId,
        floor_assets: [
          {
            id: file.assetId,
            kind: "source",
            format: "pdf",
            storage_path: `device/${file.id}/${file.assetId}.pdf`,
            original_filename: file.filename,
            width: null,
            height: null,
            signedUrl: pdfUrl,
            signedUrlExpiresAt: null,
            preview: null,
          },
        ],
      },
    ],
    shares: [],
    nodes: [],
    nodeTypes: [],
    templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage,
    importedPdfAnnotationEditsByAssetPage,
  };
}

/**
 * One saved change to the marks: all of it lands or none of it. A stale
 * revision (another tab changed the mark first) refuses the whole change.
 */
export function applyAnnotationMutation(
  file: DeviceWalkthrough,
  input: unknown,
  now: string = nowIso(),
): { file: DeviceWalkthrough; result: AnnotationMutationResult } {
  const mutation = normalizeAnnotationMutation(input);
  if (!mutation.ok) return { file, result: mutation };
  if (mutation.value.walkthroughId !== file.id) {
    return { file, result: { ok: false, reason: "Annotation unavailable." } };
  }
  const marks = new Map(file.annotations.map((mark) => [mark.id, mark]));
  const rows: unknown[] = [];
  for (const operation of mutation.value.operations) {
    const existing = marks.get(operation.annotationId);
    if (operation.type === "create") {
      if (existing) return { file, result: { ok: false, reason: "Invalid annotation mutation." } };
      if (operation.floorId !== null && operation.floorId !== file.floorId) {
        return { file, result: { ok: false, reason: "Plan not found." } };
      }
      const created: DeviceAnnotation = {
        id: operation.annotationId,
        floorId: operation.floorId,
        pageIndex: operation.pageIndex,
        kind: operation.kind,
        stroke: operation.stroke,
        revision: 1,
        updatedAt: now,
        deletedAt: null,
      };
      marks.set(created.id, created);
      rows.push(rowOf(created));
      continue;
    }
    if (!existing) return { file, result: { ok: false, reason: "Annotation unavailable." } };
    if (existing.revision !== operation.expectedRevision) {
      return { file, result: { ok: false, reason: "Annotation changed. Refresh and try again." } };
    }
    const wasDeleted = existing.deletedAt !== null;
    if (operation.type === "restore" ? !wasDeleted : wasDeleted) {
      return { file, result: { ok: false, reason: "Annotation unavailable." } };
    }
    const next: DeviceAnnotation = {
      ...existing,
      stroke: operation.type === "update" ? operation.stroke : existing.stroke,
      revision: existing.revision + 1,
      updatedAt: now,
      deletedAt: operation.type === "delete" ? now : null,
    };
    marks.set(next.id, next);
    rows.push(rowOf(next));
  }
  const result = parseAnnotationMutationResult(mutation.value, {
    mutationId: mutation.value.mutationId,
    annotations: rows,
  });
  if (!result.ok) return { file, result };
  return {
    file: { ...file, annotations: [...marks.values()], updatedAt: now },
    result,
  };
}

/** What the file holds now of the marks a change names: the change is in it already. */
export function annotationMutationInFile(file: DeviceWalkthrough, input: unknown): AnnotationMutationResult {
  const mutation = normalizeAnnotationMutation(input);
  if (!mutation.ok) return mutation;
  const marks = new Map(file.annotations.map((mark) => [mark.id, mark]));
  return parseAnnotationMutationResult(mutation.value, {
    mutationId: mutation.value.mutationId,
    annotations: mutation.value.operations.flatMap(({ annotationId }) => {
      const mark = marks.get(annotationId);
      return mark ? [rowOf(mark)] : [];
    }),
  });
}

function rowOf(mark: DeviceAnnotation) {
  return {
    id: mark.id,
    revision: mark.revision,
    updatedAt: mark.updatedAt,
    deletedAt: mark.deletedAt,
    ...(mark.deletedAt === null ? { stroke: mark.stroke } : {}),
  };
}

export type DevicePageOrderResult =
  | { ok: true; order: PageOrderReference[]; revision: number }
  | { ok: false; conflict: true; order: PageOrderReference[]; revision: number; reason: string }
  | { ok: false; reason: string };

/** Reorder, delete, rotate or add pages. Another tab's newer order wins. */
export function applyPageOrder(
  file: DeviceWalkthrough,
  input: { expectedRevision: number; order: unknown },
  now: string = nowIso(),
): { file: DeviceWalkthrough; result: DevicePageOrderResult } {
  const order = parsePageOrder(input.order);
  if (
    !order ||
    (order.length > 0 && order.every((page) => page.hidden)) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  ) {
    return { file, result: { ok: false, reason: "Invalid page order." } };
  }
  if (order.some((page) => page.floorId !== file.floorId || page.assetId !== file.assetId)) {
    return { file, result: { ok: false, reason: "Invalid page order." } };
  }
  if (input.expectedRevision !== file.pageOrderRevision) {
    return {
      file,
      result: {
        ok: false,
        conflict: true,
        order: file.pageOrder,
        revision: file.pageOrderRevision,
        reason: "The pages changed in another tab. This is the newest order.",
      },
    };
  }
  const revision = file.pageOrderRevision + 1;
  return {
    file: { ...file, pageOrder: order, pageOrderRevision: revision, updatedAt: now },
    result: { ok: true, order, revision },
  };
}

/**
 * Copy page: the new page shows the same sheet and gets its own copies of
 * the marks drawn on it, and of the changes to the PDF's own.
 */
export function applyPageCopy(
  file: DeviceWalkthrough,
  input: {
    expectedRevision: number;
    order: unknown;
    copy: { floorId: string; contentPageIndex: number; pageIndex: number };
  },
  newId: () => string,
  now: string = nowIso(),
): { file: DeviceWalkthrough; result: DevicePageOrderResult } {
  const copy = input.copy;
  const order = parsePageOrder(input.order);
  const entry = order?.find(
    (page) => pageOrderKey(page) === pageOrderKey({ floorId: copy?.floorId, pageIndex: copy?.pageIndex }),
  );
  if (
    !copy ||
    copy.floorId !== file.floorId ||
    !Number.isSafeInteger(copy.contentPageIndex) ||
    copy.contentPageIndex < 0 ||
    !entry ||
    entry.hidden ||
    entry.sourcePageIndex === undefined ||
    file.annotations.some((mark) => mark.pageIndex === copy.pageIndex)
  ) {
    return { file, result: { ok: false, reason: "Invalid page copy." } };
  }
  const saved = applyPageOrder(file, input, now);
  if (!saved.result.ok) return saved;
  const copies = file.annotations
    .filter((mark) => mark.deletedAt === null && mark.pageIndex === copy.contentPageIndex)
    .map((mark) => ({ ...mark, id: newId(), pageIndex: copy.pageIndex, revision: 1, updatedAt: now }));
  // The PDF's own marks look as they do on the page that was copied.
  const edits = (file.importedEdits ?? [])
    .filter((edit) => edit.assetId === entry.assetId && edit.pageIndex === copy.contentPageIndex)
    .map((edit) => ({ ...edit, pageIndex: copy.pageIndex, revision: 1, updatedAt: now }));
  return {
    file: {
      ...saved.file,
      annotations: [...saved.file.annotations, ...copies],
      importedEdits: [...(saved.file.importedEdits ?? []), ...edits],
    },
    result: saved.result,
  };
}

export type DeviceLayersResult =
  | { ok: true; layers: AnnotationLayerState; revision: number }
  | { ok: false; conflict: true; layers: AnnotationLayerState; revision: number }
  | { ok: false; reason: string };

export function readLayers(file: DeviceWalkthrough): DeviceLayersResult {
  return { ok: true, layers: normalizeLayerState(file.layers), revision: file.layersRevision };
}

export function applyLayers(
  file: DeviceWalkthrough,
  input: { expectedRevision: number; layers: unknown },
  now: string = nowIso(),
): { file: DeviceWalkthrough; result: DeviceLayersResult } {
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0 || !input.layers) {
    return { file, result: { ok: false, reason: "Invalid layers." } };
  }
  if (input.expectedRevision !== file.layersRevision) {
    return {
      file,
      result: { ok: false, conflict: true, layers: normalizeLayerState(file.layers), revision: file.layersRevision },
    };
  }
  const layers = normalizeLayerState(input.layers);
  const revision = file.layersRevision + 1;
  return {
    file: { ...file, layers, layersRevision: revision, updatedAt: now },
    result: { ok: true, layers, revision },
  };
}

/** A stroke as the server would keep it, or null when it is not valid. */
export function canonicalStroke(stroke: unknown): CanonicalAnnotationStroke | null {
  const normalized = normalizeAnnotationStroke(stroke);
  return normalized.ok ? normalized.value : null;
}

export type DeviceImportedEditsResult =
  | { ok: true; idempotent: boolean; edits: PersistedImportedPdfAnnotationEdit[] }
  | { ok: false; conflict: true; reason: string; currentEdits: ImportedPdfAnnotationConflictState[] }
  | { ok: false; reason: string };

/** Move, turn or hide marks that came inside the PDF. All or none. */
export function applyImportedEdits(
  file: DeviceWalkthrough,
  input: {
    floorId: string;
    assetId: string;
    sourceAssetId: string;
    pageIndex: number;
    edits: ImportedPdfAnnotationEditProposal[];
  },
  now: string = nowIso(),
): { file: DeviceWalkthrough; result: DeviceImportedEditsResult } {
  if (
    input.floorId !== file.floorId ||
    input.assetId !== file.assetId ||
    !Number.isSafeInteger(input.pageIndex) ||
    input.pageIndex < 0 ||
    !Array.isArray(input.edits) ||
    input.edits.length === 0
  ) {
    return { file, result: { ok: false, reason: "Invalid edit scope." } };
  }
  const seen = new Set<string>();
  for (const edit of input.edits) {
    const problem = validateImportedPdfAnnotationEditProposal(edit);
    if (problem) return { file, result: { ok: false, reason: problem } };
    const origin = edit.copyOrigin;
    if (origin && (origin.walkthroughId !== file.id || origin.assetId !== input.assetId ||
        origin.floorId !== input.floorId || origin.sourceAssetId !== input.sourceAssetId)) {
      return { file, result: { ok: false, reason: "Invalid copy scope." } };
    }
    if (seen.has(edit.sourceId)) return { file, result: { ok: false, reason: "Duplicate edit source id." } };
    seen.add(edit.sourceId);
  }
  const known = file.importedEdits ?? [];
  const onPage = (edit: DeviceImportedEdit, sourceId: string) =>
    edit.assetId === input.assetId && edit.pageIndex === input.pageIndex && edit.sourceId === sourceId;
  const stale = input.edits.some(
    (edit) => (known.find((saved) => onPage(saved, edit.sourceId))?.revision ?? 0) !== edit.expectedRevision,
  );
  if (stale) {
    return {
      file,
      result: {
        ok: false,
        conflict: true,
        reason: "This mark changed in another tab.",
        currentEdits: input.edits.map((edit) => {
          const saved = known.find((candidate) => onPage(candidate, edit.sourceId));
          return saved
            ? { sourceId: edit.sourceId, present: true, revision: saved.revision, edit: persisted(saved) }
            : { sourceId: edit.sourceId, present: false, revision: 0 };
        }),
      },
    };
  }
  const saved: DeviceImportedEdit[] = input.edits.map((edit) => {
    const previous = known.find((candidate) => onPage(candidate, edit.sourceId));
    const style = edit.style ?? previous?.style;
    return {
      floorId: input.floorId,
      assetId: input.assetId,
      sourceAssetId: input.sourceAssetId,
      pageIndex: input.pageIndex,
      sourceId: edit.sourceId,
      ...(edit.copyOrigin ? { copyOrigin: edit.copyOrigin } : {}), ...(edit.copySourceId ? { copySourceId: edit.copySourceId } : {}),
      box: edit.box,
      rotationDeg: edit.rotationDeg,
      hidden: edit.hidden,
      ...(style === undefined ? {} : { style }),
      revision: edit.expectedRevision + 1,
      updatedAt: now,
    };
  });
  return {
    file: {
      ...file,
      importedEdits: [...known.filter((edit) => !seen.has(edit.sourceId) || !onPage(edit, edit.sourceId)), ...saved],
      updatedAt: now,
    },
    result: { ok: true, idempotent: false, edits: saved.map(persisted) },
  };
}

function persisted(edit: DeviceImportedEdit): PersistedImportedPdfAnnotationEdit {
  return {
    sourceId: edit.sourceId,
    ...(edit.copyOrigin ? { copyOrigin: edit.copyOrigin } : {}), ...(edit.copySourceId ? { copySourceId: edit.copySourceId } : {}),
    ...(edit.style === undefined ? {} : { style: edit.style }),
    box: edit.box,
    rotationDeg: edit.rotationDeg,
    hidden: edit.hidden,
    revision: edit.revision,
    updatedAt: edit.updatedAt,
  };
}

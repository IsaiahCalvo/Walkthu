import type { FormValueRow } from "@/lib/form-values";
import { listPendingMarkChanges, listPendingMarks } from "@/components/viewer/stroke-layer/stroke-outbox";
import { listPendingNodeChanges } from "@/components/viewer/pin-layer/node-change-outbox";
import { keepSharedIdsOfPendingNodes, listPendingNodes } from "@/components/viewer/pin-layer/node-outbox";
import { UNSAVED_NODE_ID_PREFIX } from "@/components/viewer/pin-layer/smart-delete-behavior";
import { draftKey, readDraft } from "@/components/viewer/pin-layer/pin-draft-persistence";
import { formValuesForExport } from "@/components/viewer/form-fields/form-values-store";
import { getLayersSnapshot } from "@/components/viewer/layers/layers-store";
import { nodeListResponse } from "@/lib/node-list-response";
import { listPendingMedia } from "@/lib/pending-media";
import { COPY_PARAM } from "@/lib/suite/kvjob-nodes-left-out";
import { REDACTIONS_PARAM } from "@/lib/suite/kvjob-redactions";
import { packageResponse } from "@/lib/suite/package-response";
import type { WalkPackageMark } from "@/lib/suite/walk-package";
import type { WalkPackageZipInput } from "@/lib/suite/walk-package-zip";
import type { AnnotationRecord, MediaRecord, NodeRecord, NoteRecord, TranscriptCueRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { noteToPlainText } from "@/lib/node-list-export";
import { hasCopiedNodes, withNames, type WalkNames } from "@/lib/suite/walk-names";
import { answerKey, fileKey, keptAt, namesPath, openKept, readKeptJson } from "./kept-store";

// A walk's files made with no internet (KAL-1017). The desktop app, and a
// browser where the walk was made available offline, keep the whole walk
// (kept-walks.ts). Export PDF, Print, PowerPoint, Excel, the node list and the
// job file all read the server, so with no connection each of them failed
// though everything it needs is here. This is the walk from that copy, with
// what was made since and hasn't been sent yet.

export type DeviceWalk = {
  walk: WalkthroughDetails;
  /** A plan, photo, video or recording by where it is stored. */
  file: (storagePath: string) => Promise<Blob | null>;
  /** What other apps know its things by. A walk kept before these were has none. */
  names: WalkNames | null;
  /** Its Nodes deleted here that the server still has. */
  gone: NodeRecord[];
};

type Page = Record<string, AnnotationRecord[]>;

/** The walk on this device; null when it isn't kept here. */
export async function walkOnDevice(walkthroughId: string): Promise<DeviceWalk | null> {
  if (typeof window === "undefined" || !("caches" in window)) return null;
  const cache = await openKept();
  const path = `/api/walkthroughs/${walkthroughId}`;
  const [full, initial, rest] = await Promise.all(
    ["full", "initial", "rest"].map((level) => cache.match(answerKey(`${path}/details?level=${level}`))),
  );
  // As kept-walks.ts picks them: whole, or both halves when they are newer.
  const halves = initial && rest ? Math.min(keptAt(initial), keptAt(rest)) : 0;
  const parts = halves > keptAt(full) ? [initial!, rest!] : full ? [full] : [];
  if (parts.length === 0) return null;
  const read = await Promise.all(parts.map(async (part) => ((await part.json()) as { details: WalkthroughDetails }).details));
  const marks = await readKeptJson<{ annotationsByPage?: Page }>(cache, answerKey(`${path}/annotations/all`));
  // A file without its marks must not look like the whole thing.
  if (!marks?.annotationsByPage) return null;
  const kept = Object.assign({}, ...read, { annotationsByPage: marks.annotationsByPage }) as WalkthroughDetails;

  const waiting = await listPendingMedia(walkthroughId).catch(() => []);
  const files = new Map(waiting.map((media) => [`waiting/${media.localId}`, media.file as Blob]));
  const walk = withWaitingWork(kept, waiting.map((media): MediaRecord => ({
      id: media.localId,
      kind: media.kind,
      node_id: media.nodeId,
      captured_at_ms: media.capturedAtMs ?? media.savedAt,
      storage_path: `waiting/${media.localId}`,
    })));
  const here = new Set(walk.nodes.map((node) => node.id));
  return {
    walk,
    names: (await readKeptJson<{ names?: WalkNames }>(cache, answerKey(namesPath(walkthroughId))))?.names ?? null,
    gone: kept.nodes.filter((node) => !here.has(node.id)),
    file: async (at) => files.get(at) ?? (await (await cache.match(fileKey(at)))?.blob()) ?? null,
  };
}

/** The kept walk as the person sees it: with the work that waits here. */
export function withWaitingWork(kept: WalkthroughDetails, waiting: readonly MediaRecord[]): WalkthroughDetails {
  const id = kept.id;
  const nodes = new Map<string, NodeRecord>(kept.nodes.map((node) => [node.id, node]));
  for (const placed of listPendingNodes(id)) {
    nodes.set(placed.tempId, {
      id: placed.tempId,
      floor_id: placed.floorId,
      title: placed.title,
      nodeTypeId: placed.nodeTypeId,
      pageIndex: placed.pageIndex,
      xPct: placed.xPct,
      yPct: placed.yPct,
      updated_at: placed.placedAt,
      suiteDeviceId: placed.clientId,
    });
  }
  for (const change of listPendingNodeChanges(id)) {
    const node = nodes.get(change.nodeId);
    if (change.deleted) nodes.delete(change.nodeId);
    else if (node) {
      const { floorId, ...fields } = change.fields;
      nodes.set(change.nodeId, { ...node, ...fields, ...(floorId ? { floor_id: floorId } : {}) });
    }
  }
  const nodeNotes = { ...kept.nodeNotes };
  const note = (nodeId: string | null, text: string): NoteRecord => ({
    id: `draft-${nodeId ?? "walk"}`, node_id: nodeId, floor_id: null, walkthrough_id: id, input_kind: "typed", updated_at: "", text,
  });
  for (const node of nodes.values()) {
    const title = readDraft(draftKey.node(id, node.id, "title"))?.trim();
    if (title) nodes.set(node.id, { ...node, title });
    const text = readDraft(draftKey.node(id, node.id, "notes"));
    if (text !== null) nodeNotes[node.id] = { ...(nodeNotes[node.id] ?? note(node.id, text)), text };
  }
  const walkText = readDraft(draftKey.drawer(id));

  const nodeMedia = { ...kept.nodeMedia };
  const nodeAudio = { ...kept.nodeAudio };
  for (const media of waiting) {
    if (!media.node_id) continue;
    const list = media.kind === "audio" ? nodeAudio : nodeMedia;
    list[media.node_id] = [...(list[media.node_id] ?? []), media];
  }

  const marks = new Map(Object.values(kept.annotationsByPage).flat().map((mark) => [mark.id, mark]));
  for (const { record, editedStroke } of listPendingMarks(id)) {
    marks.set(record.id, editedStroke ? { ...record, stroke: editedStroke } : record);
  }
  for (const { patches } of listPendingMarkChanges(id)) {
    for (const patch of patches) {
      const mark = marks.get(patch.annotationId) ?? patch.restored;
      if (!patch.stroke) marks.delete(patch.annotationId);
      else if (mark) marks.set(patch.annotationId, { ...mark, stroke: patch.stroke });
    }
  }
  const annotationsByPage: Page = {};
  for (const mark of marks.values()) (annotationsByPage[`${mark.floor_id ?? "all"}:${mark.pageIndex}`] ??= []).push(mark);

  return {
    ...kept,
    nodes: [...nodes.values()],
    nodeNotes,
    walkthroughNotes: walkText === null ? kept.walkthroughNotes : { ...(kept.walkthroughNotes ?? note(null, walkText)), text: walkText },
    nodeMedia,
    nodeAudio,
    annotationsByPage,
  };
}

/**
 * The answer the server would give for one of a walk's files
 * (`node-list?format=xlsx`, `kvjob?redactions=list`), made here. Null when the
 * walk isn't kept on this device.
 */
export async function deviceWalkFile(walkthroughId: string, file: string): Promise<Response | null> {
  const device = await walkOnDevice(walkthroughId);
  if (!device) return null;
  const asked = new URL(file, window.location.origin);
  if (asked.pathname === "/node-list") {
    const format = asked.searchParams.get("format");
    return nodeListResponse(device.walk, {
      format,
      transcriptCues: format === "summary" ? [] : await cuesOf(device.walk),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  }
  const listRedactions = asked.searchParams.get(REDACTIONS_PARAM) === "list";
  const response = await jobFileResponse(device, { listRedactions, wholeCopy: asked.searchParams.get(COPY_PARAM) === "whole" });
  if (response.ok && !listRedactions) keepSharedIdsOfPendingNodes(walkthroughId);
  return response;
}

/** Word for word what was said, for the Nodes' "What was said"; kept with the walk's recordings. */
async function cuesOf(walk: WalkthroughDetails): Promise<TranscriptCueRecord[]> {
  const recordingId = walk.audioRanges[0]?.recording_id;
  const transcripts = walk.transcripts.filter((one) => one.recording_id === recordingId);
  const transcript = transcripts.find((one) => one.kind === "cleaned") ?? transcripts.find((one) => one.kind === "raw");
  if (!recordingId || !transcript) return [];
  const context = await readKeptJson<{ transcriptCues?: TranscriptCueRecord[] }>(
    await openKept(),
    answerKey(`/api/walkthroughs/${walk.id}/recordings/${recordingId}/transcript-context`),
  );
  if (!context?.transcriptCues) throw new Error("What was said isn’t kept on this device.");
  return context.transcriptCues.filter((cue) => cue.transcript_id === transcript.id);
}

async function jobFileResponse({ walk, file, names, gone }: DeviceWalk, options: { listRedactions: boolean; wholeCopy: boolean }): Promise<Response> {
  const text = (value: string | null | undefined) => (value ? value : undefined);
  const formValues: FormValueRow[] = [];
  for (const floor of walk.floors) {
    if (floor.active_asset_id) formValues.push(...await formValuesForExport(walk.id, floor.active_asset_id));
  }
  // What hasn't been sent goes by the id the server will know it by, so a job
  // file made again names the same devices and marks.
  const unsent = new Map(walk.nodes.filter(({ id }) => id.startsWith(UNSAVED_NODE_ID_PREFIX)).map((node) => [node.id, node.suiteDeviceId]));
  const sentAs = (id: string) => unsent.get(id) ?? id;
  const used = new Set(walk.nodes.map((node) => node.nodeTypeId));
  const input: WalkPackageZipInput = {
    walk: { id: walk.id, name: walk.name, address: walk.address, note: noteToPlainText(walk.walkthroughNotes ?? undefined) || null },
    floors: walk.floors,
    pageOrder: walk.pageOrder ?? null,
    nodes: walk.nodes.map((node) => ({
      ...node,
      id: sentAs(node.id),
      floorId: node.floor_id,
      nodeTypeId: node.nodeTypeId ?? null,
      notes: [noteToPlainText(walk.nodeNotes[node.id])].filter(Boolean),
    })),
    categories: walk.nodeTypes.filter((type) => used.has(type.id)).map((type) => {
      const look = {
        ...(text(type.color) ? { color: type.color! } : {}),
        ...(text(type.fill_color) ? { fillColor: type.fill_color! } : {}),
        ...(text(type.text_color) ? { textColor: type.text_color! } : {}),
        ...(text(type.glyph?.trim()) ? { glyph: type.glyph!.trim() } : {}),
      };
      return { id: type.id, name: type.name, libraryEntryId: null, ...(Object.keys(look).length ? { look } : {}) };
    }),
    marks: Object.values(walk.annotationsByPage).flat().map((mark) => ({
      id: mark.id.replace(UNSAVED_NODE_ID_PREFIX, ""), floor_id: mark.floor_id, page_index: mark.pageIndex, kind: mark.kind, stroke: mark.stroke as WalkPackageMark["stroke"],
      created_at: mark.createdAt ?? mark.updated_at, deleted_at: null,
    })),
    layers: getLayersSnapshot(walk.id).layers,
    formValues,
    pageLocations: walk.pageLocations ?? [],
    mediaMayMiss: true,
    media: [walk.nodeMedia, walk.nodeAudio].flatMap((lists) => Object.entries(lists).flatMap(([nodeId, list]) => list.map((media) => ({
      id: media.id, nodeId: sentAs(nodeId), kind: media.kind, capturedAtMs: Number(media.captured_at_ms), storagePath: media.storage_path,
    })))).sort((a, b) => a.capturedAtMs - b.capturedAtMs),
    download: async (at) => {
      const blob = await file(at);
      return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
    },
  };
  // As the server does: the deleted ones matter only where devices share an id.
  const copies = Boolean(names?.copiedFrom) || hasCopiedNodes(walk.nodes.filter((node) => !unsent.has(node.id)));
  const deletedAt = new Date().toISOString();
  return packageResponse(
    names ? withNames(input, names, copies ? gone.map(({ id, suiteDeviceId }) => ({ id, suiteDeviceId, deletedAt })) : []) : input,
    {}, options,
  );
}

import type { MediaRecord, NoteRecord, WalkthroughDetails } from "@/lib/walkthroughs";
import { partitionMedia, partitionNotes } from "@/lib/walkthrough-read-model/details-mappers";

export type LiveNote = NoteRecord & { deleted: boolean };
export type LiveMedia = MediaRecord & { deleted: boolean };
export type LiveWalkContent = { notes?: readonly LiveNote[]; media?: readonly LiveMedia[] };

function withRows<Row extends { id: string }>(
  here: readonly Row[],
  read: readonly (Row & { deleted: boolean })[],
): Row[] {
  const byId = new Map(here.map((row) => [row.id, row]));
  for (const { deleted, ...row } of read) {
    const kept = row as unknown as Row;
    if (deleted) byId.delete(kept.id);
    else byId.set(kept.id, { ...byId.get(kept.id), ...kept });
  }
  return [...byId.values()];
}

/** Puts the notes, photos, videos and audio other people added on an open walk. */
export function withLiveContent(
  details: WalkthroughDetails,
  { notes = [], media = [] }: LiveWalkContent,
): WalkthroughDetails {
  const allNotes = withRows<NoteRecord>(details.notes, notes);
  const allMedia = withRows<MediaRecord>(details.mediaAssets, media).sort(
    (a, b) => a.captured_at_ms - b.captured_at_ms,
  );
  const parts = { ...partitionNotes(allNotes), ...partitionMedia(allMedia) };
  const audit = { ...details.nodeContentAudit };
  const touched = new Set([...notes, ...media].flatMap((row) => row.node_id ?? []));
  for (const nodeId of touched) {
    audit[nodeId] = {
      mediaCount: parts.nodeMedia[nodeId]?.length ?? 0,
      audioCount: parts.nodeAudio[nodeId]?.length ?? 0,
      hasNotes: Boolean(parts.nodeNotes[nodeId]),
    };
  }
  return { ...details, ...parts, notes: allNotes, mediaAssets: allMedia, nodeContentAudit: audit };
}

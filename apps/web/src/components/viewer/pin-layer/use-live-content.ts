"use client";

import { useEffect, useRef, type Dispatch } from "react";
import { refreshWalkthroughViewerAssetUrls } from "@/components/tab-shell/walkthrough-viewer-registry-asset-urls";
import { followWalkRows, liveClientOrNull } from "@/lib/live-rows";
import type { LiveMedia, LiveNote } from "@/lib/live-walk-content";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { MediaRecord, NoteRecord } from "@/lib/walkthroughs";
import { getConfirmedNoteVersion } from "./note-conflict-store";
import { draftKey, nodeOfNotesDraft, readDraft } from "./pin-draft-persistence";
import type { PendingMediaUpload, PinLayerAction } from "./pin-state";

type LiveNoteRow = NoteRecord & { deleted_at: string | null };
type LiveMediaRow = Omit<MediaRecord, "updated_at"> & { updated_at: string; deleted_at: string | null };

const NOTE_COLUMNS =
  "id,node_id,floor_id,walkthrough_id,input_kind,text,version,updated_at,created_during_recording_id,deleted_at";
const MEDIA_COLUMNS =
  "id,kind,node_id,captured_at_ms,storage_path,created_during_recording_id,updated_at,deleted_at";

function newestOf(rows: Iterable<{ updated_at?: string } | null>): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    const at = row?.updated_at;
    if (at && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  }
  return latest;
}

/**
 * Shows the notes, photos, videos and audio other people add on an open walk.
 * The rows join the page's own copy of the walk, so every panel shows them.
 */
export function useLiveContent({
  walkthroughId,
  nodeNotes,
  walkthroughNotes,
  nodeMedia,
  nodeAudio,
  globalMedia,
  pendingMediaUploads,
  dispatch,
  enabled,
}: {
  walkthroughId: string;
  nodeNotes: Record<string, NoteRecord>;
  walkthroughNotes: NoteRecord | null;
  nodeMedia: Record<string, MediaRecord[]>;
  nodeAudio: Record<string, MediaRecord[]>;
  globalMedia: readonly MediaRecord[];
  pendingMediaUploads: ReadonlyMap<string, readonly PendingMediaUpload[]>;
  dispatch: Dispatch<PinLayerAction>;
  enabled: boolean;
}) {
  const here = { nodeNotes, walkthroughNotes, nodeMedia, nodeAudio, globalMedia, pendingMediaUploads };
  const hereRef = useRef(here);
  useEffect(() => {
    hereRef.current = here;
  });

  // A note typed in another tab of this browser shows here too. Without it
  // this tab went on showing the older words it had typed itself: the saved
  // note came in while the other tab's draft still lay there (KAL-1048).
  useEffect(() => {
    const onOtherTab = ({ key, newValue: text }: StorageEvent) => {
      if (key === null || text === null) return;
      if (key === draftKey.drawer(walkthroughId)) {
        dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text });
        return;
      }
      const pinId = nodeOfNotesDraft(walkthroughId, key);
      if (pinId) dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId, text });
    };
    window.addEventListener("storage", onOtherTab);
    return () => window.removeEventListener("storage", onOtherTab);
  }, [dispatch, walkthroughId]);

  useEffect(() => {
    if (!enabled) return;
    const client = liveClientOrNull();
    if (!client) return;
    let stopped = false;
    const goneHere = new Set<string>();

    const stopNotes = followWalkRows<LiveNoteRow>({
      client,
      walkthroughId,
      table: "notes",
      columns: NOTE_COLUMNS,
      since: () => newestOf([...Object.values(hereRef.current.nodeNotes), hereRef.current.walkthroughNotes]),
      take: (rows) => {
        const notes: LiveNote[] = [];
        for (const { deleted_at, ...note } of rows) {
          if (note.floor_id) continue;
          const key = note.node_id
            ? draftKey.node(walkthroughId, note.node_id, "notes")
            : draftKey.drawer(walkthroughId);
          // An answer from before this page's own last save.
          if ((note.version ?? 0) < (getConfirmedNoteVersion(key) ?? 0)) continue;
          notes.push({ ...note, deleted: deleted_at !== null });
          // Words still being typed here stay; their save finds the newer note.
          if (readDraft(key) === null) dispatch({ type: "NOTE_READ_LIVE", pinId: note.node_id });
        }
        if (notes.length) dispatchWalkthroughEvent("walkthrough.content.live", { walkthroughId, notes });
      },
    });

    const showMedia = async (rows: LiveMediaRow[]) => {
      const known = new Map(
        [
          ...Object.values(hereRef.current.nodeMedia).flat(),
          ...Object.values(hereRef.current.nodeAudio).flat(),
          ...hereRef.current.globalMedia,
        ].map((media) => [media.id, media]),
      );
      const unsigned = rows.filter((row) => row.deleted_at === null && !known.get(row.id)?.signedUrl);
      const urls = new Map(
        unsigned.length
          ? (
              await refreshWalkthroughViewerAssetUrls(
                walkthroughId,
                unsigned.map((row) => row.storage_path),
              ).catch(() => [])
            ).map(({ storagePath, ...url }) => [storagePath, url])
          : [],
      );
      if (stopped) return;
      const media: LiveMedia[] = rows.map(({ deleted_at, ...row }) => ({
        ...row,
        ...urls.get(row.storage_path),
        deleted: deleted_at !== null,
      }));
      dispatchWalkthroughEvent("walkthrough.content.live", { walkthroughId, media });
      // One added on this page also stands in the page's own list.
      for (const { deleted, ...record } of media) {
        if (!record.node_id) continue;
        if (deleted) {
          goneHere.add(record.id);
          dispatch({ type: "MEDIA_DELETED", pinId: record.node_id, mediaId: record.id });
        } else if (goneHere.delete(record.id)) {
          dispatch({ type: "MEDIA_RESTORED", pinId: record.node_id, record });
        }
      }
    };

    const stopMedia = followWalkRows<LiveMediaRow>({
      client,
      walkthroughId,
      table: "media_assets",
      columns: MEDIA_COLUMNS,
      since: () =>
        newestOf([
          ...Object.values(hereRef.current.nodeMedia).flat(),
          ...Object.values(hereRef.current.nodeAudio).flat(),
          ...hereRef.current.globalMedia,
        ]),
      take: (rows) => {
        // One this page is still sending shows as its own tile. Both at once
        // would show it twice.
        const sending = (nodeId: string | null) =>
          Boolean(nodeId && hereRef.current.pendingMediaUploads.get(nodeId)?.some(({ status }) => status === "uploading"));
        const waiting = rows.filter((row) => sending(row.node_id));
        const ready = rows.filter((row) => !waiting.includes(row));
        if (ready.length) void showMedia(ready);
        return waiting.map(({ id }) => id);
      },
    });

    return () => {
      stopped = true;
      stopNotes();
      stopMedia();
    };
  }, [dispatch, enabled, walkthroughId]);
}

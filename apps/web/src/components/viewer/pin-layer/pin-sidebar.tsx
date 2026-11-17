"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { usePhoneWidth } from "../use-phone-width";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { PinSidebarPanel } from "./pin-sidebar-panel";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { enqueueNoteSave } from "./note-save-queue";
import {
  updateNodeAction,
  upsertNodeNotesAction,
} from "@/app/actions/node-actions";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { isNotesEmpty } from "./smart-delete-behavior";
import { nodeUpdateCommand } from "./node-history";
import { useRecordNodeHistory } from "./use-node-history";
import { useTitleEditBaseline } from "./use-title-edit-baseline";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import type {
  NodeRecord,
  NoteRecord,
  MediaRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
} from "@/lib/walkthroughs";

const NOTES_DEBOUNCE_MS = 750;
const MAX_MEDIA_FILES = 10; // UI-SPEC default: max-files-at-once 10

export type PinSidebarProps = {
  walkthroughId: string;
  open: boolean;
  node: NodeRecord | null;
  notes: NoteRecord | null;
  /** Per-pin photo + video assets — renders MEDIA carousel when non-empty (D-29). */
  nodeMedia: MediaRecord[];
  pendingMediaUploads?: ReadonlyArray<PendingMediaUpload>;
  /** Per-pin audio assets — renders AUDIO carousel when non-empty (D-29). */
  nodeAudio: MediaRecord[];
  dispatch: Dispatch<PinLayerAction>;
  // Phase 03.5-03 (D-11): toolbar loadout state from pinReducer; piped to TipTapEditor
  // → TipTapToolbar so the auto-swap effect (cursor-in-cell) and Done dispatch work.
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  // Phase 5 Plan 02 — playback / range state for the Audio section.
  activeRecording?: AudioRecordingRecord | null;
  latestCompletedRecording?: AudioRecordingRecord | null;
  audioRanges?: ReadonlyArray<AudioRangeRecord>;
  playbackSeekRef?: React.MutableRefObject<((nodeId: string) => void) | null>;
  portalRootId?: string;
};

export function PinSidebar({
  walkthroughId,
  open,
  node,
  notes,
  nodeMedia,
  pendingMediaUploads = [],
  nodeAudio,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  activeRecording = null,
  latestCompletedRecording = null,
  audioRanges = [],
  playbackSeekRef,
  portalRootId = "viewer-pin-sidebar-root",
}: PinSidebarProps) {
  // Render the panel always (so the slide-out animation plays); inner content
  // only renders when `open` is true and `node` is non-null (avoids stale flash on close).
  const titleKey = node ? draftKey.node(walkthroughId, node.id, "title") : null;
  const recordNodeHistory = useRecordNodeHistory();
  const titleBaseline = useTitleEditBaseline(node?.title ?? "");
  const notesKey = node ? draftKey.node(walkthroughId, node.id, "notes") : null;

  const initialNotesContent = node
    ? (readDraft(draftKey.node(walkthroughId, node.id, "notes")) ?? notes?.text ?? null)
    : null;
  const [sidebarState, setSidebarState] = useState(() => ({
    lastSeenNodeId: node?.id ?? null,
    titleVal: node?.title ?? "",
    notesContent: initialNotesContent,
    noteCounted: !isNotesEmpty(initialNotesContent),
  }));

  // 03.5-09g: lightbox state — reused on every nodeId; reset on node change.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const currentNodeId = node?.id ?? null;
  if (currentNodeId !== sidebarState.lastSeenNodeId) {
    // Flush state for the new node without a render cycle via "derived state from props" pattern.
    setSidebarState({
      lastSeenNodeId: currentNodeId,
      titleVal: node?.title ?? "",
      notesContent: initialNotesContent,
      noteCounted: !isNotesEmpty(initialNotesContent),
    });
  }
  const titleVal = sidebarState.titleVal;
  const notesContent = sidebarState.notesContent;

  const [, startTitleSave] = useTransition();

  // Notes auto-save with 750ms debounce (D-38 / UI-SPEC auto-save debounce).
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hidden file input ref for Add media (D-26).
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Phase 03.5-04 (D-14): editor-flavor image upload handler. Same factory as
  // popup.tsx; closes over the current node's id (no-op when node is null).
  const handlerNodeId = node?.id ?? null;
  const imageUploadHandler = useMemo(
    () =>
      handlerNodeId
        ? createImageUploadHandler({ walkthroughId, nodeId: handlerNodeId })
        : undefined,
    [handlerNodeId, walkthroughId],
  );

  function handleTitleBlur() {
    const baseline = titleBaseline.take();
    if (!node || !titleKey) return;
    const trimmed = titleVal.trim();
    const nodeId = node.id;
    if (trimmed === baseline.trim()) {
      clearDraft(titleKey);
      if (node.title !== baseline) {
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      }
      return;
    }
    if (trimmed.length === 0) {
      setSidebarState((current) => ({ ...current, titleVal: baseline }));
      clearDraft(titleKey);
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      return;
    }
    startTitleSave(async () => {
      // Offline (KAL-684): the action rejects. Keep the typed title and its
      // draft; draft-resend.ts sends it once the connection is back. (A
      // rejection left to the transition would close the viewer.)
      const result = await updateNodeAction({ nodeId, title: trimmed }).catch(() => null);
      if (!result) return;
      if (result.ok) {
        clearDraft(titleKey);
        recordNodeHistory(
          nodeUpdateCommand(walkthroughId, nodeId, { title: baseline }, { title: trimmed }),
        );
        dispatchWalkthroughEvent("walkthrough.node.updated", {
          walkthroughId,
          nodeId,
          fields: { title: trimmed },
        });
      } else {
        // Refused for good: the draft would only bring the refused title back.
        clearDraft(titleKey);
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
        setSidebarState((current) => ({ ...current, titleVal: baseline }));
      }
    });
  }

  function handleNotesChange(json: string) {
    if (!node || !notesKey) return;
    const hasNotesNow = !isNotesEmpty(json);
    if (hasNotesNow !== sidebarState.noteCounted) {
      dispatchWalkthroughEvent("walkthrough.notes.changed", {
        walkthroughId,
        scope: "node",
        id: node.id,
        delta: hasNotesNow ? 1 : -1,
      });
    }
    setSidebarState((current) => ({
      ...current,
      notesContent: json,
      noteCounted: hasNotesNow,
    }));
    writeDraft(notesKey, json);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      void enqueueNoteSave(notesKey, async () => {
        const result = await upsertNodeNotesAction({ nodeId: node.id, text: json });
        if (result.ok && readDraft(notesKey) === json) {
          clearDraft(notesKey);
          dispatchWalkthroughEvent("walkthrough.notes.saved", {
            walkthroughId,
            scope: "node",
            id: node.id,
          });
        }
      });
    }, NOTES_DEBOUNCE_MS);
  }

  function handleTitleChange(value: string) {
    setSidebarState((current) => ({ ...current, titleVal: value }));
    if (titleKey) writeDraft(titleKey, value);
    if (node) dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: node.id, title: value });
  }

  function handleCloseSidebar() {
    if (!node) return;
    dispatch({ type: "SIDEBAR_CLOSED" });
    dispatch({ type: "POPUP_OPENED", pinId: node.id });
  }

  function handleMediaDeleted(mediaId: string) {
    if (!node) return;
    dispatch({
      type: "MEDIA_DELETED",
      pinId: node.id,
      mediaId,
    });
  }

  function startUpload(localId: string, file: File, kind: "photo" | "video") {
    if (!node) return;
    void (async () => {
      const result = await uploadPinMedia({ nodeId: node.id, file });
      if (!result.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: node.id, localId, error: result.reason });
        dispatchWalkthroughEvent("walkthrough.media.failed", {
          walkthroughId,
          nodeId: node.id,
          localId,
          kind,
          counted: true,
        });
        return;
      }
      const urlRes = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.mediaAssetId,
      });
      if (!urlRes.ok) {
        dispatch({ type: "MEDIA_UPLOAD_FAILED", pinId: node.id, localId, error: urlRes.reason });
        dispatchWalkthroughEvent("walkthrough.media.failed", {
          walkthroughId,
          nodeId: node.id,
          localId,
          kind,
          counted: true,
        });
        return;
      }
      dispatch({
        type: "MEDIA_UPLOAD_CONFIRMED",
        pinId: node.id,
        localId,
        record: {
          id: result.mediaAssetId,
          kind,
          node_id: node.id,
          captured_at_ms: Date.now(),
          storage_path: "",
          created_during_recording_id: result.createdDuringRecordingId,
          createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
          signedUrl: urlRes.signedReadUrl,
        },
      });
    })();
  }

  // Add media file picker handler (D-26) — same as popup but sidebar uses thumbSize="full".
  function onFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    if (!node) return;
    const files = Array.from(e.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    e.target.value = "";
    for (const file of files) {
      const localId = `sidebar-${node.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const kind = file.type.startsWith("video/") ? "video" : "photo";
      dispatchWalkthroughEvent("walkthrough.media.started", {
        walkthroughId,
        nodeId: node.id,
        localId,
        kind,
      });
      dispatch({
        type: "MEDIA_UPLOAD_STARTED",
        pinId: node.id,
        upload: { localId, fileName: file.name, kind, status: "uploading", file },
      });
      startUpload(localId, file, kind);
    }
  }

  // Cleanup debounce timer on unmount.
  useEffect(() => () => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
  }, []);

  // 03.5-09 polish: portal to #viewer-pin-sidebar-root (sibling of the canvas
  // viewport, NOT document.body) so the sidebar inherits the canvas viewport's
  // vertical bounds and never extends over the top header bar. Mirrors the
  // notes-drawer portal-to-rail-root pattern.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      setPortalTarget(document.getElementById(portalRootId));
    });
  }, [portalRootId]);

  // 03.5-09 polish: drive --pin-sidebar-width on document.documentElement so
  // the canvas viewport (right-[max(--notes-rail-width,--pin-sidebar-width)])
  // and zoom-controls reflow when the sidebar opens, mirroring how
  // notes-drawer pushes the canvas via --notes-rail-width.
  // On a phone the sidebar covers the drawing rather than pushing it.
  const isPhone = usePhoneWidth();
  useEffect(() => {
    if (open && !isPhone) {
      document.documentElement.style.setProperty("--pin-sidebar-width", "380px");
    } else {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    }
    return () => {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    };
  }, [open, isPhone]);

  if (!portalTarget) return null;
  return createPortal(
    <PinSidebarPanel
      open={open}
      node={node}
      titleVal={titleVal}
      notesContent={notesContent}
      nodeMedia={nodeMedia}
      pendingMediaUploads={pendingMediaUploads}
      nodeAudio={nodeAudio}
      activeRecording={activeRecording}
      latestCompletedRecording={latestCompletedRecording}
      audioRanges={audioRanges}
      playbackSeekRef={playbackSeekRef}
      toolbarLoadout={toolbarLoadout}
      toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
      dispatch={dispatch}
      imageUploadHandler={imageUploadHandler}
      fileInputRef={fileInputRef}
      lightboxIndex={lightboxIndex}
      onTitleChange={handleTitleChange}
      onTitleBlur={handleTitleBlur}
      onTitleFocus={titleBaseline.begin}
      onFilesSelected={onFilesSelected}
      onCloseSidebar={handleCloseSidebar}
      onMediaItemClick={setLightboxIndex}
      onCloseLightbox={() => setLightboxIndex(null)}
      onDeleteMedia={handleMediaDeleted}
      onNotesChange={handleNotesChange}
    />,
    portalTarget,
  );
}

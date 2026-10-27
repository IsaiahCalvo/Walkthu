"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { PinSidebarPanel } from "./pin-sidebar-panel";
import { SIDEBAR_RESERVED_WIDTH } from "./pin-sidebar-styles";
import { draftKey, readDraft, writeDraft, clearDraft } from "./pin-draft-persistence";
import { enqueueNoteSave, hasPendingNoteSave } from "./note-save-queue";
import { useNoteAutosave } from "./use-note-autosave";
import { useIsReadonly } from "../viewer-mode";
import {
  updateNodeAction,
  upsertNodeNotesAction,
} from "@/app/actions/node-actions";
import { getSignedReadUrlForMediaAssetAction } from "@/app/actions/media-actions";
import { uploadPinMedia } from "@/lib/pin-media";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { isNotesEmpty } from "./smart-delete-behavior";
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
  const isReadonly = useIsReadonly();
  // Render the panel always (so the slide-out animation plays); inner content
  // only renders when `open` is true and `node` is non-null (avoids stale flash on close).
  const titleKey = node ? draftKey.node(walkthroughId, node.id, "title") : null;
  const notesKey = node ? draftKey.node(walkthroughId, node.id, "notes") : null;

  const initialNotesContent = node
    ? (isReadonly ? notes?.text ?? null : readDraft(draftKey.node(walkthroughId, node.id, "notes")) ?? notes?.text ?? null)
    : null;
  const [sidebarState, setSidebarState] = useState(() => ({
    lastSeenNodeId: node?.id ?? null,
    lastSeenReadonly: isReadonly,
    titleVal: (!isReadonly && titleKey ? readDraft(titleKey) : null) ?? node?.title ?? "",
    notesContent: initialNotesContent,
  }));

  // 03.5-09g: lightbox state — reused on every nodeId; reset on node change.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const currentNodeId = node?.id ?? null;
  if (currentNodeId !== sidebarState.lastSeenNodeId || isReadonly !== sidebarState.lastSeenReadonly) {
    // Flush state for the new node without a render cycle via "derived state from props" pattern.
    setSidebarState({
      lastSeenNodeId: currentNodeId,
      lastSeenReadonly: isReadonly,
      titleVal: (!isReadonly && titleKey ? readDraft(titleKey) : null) ?? node?.title ?? "",
      notesContent: initialNotesContent,
    });
  }
  const titleVal = sidebarState.titleVal;
  const notesContent = sidebarState.notesContent;

  const [, startTitleSave] = useTransition();

  const saveNodeId = node?.id ?? null;
  const saveNotes = useCallback((json: string) => saveNodeId
    ? upsertNodeNotesAction({ nodeId: saveNodeId, text: json })
    : Promise.resolve({ ok: false, reason: "No pin selected." }), [saveNodeId]);
  const onNotesSaved = useCallback(() => {
    if (!saveNodeId) return;
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "node",
      id: saveNodeId,
    });
  }, [saveNodeId, walkthroughId]);
  const notesAutosave = useNoteAutosave({
    key: notesKey,
    save: saveNotes,
    onSaved: onNotesSaved,
    debounceMs: NOTES_DEBOUNCE_MS,
  });
  const { flush: flushNotes } = notesAutosave;
  useEffect(() => {
    if (!open) void flushNotes();
  }, [open, flushNotes]);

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
    if (isReadonly || !node || !titleKey) return;
    const trimmed = titleVal.trim();
    if (trimmed === node.title.trim() && !hasPendingNoteSave(titleKey)) {
      if (readDraft(titleKey) === titleVal) clearDraft(titleKey);
      return;
    }
    if (trimmed.length === 0) {
      setSidebarState((current) => ({ ...current, titleVal: node.title }));
      if (readDraft(titleKey) === titleVal) clearDraft(titleKey);
      return;
    }
    startTitleSave(async () => {
      try {
        await enqueueNoteSave(titleKey, async () => {
          const result = await updateNodeAction({ nodeId: node.id, title: trimmed });
          if (!result.ok) return;
          const currentDraft = readDraft(titleKey);
          if (currentDraft !== null && currentDraft !== titleVal) return;
          if (currentDraft === titleVal) clearDraft(titleKey);
          dispatchWalkthroughEvent("walkthrough.node.updated", {
            walkthroughId,
            nodeId: node.id,
            fields: { title: trimmed },
          });
        });
      } catch {
        // Keep the entered title and its recovery draft when the action rejects.
      }
    });
  }

  function handleNotesChange(json: string) {
    if (isReadonly || !node || !notesKey) return;
    const hasNotesNow = !isNotesEmpty(json);
    if (hasNotesNow !== !isNotesEmpty(notesAutosave.content ?? sidebarState.notesContent)) {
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
    }));
    notesAutosave.schedule(json);
    dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: node.id, text: json });
  }

  function handleTitleChange(value: string) {
    if (isReadonly) return;
    setSidebarState((current) => ({ ...current, titleVal: value }));
    if (titleKey) writeDraft(titleKey, value);
    if (node) dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: node.id, title: value });
  }

  function handleCloseSidebar() {
    if (!node) return;
    void notesAutosave.flush();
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

  // The sidebar sits beside the workspace rail, so the canvas and zoom controls
  // must reserve their combined width even while the workspace is collapsed.
  useEffect(() => {
    if (open) {
      document.documentElement.style.setProperty("--pin-sidebar-width", SIDEBAR_RESERVED_WIDTH);
    } else {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    }
    return () => {
      document.documentElement.style.removeProperty("--pin-sidebar-width");
    };
  }, [open]);

  if (!portalTarget) return null;
  return createPortal(
    <PinSidebarPanel walkthroughId={walkthroughId}
      open={open}
      node={node}
      titleVal={titleVal}
      notesContent={notesAutosave.content ?? notesContent}
      notesDocumentId={notesKey ?? undefined}
      notesSaveState={notesAutosave.status}
      notesSaveError={notesAutosave.error ?? undefined}
      onRetryNotesSave={notesAutosave.retry}
      onFlushNotesSave={notesAutosave.flush}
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

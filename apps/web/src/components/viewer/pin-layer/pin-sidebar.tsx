"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { createPortal } from "react-dom";
import { usePanelsOverlay, usePhoneLayout } from "@/lib/phone-layout";
import { usePhoneWidth } from "../use-phone-width";
import { useSidePanelRoom } from "../side-panel-room";
import { BeforeCommit } from "../before-commit";
import { viewerScopeForId } from "../viewer-scope";
import { beginPanelGlide, glidePanelChange, type PanelGlide } from "@/lib/panel-glide";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { PinSidebarPanel } from "./pin-sidebar-panel";
import {
  draftKey,
  readDraft,
  readDraftBaseVersion,
  writeDraft,
  clearDraft,
} from "./pin-draft-persistence";
import { enqueueNoteSave } from "./note-save-queue";
import {
  applyNoteSaveResult,
  getNoteConflict,
  resolveNoteBaseVersion,
} from "./note-conflict-store";
import type { DropMoment } from "./node-drop-moment";
import { NoteConflictBanner } from "./note-conflict-banner";
import { useNoteConflictResolution } from "./use-note-conflict-resolution";
import { upsertNodeNotesAction } from "@/app/actions/node-actions";
import { isUnreachable } from "@/lib/server-reach";
import { usePopupMediaUpload } from "./use-popup-media-upload";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { savedNodeId } from "./saved-node-ids";
import { isNotesEmpty, isUnsavedNodeId } from "./smart-delete-behavior";
import { nodeUpdateCommand } from "./node-history";
import { useTrackNodeStep } from "./use-node-history";
import { dropTyped, sendTypedNow, sendTypedSoon } from "./typed-saves";
import { useTagSaves } from "./use-tag-saves";
import { useTitleEditBaseline } from "./use-title-edit-baseline";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import type {
  NodeRecord,
  NoteRecord,
  MediaRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
} from "@/lib/walkthroughs";

export type PinSidebarProps = {
  walkthroughId: string;
  open: boolean;
  node: NodeRecord | null;
  notes: NoteRecord | null;
  /**
   * The note as last typed this session (pin-state recentNoteText). Note
   * saves don't refresh `notes`, so without it the panel opened blank for a
   * note written in the pop-up and the first keystroke saved over it (#1024).
   */
  recentNoteText?: string | null;
  notesLoaded?: boolean;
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
  audioLoaded?: boolean;
  dropMoment?: DropMoment | null;
  portalRootId?: string;
  /** Category and Location rows, the same ones the pop-up shows. */
  fields?: React.ReactNode;
};

export function PinSidebar({
  walkthroughId,
  open,
  node,
  notes,
  recentNoteText = null,
  notesLoaded,
  nodeMedia,
  pendingMediaUploads = [],
  nodeAudio,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  activeRecording = null,
  latestCompletedRecording = null,
  audioRanges = [],
  audioLoaded = true,
  dropMoment = null,
  portalRootId = "viewer-pin-sidebar-root",
  fields = null,
}: PinSidebarProps) {
  // Render the panel always (so the slide-out animation plays); inner content
  // only renders when `open` is true and `node` is non-null (avoids stale flash on close).
  const phone = usePhoneLayout();
  const titleKey = node ? draftKey.node(walkthroughId, node.id, "title") : null;
  const trackNodeStep = useTrackNodeStep();
  const titleBaseline = useTitleEditBaseline(node?.title ?? "", node?.id ?? "");
  const tagSaves = useTagSaves(walkthroughId, node?.id ?? "", titleBaseline);
  const titleEdited = useRef(false);
  const notesKey = node ? draftKey.node(walkthroughId, node.id, "notes") : null;

  const initialNotesContent = node
    ? (readDraft(draftKey.node(walkthroughId, node.id, "notes")) ??
      recentNoteText ??
      notes?.text ??
      null)
    : null;
  const [sidebarState, setSidebarState] = useState(() => ({
    lastSeenNodeId: node?.id ?? null,
    syncedTitle: node?.title ?? "",
    titleVal: node?.title ?? "",
    notesContent: initialNotesContent,
    noteCounted: !isNotesEmpty(initialNotesContent),
    syncedSource: initialNotesContent,
  }));

  // 03.5-09g: lightbox state — reused on every nodeId; reset on node change.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const currentNodeId = node?.id ?? null;
  if (currentNodeId !== sidebarState.lastSeenNodeId) {
    // Flush state for the new node without a render cycle via "derived state from props" pattern.
    setSidebarState({
      lastSeenNodeId: currentNodeId,
      syncedTitle: node?.title ?? "",
      titleVal: node?.title ?? "",
      notesContent: initialNotesContent,
      noteCounted: !isNotesEmpty(initialNotesContent),
      syncedSource: initialNotesContent,
    });
  } else if ((node?.title ?? "") !== sidebarState.syncedTitle) {
    const title = node?.title ?? "";
    // The viewer echoes each keystroke in node.title. Use the title from
    // before editing began to tell whether the input has an unsaved change.
    const previousTitle = titleBaseline.peek() ?? sidebarState.syncedTitle;
    const untouched = !titleEdited.current || sidebarState.titleVal === previousTitle;
    if (untouched) {
      titleEdited.current = false;
      titleBaseline.take();
    }
    setSidebarState({
      ...sidebarState,
      syncedTitle: title,
      titleVal: untouched ? title : sidebarState.titleVal,
    });
  } else if (initialNotesContent !== sidebarState.syncedSource) {
    // The saved note landed after the sidebar opened. Show it unless the
    // person has typed since, so a keystroke can't save over it.
    const untouched = sidebarState.notesContent === sidebarState.syncedSource;
    setSidebarState({
      ...sidebarState,
      syncedSource: initialNotesContent,
      ...(untouched
        ? {
            notesContent: initialNotesContent,
            noteCounted: !isNotesEmpty(initialNotesContent),
          }
        : null),
    });
  }
  const titleVal = sidebarState.titleVal;
  const notesContent = sidebarState.notesContent;
  const notesContentRef = useRef(notesContent);
  notesContentRef.current = notesContent;
  const noteCountedRef = useRef(sidebarState.noteCounted);
  noteCountedRef.current = sidebarState.noteCounted;
  const noteVersionRef = useRef(notes?.version);
  noteVersionRef.current = notes?.version;
  const notesLoadedRef = useRef(notesLoaded);
  notesLoadedRef.current = notesLoaded;

  const [, startTitleSave] = useTransition();

  // A conflict's answer takes the place of the waiting save (typed-saves.ts).
  const cancelPendingDebounce = useCallback(() => {
    if (notesKey) dropTyped(notesKey);
  }, [notesKey]);

  // The panel moved to another Node, or closed, before the pause was over.
  useEffect(() => {
    if (!notesKey) return;
    return () => sendTypedNow(notesKey);
  }, [notesKey]);

  const setSidebarNotesContent = useCallback((next: string | null) => {
    setSidebarState((current) => ({
      ...current,
      notesContent: next,
      noteCounted: !isNotesEmpty(next),
    }));
  }, []);

  const handleNotesOptimistic = useCallback(
    (text: string) => {
      if (!node) return;
      const hasNotesNow = !isNotesEmpty(text);
      if (hasNotesNow !== noteCountedRef.current) {
        noteCountedRef.current = hasNotesNow;
        dispatchWalkthroughEvent("walkthrough.notes.changed", {
          walkthroughId,
          scope: "node",
          id: node.id,
          delta: hasNotesNow ? 1 : -1,
        });
      }
      dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: node.id, text });
    },
    [dispatch, node, walkthroughId],
  );

  const emitNodeNotesSaved = useCallback(() => {
    if (!node) return;
    dispatchWalkthroughEvent("walkthrough.notes.saved", {
      walkthroughId,
      scope: "node",
      id: node.id,
    });
  }, [node, walkthroughId]);

  const saveSidebarNodeNote = useCallback(
    ({ text, expectedVersion }: { text: string; expectedVersion: number }) => {
      if (!node) {
        return Promise.resolve({ ok: false as const, reason: "Node not found." });
      }
      return upsertNodeNotesAction({ nodeId: node.id, text, expectedVersion });
    },
    [node],
  );

  const {
    conflict: notesConflict,
    resolvingConflict: resolvingNotesConflict,
    conflictActionError: notesConflictError,
    handleKeepBoth: handleKeepBothNotes,
    handleSaveMyDraft: handleSaveMyNotesDraft,
    handleDiscardMyDraft: handleDiscardMyNotesDraft,
  } = useNoteConflictResolution({
    draftStorageKey: notesKey,
    getCurrentContent: () => notesContentRef.current,
    setContent: setSidebarNotesContent,
    onOptimistic: handleNotesOptimistic,
    onSaved: emitNodeNotesSaved,
    saveNote: saveSidebarNodeNote,
    cancelPendingDebounce,
  });

  // Phase 03.5-04 (D-14): editor-flavor image upload handler. Same factory as
  // popup.tsx; closes over the current node's id (no-op when node is null).
  const handlerNodeId = node?.id ?? null;
  const imageUploadHandler = useMemo(
    () =>
      handlerNodeId
        ? createImageUploadHandler({ walkthroughId, nodeId: handlerNodeId, dispatch })
        : undefined,
    [handlerNodeId, walkthroughId, dispatch],
  );

  function handleTitleBlur() {
    const baseline = titleBaseline.take();
    if (!node || !titleKey || !titleEdited.current) return;
    titleEdited.current = false;
    const trimmed = titleVal.trim();
    const nodeId = node.id;
    if (trimmed === baseline.trim()) {
      tagSaves.takeBack(baseline);
      clearDraft(titleKey);
      if (node.title !== baseline) {
        dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      }
      return;
    }
    if (trimmed.length === 0) {
      tagSaves.takeBack(baseline);
      setSidebarState((current) => ({ ...current, titleVal: baseline }));
      clearDraft(titleKey);
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: baseline });
      return;
    }
    if (node.title !== titleVal) {
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: trimmed });
    }
    startTitleSave(() => trackNodeStep(async () => {
      // Through the Node outbox (KAL-684 / #377): keeps offline renames on
      // this device and sends them automatically once back online.
      const result = await tagSaves.finish(trimmed, baseline).catch(() => null);
      if (!result || isUnreachable(result)) return null;
      if (result.ok) {
        clearDraft(titleKey);
        dispatchWalkthroughEvent("walkthrough.node.updated", {
          walkthroughId,
          nodeId,
          fields: { title: trimmed },
        });
        return nodeUpdateCommand(walkthroughId, nodeId, { title: baseline }, { title: trimmed });
      }
      // Refused for good: the draft would only bring the refused title back.
      clearDraft(titleKey);
      const kept = result.renamedTo ?? baseline;
      dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: nodeId, title: kept });
      setSidebarState((current) => ({ ...current, titleVal: kept }));
      return null;
    }));
  }

  function handleNotesChange(json: string) {
    if (!node || !notesKey) return;
    const nodeId = node.id;
    const hasNotesNow = !isNotesEmpty(json);
    if (hasNotesNow !== sidebarState.noteCounted) {
      dispatchWalkthroughEvent("walkthrough.notes.changed", {
        walkthroughId,
        scope: "node",
        id: nodeId,
        delta: hasNotesNow ? 1 : -1,
      });
    }
    setSidebarState((current) => ({
      ...current,
      notesContent: json,
      noteCounted: hasNotesNow,
    }));
    const baseVersion = resolveNoteBaseVersion(
      notesKey,
      noteVersionRef.current,
      notesLoadedRef.current,
    );
    writeDraft(
      notesKey,
      json,
      baseVersion !== undefined ? { baseVersion } : undefined,
    );
    dispatch({ type: "NODE_NOTES_OPTIMISTIC", pinId: nodeId, text: json });
    if (getNoteConflict(notesKey)) {
      dropTyped(notesKey);
      return;
    }
    sendTypedSoon(notesKey, () => {
      // Its Node may have been saved since: the draft moved to the saved id.
      const savedId = savedNodeId(nodeId);
      // Not saved yet: the note goes up after its Node (confirm-placed-node).
      if (isUnsavedNodeId(savedId)) return;
      const saveKey = draftKey.node(walkthroughId, savedId, "notes");
      void enqueueNoteSave(saveKey, async () => {
        if (getNoteConflict(saveKey)) return;
        // Already sent with its Node.
        if (saveKey !== notesKey && readDraft(saveKey) !== json) return;
        const expectedVersion =
          readDraftBaseVersion(saveKey) ??
          resolveNoteBaseVersion(
            saveKey,
            noteVersionRef.current,
            notesLoadedRef.current,
          );
        try {
          const result = await upsertNodeNotesAction({
            nodeId: savedId,
            text: json,
            ...(expectedVersion !== undefined ? { expectedVersion } : {}),
          });
          const outcome = applyNoteSaveResult({
            key: saveKey,
            sentText: json,
            sentExpectedVersion: expectedVersion,
            result,
          });
          if (outcome.clearedDraft) {
            dispatchWalkthroughEvent("walkthrough.notes.saved", {
              walkthroughId,
              scope: "node",
              id: nodeId,
            });
          }
        } catch {
          // Keep the local draft and base version for reconnect resend.
        }
      });
    });
  }

  function handleTitleChange(value: string) {
    titleBaseline.begin();
    titleEdited.current = true;
    setSidebarState((current) => ({ ...current, titleVal: value }));
    if (titleKey) {
      if (value === titleBaseline.peek()) clearDraft(titleKey);
      else writeDraft(titleKey, value);
      tagSaves.typed(value);
    }
    if (node) dispatch({ type: "NODE_TITLE_OPTIMISTIC", pinId: node.id, title: value });
  }

  function handleCloseSidebar() {
    if (!node) return;
    dispatch({ type: "SIDEBAR_CLOSED" });
    // On a phone the sheet covered the plan, so closing it goes back to the
    // plan: the card opening again would hide the Nodes under it (#1089).
    if (!phone) dispatch({ type: "POPUP_OPENED", pinId: node.id });
  }

  function handleMediaDeleted(mediaId: string) {
    if (!node) return;
    dispatch({
      type: "MEDIA_DELETED",
      pinId: node.id,
      mediaId,
    });
  }

  // The card's own upload, so a file that failed can be retried or dropped here too.
  const { fileInputRef, onFilesSelected, onRetryMediaUpload, onDismissMediaUpload } = usePopupMediaUpload({
    walkthroughId,
    nodeId: node?.id ?? "",
    dispatch,
    pendingMediaUploads,
  });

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

  // Drive --pin-sidebar-width so the canvas viewport
  // (right-[calc(--notes-rail-width + --pin-sidebar-width)]) and the floating
  // chrome make room while the sidebar slides in, on the same commit. They
  // take their new room at once and glide over from their old places on the
  // panel time (lib/panel-glide.ts); nothing animates `right`. It lives on
  // this viewer's own root (viewer-scope.ts), so another drawing tab never
  // inherits it. On a phone, and in a window too narrow for both, the sidebar
  // covers the drawing rather than pushing it.
  const isPhone = usePhoneWidth();
  const overlay = usePanelsOverlay();
  const width = open && !overlay ? "380px" : "";
  useSidePanelRoom(walkthroughId, open && !isPhone, 380, () => dispatch({ type: "SIDEBAR_CLOSED" }));
  const glideRef = useRef<PanelGlide | null>(null);
  const measureBefore = () => {
    glideRef.current = beginPanelGlide(viewerScopeForId(portalRootId));
  };
  useLayoutEffect(() => {
    const measured = glideRef.current;
    glideRef.current = null;
    const scope = viewerScopeForId(portalRootId);
    if (!scope) return;
    if (scope.style.getPropertyValue("--pin-sidebar-width") === width) return;
    glidePanelChange(scope, () => {
      if (width) scope.style.setProperty("--pin-sidebar-width", width);
      else scope.style.removeProperty("--pin-sidebar-width");
    }, measured);
  }, [width, portalRootId]);
  // Cleared only when the sidebar goes: clearing it between two widths
  // would hide the old width from the glide above.
  useLayoutEffect(() => {
    const scope = viewerScopeForId(portalRootId);
    return () => {
      scope?.style.removeProperty("--pin-sidebar-width");
    };
  }, [portalRootId]);

  if (!portalTarget) return null;
  return createPortal(
    <>
    <BeforeCommit change={width} read={measureBefore} />
    <PinSidebarPanel
      open={open}
      overlay={overlay}
      node={node}
      fields={fields}
      titleVal={titleVal}
      notesContent={notesContent}
      notesConflictBanner={
        notesConflict ? (
          <NoteConflictBanner
            conflict={notesConflict}
            busy={resolvingNotesConflict}
            error={notesConflictError}
            onKeepBoth={handleKeepBothNotes}
            onSaveMyDraft={handleSaveMyNotesDraft}
            onDiscardMyDraft={handleDiscardMyNotesDraft}
          />
        ) : null
      }
      nodeMedia={nodeMedia}
      pendingMediaUploads={pendingMediaUploads}
      nodeAudio={nodeAudio}
      activeRecording={activeRecording}
      latestCompletedRecording={latestCompletedRecording}
      audioRanges={audioRanges}
      audioLoaded={audioLoaded}
      dropMoment={dropMoment}
      toolbarLoadout={toolbarLoadout}
      toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
      dispatch={dispatch}
      imageUploadHandler={imageUploadHandler}
      fileInputRef={fileInputRef}
      lightboxIndex={lightboxIndex}
      onTitleChange={handleTitleChange}
      onTitleBlur={handleTitleBlur}
      onTitleFocus={() => {
        titleEdited.current = false;
        titleBaseline.begin();
      }}
      onFilesSelected={onFilesSelected}
      onRetryMediaUpload={onRetryMediaUpload}
      onDismissMediaUpload={onDismissMediaUpload}
      onCloseSidebar={handleCloseSidebar}
      onMediaItemClick={setLightboxIndex}
      onCloseLightbox={() => setLightboxIndex(null)}
      onDeleteMedia={handleMediaDeleted}
      onNotesChange={handleNotesChange}
    />
    </>,
    portalTarget,
  );
}

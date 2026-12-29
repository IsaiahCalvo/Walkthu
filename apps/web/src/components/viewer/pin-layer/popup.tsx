"use client";
import { useBackLayer } from "@/lib/back-layer";
import { usePhoneLayout } from "@/lib/phone-layout";
import { MediaFileInput } from "./media-file-input";
import { useMediaDrop } from "./use-media-drop";
import { useIsReadonly } from "../viewer-mode";
import { useCallback, useEffect, useMemo, useState, type Dispatch } from "react";
import {
  FloatingPortal,
  FloatingArrow,
} from "@floating-ui/react";
import {
  POPUP_CARD_CLASS,
  POPUP_CARD_STAGE_CLASS,
  POPUP_BODY_CLASS,
  POPUP_TAIL_FILL,
  POPUP_TAIL_STROKE,
} from "./popup-styles";
import { PopupHeader } from "./popup-header";
import { PopupPillHead } from "./popup-pill-head";
import { NodeTypePicker } from "./node-type-picker";
import { NodeSuiteRow } from "./node-suite-row";
import { isWebFeatureOn } from "@/lib/release-channel";
import { PopupIconRow } from "./popup-icon-row";
import { PopupTabStrip } from "./popup-tab-strip";
import {
  PopupAudioTabPanel,
  PopupMediaTabPanel,
  PopupNotesTabPanel,
} from "./popup-tab-panels";
import { createImageUploadHandler } from "./tiptap-image-upload";
import { isNotesEmpty } from "./smart-delete-behavior";
import {
  computeStage,
  pickDefaultTab,
  type PopupTab,
} from "./popup-model";
import { MediaLightbox } from "./media-lightbox";
import type { PinLayerAction, ToolbarLoadout, PendingMediaUpload } from "./pin-state";
import type {
  NodeRecord,
  NoteRecord,
  MediaRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
  NodeTypeRecord,
} from "@/lib/walkthroughs";
import { usePopupFloatingPosition } from "./use-popup-floating-position";
import { usePopupMediaUpload } from "./use-popup-media-upload";
import { usePopupAudioUpload } from "./use-popup-audio-upload";
import { splitPendingUploads } from "./pin-state-media";
import { usePopupNotes } from "./use-popup-notes";
import { usePopupKeyboardFocus } from "./use-popup-keyboard-focus";
import { usePopupGlide } from "./use-popup-glide";
import { NoteConflictBanner } from "./note-conflict-banner";

export {
  computeStage,
  pickDefaultTab,
  type PopupStage,
  type PopupTab,
} from "./popup-model";
import { escapeAlreadyHandled } from "./editor-escape";
import type { DropMoment } from "./node-drop-moment";

export type PopupProps = {
  walkthroughId: string;
  node: NodeRecord;
  pinElement: HTMLElement | null;
  freshFocus: boolean; // D-04: select-all title on freshly-placed pin
  dispatch: Dispatch<PinLayerAction>;
  /** Deletes this Node (the header's Delete); left out where it can't be. */
  onDelete?: () => void;
  /** Per-pin notes — used to decide Add notes button vs editor (D-25). */
  notes: NoteRecord | null;
  notesLoaded?: boolean;
  /**
   * Plan 03-09: in-session cached note text (PinLayer state.recentNoteText).
   * Preferred over `notes.text` so close+reopen retains current-session edits
   * even though Server Actions don't revalidate the route.
   */
  recentNoteText?: string;
  /** Per-pin photo + video assets — renders MEDIA carousel when non-empty (D-29). */
  nodeMedia: MediaRecord[];
  /** Per-pin audio assets — renders AUDIO carousel when non-empty (D-29). */
  nodeAudio: MediaRecord[];
  /**
   * Per-pin in-flight upload entries (03.5-09c). Drives the popup status line:
   *   "Uploading photo.jpg…" / "Upload failed — too large [Dismiss]".
   * Server-confirmed records flow through state.confirmedMedia → nodeMedia
   * (merged in pin-layer.tsx), so the carousel updates instantly on success
   * without revalidatePath.
   */
  pendingMediaUploads?: ReadonlyArray<PendingMediaUpload>;
  /**
   * Canvas zoom (matches the value used by Pin). Popup scales itself with the
   * same sub-linear formula as the pin — proportional on zoom-out, sqrt on
   * zoom-in — so it stays visually balanced relative to the pin (user
   * feedback: at high zoom popup covered the pin; at low zoom popup looked
   * huge and far away).
   */
  zoom?: number;
  // Phase 03.5-03 (D-11): toolbar loadout state from pinReducer; passed through
  // to TipTapEditor → TipTapToolbar so the auto-swap effect can dispatch.
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  // Phase 5 Plan 02 — playback / range state for the Audio tab affordances.
  activeRecording?: AudioRecordingRecord | null;
  latestCompletedRecording?: AudioRecordingRecord | null;
  audioRanges?: ReadonlyArray<AudioRangeRecord>;
  audioLoaded?: boolean;
  dropMoment?: DropMoment | null;
  /** Template node types the user can switch this node to. */
  nodeTypes?: readonly NodeTypeRecord[];
  templates?: ReadonlyArray<{ id: string; name: string }>;
};

export function Popup({
  walkthroughId,
  node,
  pinElement,
  freshFocus,
  dispatch,
  notes,
  notesLoaded,
  recentNoteText,
  nodeMedia,
  nodeAudio,
  pendingMediaUploads = [],
  zoom = 1,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  activeRecording = null,
  latestCompletedRecording = null,
  audioRanges = [],
  audioLoaded = true,
  dropMoment = null,
  nodeTypes = [],
  templates,
  onDelete,
}: PopupProps) {
  // Read once per popup; the flag only changes between builds or reloads.
  const [suiteOn] = useState(() => isWebFeatureOn("suite"));
  const {
    content: notesContent,
    focusRequestId: notesFocusRequestId,
    handleNotesChange,
    hasExistingNotes,
    requestFocus: requestNotesFocus,
    conflict: notesConflict = null,
    resolvingConflict: resolvingNotesConflict = false,
    conflictActionError: notesConflictError = null,
    handleKeepBoth: handleKeepBothNotes,
    handleSaveMyDraft: handleSaveMyNotesDraft,
    handleDiscardMyDraft: handleDiscardMyNotesDraft,
  } = usePopupNotes({
    walkthroughId,
    nodeId: node.id,
    notes,
    recentNoteText,
    notesLoaded,
    dispatch,
  });

  // 03.5-09g: replaces the old `notesEditing` boolean. activeTab=null means
  // stage-2 (compact-mid icon row); any non-null value forces stage-3 with
  // that tab open. Default tab on reopen with content is always "notes" per
  // product decision (pickDefaultTab).
  const hasAnyExistingContent =
    hasExistingNotes || nodeMedia.length > 0 || nodeAudio.length > 0 || pendingMediaUploads.length > 0;
  // Files still on this device count as the Node's own.
  const { audio: waitingAudio, media: waitingMedia } = splitPendingUploads(pendingMediaUploads);
  const [activeTab, setActiveTab] = useState<PopupTab | null>(
    hasAnyExistingContent
      ? pickDefaultTab({
          hasMedia: nodeMedia.length + waitingMedia.length > 0,
          hasAudio: nodeAudio.length + waitingAudio.length > 0,
          hasNotes: hasExistingNotes,
        })
      : null,
  );
  // 03.5-09g: lightbox state — single instance shared by the popup's media
  // carousel; sidebar has its own.
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // On a phone Back closes the Node card (the Node stays picked) before it
  // leaves the walk, as Survey's marker card does.
  const phone = usePhoneLayout();
  useBackLayer(phone && lightboxIndex === null, () => dispatch({ type: "POPUPS_ALL_CLOSED", keepSelected: true }));

  // First Escape closes the open Node card while keeping the Node selected (#437).
  // Bubble on document so nested inputs (Tag, Location) revert/blur first and
  // preventDefault stops window-level tool shortcuts from firing on the same key.
  useEffect(() => {
    if (lightboxIndex !== null) return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        escapeAlreadyHandled(event) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      if (
        document.querySelector(
          '[data-testid="pin-popup"] [role="menu"], [data-testid="pin-popup"] [role="listbox"]',
        )
      ) {
        return;
      }
      event.preventDefault();
      dispatch({ type: "POPUPS_ALL_CLOSED", keepSelected: true });
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dispatch, lightboxIndex]);

  const {
    fileInputRef,
    onFilesSelected,
    openGlobalMediaLinkPanel,
    onRetryMediaUpload,
    onDismissMediaUpload,
  } = usePopupMediaUpload({
    walkthroughId,
    nodeId: node.id,
    dispatch,
    pendingMediaUploads,
  });

  const {
    audioAccept,
    audioCarouselRecording,
    audioError,
    audioFileInputRef,
    audioRecording,
    audioUploading,
    clearPendingAudioPreview,
    clearUploadedPendingAudioPreview,
    handleAudioFilePicked,
    pendingAudioPreview,
    startRecording,
    stopRecording,
  } = usePopupAudioUpload({
    walkthroughId,
    nodeId: node.id,
    dispatch,
  });

  // Phase 03.5-04 (D-14): editor-flavor image upload handler. Built once per
  // mount per nodeId — captures nodeId in the closure for pin-media uploads;
  // the editor instance is provided by TipTapEditor on each invocation
  // (toolbar click or FileHandler paste/drop), avoiding the lifecycle race
  // around useEditor({ immediatelyRender: false }).
  const imageUploadHandler = useMemo(
    () => createImageUploadHandler({ walkthroughId, nodeId: node.id, dispatch }),
    [node.id, walkthroughId, dispatch],
  );

  // ── Phase 03.5-06 (D-01, D-03): three-stage rendering ────────────────────
  // Computed every render — stage transitions are pure derivations of node
  // content + active tab state. recentNoteText is the in-session
  // cached notes text (pinReducer.recentNoteText.get(node.id)) — see
  // PopupProps doc above. Opening a tab forces stage = "full".
  const titleEmpty = node.title.trim().length === 0;
  const hasMedia = nodeMedia.length + waitingMedia.length > 0;
  const hasAudio = nodeAudio.length + waitingAudio.length > 0;
  const hasNotes = !isNotesEmpty(recentNoteText ?? notes?.text ?? null);
  const stage = computeStage({ titleEmpty, hasMedia, hasAudio, hasNotes, activeTab });
  const {
    context,
    floatingStyles,
    portalRoot,
    popupScale,
    setArrowElement,
    setFloatingRef,
    transformOrigin,
  } = usePopupFloatingPosition({ pinElement, zoom, stage });
  // 03.5-09g: in stage-3, derive an `effectiveTab` so the body always knows
  // which surface to render — defaults to "notes" if no explicit tab was
  // chosen yet (e.g. content reopen).
  const effectiveTab: PopupTab =
    activeTab ?? pickDefaultTab({ hasMedia, hasAudio, hasNotes });
  const tabBodyClass = "h-[168px] min-h-0 overflow-hidden flex flex-col";
  const setGlideCardRef = usePopupGlide(stage, popupScale, portalRoot);
  const [card, setCard] = useState<HTMLDivElement | null>(null);
  const setCardRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) setCard(node);
      setFloatingRef(node);
      setGlideCardRef(node);
    },
    [setFloatingRef, setGlideCardRef],
  );
  usePopupKeyboardFocus(card, node.id, pinElement);

  function selectPopupTab(next: PopupTab) {
    dispatch({ type: "FRESH_NODE_CONSUMED" });
    if (effectiveTab === "audio" && next !== "audio") {
      clearUploadedPendingAudioPreview();
    }
    if (effectiveTab === "media" && next !== "media") {
      dispatch({ type: "MEDIA_UPLOADED_PENDING_CLEARED", pinId: node.id });
    }
    if (next === "notes") requestNotesFocus();
    setActiveTab(next);
  }

  const readonly = useIsReadonly();
  const mediaDrop = useMediaDrop({
    inputRef: fileInputRef,
    enabled: !readonly,
    label: "Drop to add",
    onDropped: () => selectPopupTab("media"),
  });

  return (
    <FloatingPortal root={portalRoot}>
      <div
        ref={setCardRef}
        {...mediaDrop.dropProps}
        style={{
          ...floatingStyles,
          transform: `${floatingStyles.transform ?? ""} scale(${popupScale})`.trim(),
          transformOrigin,
        }}
        data-testid="pin-popup"
        data-keyboard-lifts=""
        data-pin-id={node.id}
        data-popup-stage={stage}
        className={`${POPUP_CARD_CLASS} ${POPUP_CARD_STAGE_CLASS[stage]}`}
      >
        {/* ── Stage 1 (compact-pill) — D-01: empty title + no content ──
            Inline minimal header per PLAN-CHECK note 5: bypasses <PopupHeader>
            so the rounded-full pill stays visually tight (no ⤢/✕ buttons).
            The "+" button opens the local Notes tab (NOT a reducer action),
            which forces computeStage → "full" on the next render.
        */}
        {stage === "compact-pill" && (
          <PopupPillHead
            walkthroughId={walkthroughId}
            nodeId={node.id}
            initialTitle={node.title}
            freshFocus={freshFocus}
            onPlusClick={() => {
              dispatch({ type: "FRESH_NODE_CONSUMED" });
              requestNotesFocus();
              setActiveTab("notes");
            }}
            dispatch={dispatch}
          />
        )}

        {/* ── Stage 2 (compact-mid) — D-01 default ── */}
        {stage === "compact-mid" && (
          <>
            <PopupHeader
              walkthroughId={walkthroughId}
              nodeId={node.id}
              initialTitle={node.title}
              freshFocus={freshFocus}
              dispatch={dispatch}
              onDelete={onDelete}
            />
            <NodeTypePicker
              walkthroughId={walkthroughId}
              nodeId={node.id}
              nodeTypeId={node.nodeTypeId}
              nodeTypes={nodeTypes}
              templates={templates}
              dispatch={dispatch}
            />
            {suiteOn ? <NodeSuiteRow walkthroughId={walkthroughId} node={node} /> : null}
            <PopupIconRow
              onNotes={() => selectPopupTab("notes")}
              onAudio={() => selectPopupTab("audio")}
              onMedia={() => selectPopupTab("media")}
            />
          </>
        )}

        {/* ── Stage 3 (full) — D-03: structured body with conditional sections ── */}
        {stage === "full" && (
          <>
            <PopupHeader
              walkthroughId={walkthroughId}
              nodeId={node.id}
              initialTitle={node.title}
              freshFocus={freshFocus}
              dispatch={dispatch}
              onDelete={onDelete}
            />
            <NodeTypePicker
              walkthroughId={walkthroughId}
              nodeId={node.id}
              nodeTypeId={node.nodeTypeId}
              nodeTypes={nodeTypes}
              templates={templates}
              dispatch={dispatch}
            />
            {suiteOn ? <NodeSuiteRow walkthroughId={walkthroughId} node={node} /> : null}

            {/* 03.5-09g: tabbed body. Tab strip swaps the body between the
                Notes editor, the Audio scrubber/uploader, and the Media
                gallery. The popup width stays fixed; only the active tab's
                surface gets vertical room (no more stacked scroll). */}
            <div className={POPUP_BODY_CLASS}>
              <PopupTabStrip
                activeTab={effectiveTab}
                onSelectTab={selectPopupTab}
              />

              {/* Fixed shared tab body. Notes may scroll inside its editor;
                  Audio and Media stay fixed because their carousels page items. */}
              <div className={tabBodyClass}>
                {/* ── NOTES tab ── */}
                {effectiveTab === "notes" && (
                  <PopupNotesTabPanel
                    content={notesContent}
                    conflictBanner={
                      notesConflict ? (
                        <NoteConflictBanner
                          conflict={notesConflict}
                          busy={resolvingNotesConflict}
                          error={notesConflictError}
                          density="compact"
                          onKeepBoth={handleKeepBothNotes}
                          onSaveMyDraft={handleSaveMyNotesDraft}
                          onDiscardMyDraft={handleDiscardMyNotesDraft}
                        />
                      ) : null
                    }
                    onChange={handleNotesChange}
                    focusRequestId={notesFocusRequestId}
                    toolbarLoadout={toolbarLoadout}
                    toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                    dispatch={dispatch}
                    imageUploadHandler={imageUploadHandler}
                  />
                )}

                {/* ── AUDIO tab — single-row header with two actions
                    (Record / Upload). Mirrors the Notes tab's rich-text
                    toolbar shape: one line of controls at the top, content
                    below. */}
                {effectiveTab === "audio" && (
                  <PopupAudioTabPanel
                    nodeId={node.id}
                    nodeAudio={nodeAudio}
                    waitingAudio={waitingAudio}
                    onRetryWaitingAudio={onRetryMediaUpload}
                    onRemoveWaitingAudio={onDismissMediaUpload}
                    hasAudio={hasAudio}
                    audioCarouselRecording={audioCarouselRecording}
                    audioError={audioError}
                    audioFileInputRef={audioFileInputRef}
                    audioRanges={audioRanges}
                    audioLoaded={audioLoaded}
                    dropMoment={dropMoment}
                    audioRecording={audioRecording}
                    audioUploading={audioUploading}
                    pendingAudioPreview={pendingAudioPreview}
                    activeRecording={activeRecording}
                    latestCompletedRecording={latestCompletedRecording}
                    clearPendingAudioPreview={clearPendingAudioPreview}
                    startRecording={startRecording}
                    stopRecording={stopRecording}
                    onAudioDeleted={(audioId) =>
                      dispatch({
                        type: "MEDIA_DELETED",
                        pinId: node.id,
                        mediaId: audioId,
                      })
                    }
                  />
                )}

                {/* ── MEDIA tab — order top-to-bottom (per 03.5-09j user
                    feedback): "Add" affordance, in-flight upload list,
                    then the carousel. */}
                {effectiveTab === "media" && (
                  <PopupMediaTabPanel
                    fileInputRef={fileInputRef}
                    nodeMedia={nodeMedia}
                    pendingMediaUploads={waitingMedia}
                    onGlobalMediaLinkPanel={openGlobalMediaLinkPanel}
                    onOpenLightbox={(idx) => setLightboxIndex(idx)}
                    onMediaDeleted={(mediaId) =>
                      dispatch({
                        type: "MEDIA_DELETED",
                        pinId: node.id,
                        mediaId,
                      })
                    }
                    onRetryMediaUpload={onRetryMediaUpload}
                    onDismissMediaUpload={onDismissMediaUpload}
                  />
                )}
              </div>
            </div>
          </>
        )}

        {/* Hidden file input — must remain mounted regardless of stage so the
            stage-2 Media icon click-through works without re-mounting the
            input element (which would lose the user's just-clicked event).
            The shared input checks the whole batch before uploading.
        */}
        <MediaFileInput inputRef={fileInputRef} onChange={onFilesSelected} />
        <input
          ref={audioFileInputRef}
          type="file"
          accept={audioAccept}
          onChange={handleAudioFilePicked}
          className="hidden"
          aria-hidden
        />

        {mediaDrop.veil}
        <FloatingArrow
          ref={setArrowElement}
          context={context}
          fill={POPUP_TAIL_FILL}
          stroke={POPUP_TAIL_STROKE}
          strokeWidth={1}
        />
      </div>

      {/* 03.5-09g: lightbox lives outside the popup card so it isn't clipped
          by the popup's overflow + transform; rendered into the same
          FloatingPortal root (which is the [data-popup-portal] container —
          it has overflow-hidden but the lightbox uses fixed inset-0 / 100%
          width to fill the viewport regardless). */}
      <MediaLightbox
        open={lightboxIndex !== null}
        items={nodeMedia}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </FloatingPortal>
  );
}

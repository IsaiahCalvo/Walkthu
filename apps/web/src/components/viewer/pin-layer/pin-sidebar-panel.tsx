"use client";

import type { ChangeEvent, Dispatch, KeyboardEvent, MutableRefObject, RefObject } from "react";
import { AudioCarousel } from "./audio-carousel";
import { AudioRangeControls } from "./audio-range-controls";
import { MediaCarousel } from "./media-carousel";
import { MediaLightbox } from "./media-lightbox";
import {
  SIDEBAR_BODY_CLASS,
  SIDEBAR_CLOSED_CLASS,
  SIDEBAR_HEAD_BTN_CLASS,
  SIDEBAR_HEAD_CLASS,
  SIDEBAR_OPEN_CLASS,
  SIDEBAR_OUTER_CLASS,
  SIDEBAR_SECTION_CLASS,
  SIDEBAR_SECTION_EYEBROW_CLASS,
  SIDEBAR_TITLE_INPUT_CLASS,
} from "./pin-sidebar-styles";
import { POPUP_BTN_GHOST_CLASS } from "./popup-styles";
import { TIPTAP_EDITOR_FULL_MIN_H } from "./tiptap-editor-styles";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import type { ImageUploadHandler } from "./tiptap-image-upload";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import type {
  AudioRangeRecord,
  AudioRecordingRecord,
  MediaRecord,
  NodeRecord,
} from "@/lib/walkthroughs";

type PinSidebarPanelProps = {
  open: boolean;
  node: NodeRecord | null;
  titleVal: string;
  notesContent: string | null;
  nodeMedia: MediaRecord[];
  pendingMediaUploads: ReadonlyArray<PendingMediaUpload>;
  nodeAudio: MediaRecord[];
  activeRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  audioRanges: ReadonlyArray<AudioRangeRecord>;
  playbackSeekRef?: MutableRefObject<((nodeId: string) => void) | null>;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  dispatch: Dispatch<PinLayerAction>;
  imageUploadHandler?: ImageUploadHandler;
  fileInputRef: RefObject<HTMLInputElement | null>;
  lightboxIndex: number | null;
  onTitleChange: (value: string) => void;
  onTitleBlur: () => void;
  onTitleFocus?: () => void;
  onFilesSelected: (event: ChangeEvent<HTMLInputElement>) => void;
  onCloseSidebar: () => void;
  onMediaItemClick: (index: number) => void;
  onCloseLightbox: () => void;
  onDeleteMedia: (mediaId: string) => void;
  onNotesChange: (json: string) => void;
};

export function PinSidebarPanel({
  open,
  node,
  titleVal,
  notesContent,
  nodeMedia,
  pendingMediaUploads,
  nodeAudio,
  activeRecording,
  latestCompletedRecording,
  audioRanges,
  playbackSeekRef,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  dispatch,
  imageUploadHandler,
  fileInputRef,
  lightboxIndex,
  onTitleChange,
  onTitleBlur,
  onTitleFocus,
  onFilesSelected,
  onCloseSidebar,
  onMediaItemClick,
  onCloseLightbox,
  onDeleteMedia,
  onNotesChange,
}: PinSidebarPanelProps) {
  const showInner = open && node !== null;

  return (
    <aside
      data-testid="pin-sidebar"
      data-open={open}
      className={`${SIDEBAR_OUTER_CLASS} ${open ? SIDEBAR_OPEN_CLASS : SIDEBAR_CLOSED_CLASS}`}
      aria-hidden={!open}
    >
      {showInner && node && (
        <>
          <header className={SIDEBAR_HEAD_CLASS}>
            <input
              data-testid="sidebar-title"
              value={titleVal}
              onChange={(event) => onTitleChange(event.target.value)}
              onBlur={onTitleBlur}
              onFocus={onTitleFocus}
              onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              placeholder="Untitled node"
              aria-label="Pin title"
              className={SIDEBAR_TITLE_INPUT_CLASS}
            />

            <button
              type="button"
              aria-label="Close sidebar"
              title="Close"
              onClick={onCloseSidebar}
              className={SIDEBAR_HEAD_BTN_CLASS}
            >
              ×
            </button>
          </header>

          <div className={SIDEBAR_BODY_CLASS}>
            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => fileInputRef.current?.click()}
            >
              Add media
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={onFilesSelected}
              className="hidden"
              aria-hidden
            />

            {(nodeMedia.length > 0 || pendingMediaUploads.length > 0) && (
              <section className={SIDEBAR_SECTION_CLASS}>
                <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>MEDIA</h3>
                <MediaCarousel
                  items={nodeMedia}
                  thumbSize="full"
                  pendingUploads={pendingMediaUploads}
                  onItemClick={onMediaItemClick}
                  onDeleted={onDeleteMedia}
                />
              </section>
            )}

            <button
              type="button"
              className={POPUP_BTN_GHOST_CLASS}
              onClick={() => dispatch({ type: "AUDIO_MODAL_OPENED", pinId: node.id })}
            >
              Add audio
            </button>

            {nodeAudio.length > 0 && (
              <section className={SIDEBAR_SECTION_CLASS}>
                <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>AUDIO</h3>
                <AudioCarousel items={nodeAudio} onDeleted={onDeleteMedia} />
              </section>
            )}

            <section className={SIDEBAR_SECTION_CLASS}>
              <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>WALKTHROUGH AUDIO RANGE</h3>
              <AudioRangeControls
                nodeId={node.id}
                activeRecording={activeRecording}
                latestCompletedRecording={latestCompletedRecording}
                audioRanges={audioRanges}
                onSeekToMs={() => playbackSeekRef?.current?.(node.id)}
              />
            </section>

            <section className={SIDEBAR_SECTION_CLASS}>
              <h3 className={SIDEBAR_SECTION_EYEBROW_CLASS}>NOTES</h3>
              <div className={TIPTAP_EDITOR_FULL_MIN_H}>
                <DeferredTipTapEditor
                  content={notesContent}
                  placeholder="Type notes for this pin…"
                  density="full"
                  onChange={onNotesChange}
                  toolbarLoadout={toolbarLoadout}
                  toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                  dispatch={dispatch}
                  imageUploadHandler={imageUploadHandler}
                />
              </div>
            </section>
          </div>
        </>
      )}
      <MediaLightbox
        open={lightboxIndex !== null}
        items={nodeMedia}
        initialIndex={lightboxIndex ?? 0}
        onClose={onCloseLightbox}
      />
    </aside>
  );
}

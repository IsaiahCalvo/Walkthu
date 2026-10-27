"use client";

import type { RefObject } from "react";
import { AudioRangeControls } from "./audio-range-controls";
import { AudioCarousel, type AudioCarouselProps } from "./audio-carousel";
import { MediaCarousel } from "./media-carousel";
import type { MediaRecord, AudioRangeRecord, AudioRecordingRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload } from "./pin-state";
import { POPUP_SECTION_CLASS } from "./popup-styles";
import { TIPTAP_EDITOR_COMPACT_MIN_H } from "./tiptap-editor-styles";
import type { NotesEditorProps } from "../../notes/notes-editor";
import { DeferredNotesEditor } from "../../notes/deferred-notes-editor";
import type { PendingPopupAudioPreview } from "./use-popup-audio-upload";

export function PopupNotesTabPanel({
  content,
  documentId,
  mediaScope,
  saveState,
  saveError,
  onRetrySave,
  onFlushSave,
  dispatch,
  focusRequestId,
  imageUploadHandler,
  onChange,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
}: Pick<
  NotesEditorProps,
  | "content"
  | "documentId"
  | "mediaScope"
  | "saveState"
  | "saveError"
  | "onRetrySave"
  | "onFlushSave"
  | "dispatch"
  | "focusRequestId"
  | "imageUploadHandler"
  | "onChange"
  | "toolbarLoadout"
  | "toolbarLoadoutLockedByUser"
>) {
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-notes"
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0`}
    >
      <div className={`${TIPTAP_EDITOR_COMPACT_MIN_H} h-full w-[215px] px-0 -mx-[10px]`}>
        <DeferredNotesEditor
          scopeLabel="Pin Notes"
          content={content}
          documentId={documentId}
          mediaScope={mediaScope}
          saveState={saveState}
          saveError={saveError}
          onRetrySave={onRetrySave}
          onFlushSave={onFlushSave}
          placeholder="Type notes for this pin…"
          density="compact"
          onChange={onChange}
          focusRequestId={focusRequestId}
          toolbarLoadout={toolbarLoadout}
          toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
          dispatch={dispatch}
          imageUploadHandler={imageUploadHandler}
        />
      </div>
    </section>
  );
}

export type PopupAudioTabPanelProps = {
  activeRecording: AudioRecordingRecord | null;
  audioCarouselRecording: AudioCarouselProps["recording"];
  audioError: string | null;
  audioFileInputRef: RefObject<HTMLInputElement | null>;
  audioRanges: ReadonlyArray<AudioRangeRecord>;
  audioRecording: boolean;
  audioUploading: boolean;
  clearPendingAudioPreview: () => void;
  hasAudio: boolean;
  latestCompletedRecording: AudioRecordingRecord | null;
  nodeAudio: MediaRecord[];
  nodeId: string;
  onAudioDeleted: (audioId: string) => void;
  onSeekToNode: () => void;
  pendingAudioPreview: PendingPopupAudioPreview | null;
  startRecording: () => void;
  stopRecording: () => void;
};

export function PopupAudioTabPanel({
  activeRecording,
  audioCarouselRecording,
  audioError,
  audioFileInputRef,
  audioRanges,
  audioRecording,
  audioUploading,
  clearPendingAudioPreview,
  hasAudio,
  latestCompletedRecording,
  nodeAudio,
  nodeId,
  onAudioDeleted,
  onSeekToNode,
  pendingAudioPreview,
  startRecording,
  stopRecording,
}: PopupAudioTabPanelProps) {
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-audio"
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-hidden`}
    >
      <div className="flex items-stretch gap-1 border-b border-[var(--divider-on-surface)] pb-1">
        <button
          type="button"
          className={`flex-1 rounded px-2 py-1 text-[11px] hover:bg-[var(--bg-elev-2)] ${
            audioRecording ? "text-[var(--accent-danger,#ef4444)]" : "text-[var(--text-primary)]"
          }`}
          onClick={audioRecording ? stopRecording : startRecording}
          disabled={audioUploading}
          data-testid="popup-audio-record"
        >
          {audioRecording ? "Stop" : "Record"}
        </button>
        <button
          type="button"
          className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={() => audioFileInputRef.current?.click()}
          disabled={audioRecording || audioUploading}
          data-testid="popup-audio-upload"
        >
          Upload
        </button>
        <button
          type="button"
          disabled
          aria-disabled="true"
          title="Available after Phase 5 — link to walkthrough audio timestamps"
          className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] opacity-40 cursor-not-allowed"
          data-testid="popup-audio-timestamp"
        >
          Timestamp
        </button>
      </div>
      {audioError && !audioRecording && (
        <div
          className="flex min-h-[24px] items-center justify-center px-1 text-[11px] text-[var(--accent-danger,#f87171)]"
          role="alert"
        >
          {audioError}
        </div>
      )}
      {(hasAudio || audioRecording || audioUploading || pendingAudioPreview) && (
        <AudioCarousel
          items={nodeAudio}
          thumbSize="compact"
          uploading={audioUploading && !audioRecording}
          pendingAudio={pendingAudioPreview}
          onPendingAudioUnavailable={clearPendingAudioPreview}
          recording={audioCarouselRecording}
          onDeleted={onAudioDeleted}
        />
      )}
      <AudioRangeControls
        nodeId={nodeId}
        activeRecording={activeRecording}
        latestCompletedRecording={latestCompletedRecording}
        audioRanges={audioRanges}
        onSeekToMs={onSeekToNode}
      />
    </section>
  );
}

export type PopupMediaTabPanelProps = {
  fileInputRef: RefObject<HTMLInputElement | null>;
  nodeMedia: MediaRecord[];
  onDismissMediaUpload: (uploadId: string) => void;
  onGlobalMediaLinkPanel: () => void;
  onMediaDeleted: (mediaId: string) => void;
  onOpenLightbox: (index: number) => void;
  onRetryMediaUpload: (uploadId: string) => void;
  pendingMediaUploads: ReadonlyArray<PendingMediaUpload>;
};

export function PopupMediaTabPanel({
  fileInputRef,
  nodeMedia,
  onDismissMediaUpload,
  onGlobalMediaLinkPanel,
  onMediaDeleted,
  onOpenLightbox,
  onRetryMediaUpload,
  pendingMediaUploads,
}: PopupMediaTabPanelProps) {
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-media"
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-hidden`}
    >
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={() => fileInputRef.current?.click()}
        >
          Upload
        </button>
        <button
          type="button"
          className="flex-1 rounded px-2 py-1 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={onGlobalMediaLinkPanel}
        >
          Link
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <MediaCarousel
          items={nodeMedia}
          thumbSize="compact"
          pendingUploads={pendingMediaUploads}
          onItemClick={onOpenLightbox}
          onDeleted={onMediaDeleted}
          onRetryUpload={onRetryMediaUpload}
          onDismissUpload={onDismissMediaUpload}
        />
      </div>
    </section>
  );
}

"use client";

import type { ReactNode, RefObject } from "react";
import { AudioRangeControls } from "./audio-range-controls";
import { AudioCarousel, type AudioCarouselProps } from "./audio-carousel";
import type { DropMoment } from "./node-drop-moment";
import { MediaCarousel } from "./media-carousel";
import type { MediaRecord, AudioRangeRecord, AudioRecordingRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload } from "./pin-state";
import { POPUP_SECTION_CLASS } from "./popup-styles";
import { TIPTAP_EDITOR_COMPACT_MIN_H } from "./tiptap-editor-styles";
import type { TipTapEditorProps } from "./tiptap-editor";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import { useIsReadonly } from "../viewer-mode";
import type { PendingPopupAudioPreview } from "./use-popup-audio-upload";

export function PopupNotesTabPanel({
  content,
  conflictBanner,
  dispatch,
  focusRequestId,
  imageUploadHandler,
  onChange,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
}: Pick<
  TipTapEditorProps,
  | "content"
  | "dispatch"
  | "focusRequestId"
  | "imageUploadHandler"
  | "onChange"
  | "toolbarLoadout"
  | "toolbarLoadoutLockedByUser"
> & { conflictBanner?: ReactNode }) {
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-notes"
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 ${
        conflictBanner ? "overflow-y-auto" : ""
      }`.trim()}
    >
      <div
        className={`${TIPTAP_EDITOR_COMPACT_MIN_H} ${
          conflictBanner ? "flex flex-col" : "h-full"
        } -mx-2`}
      >
        {conflictBanner}
        <DeferredTipTapEditor
          content={content}
          placeholder="Type notes for this node…"
          label="Node notes"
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
  audioLoaded?: boolean;
  audioRecording: boolean;
  audioUploading: boolean;
  clearPendingAudioPreview: () => void;
  dropMoment?: DropMoment | null;
  hasAudio: boolean;
  latestCompletedRecording: AudioRecordingRecord | null;
  nodeAudio: MediaRecord[];
  waitingAudio?: ReadonlyArray<PendingMediaUpload>;
  onRetryWaitingAudio?: (localId: string) => void;
  onRemoveWaitingAudio?: (localId: string) => void;
  nodeId: string;
  onAudioDeleted: (audioId: string) => void;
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
  audioLoaded = true,
  audioRecording,
  audioUploading,
  clearPendingAudioPreview,
  dropMoment,
  hasAudio,
  latestCompletedRecording,
  nodeAudio,
  waitingAudio,
  onRetryWaitingAudio,
  onRemoveWaitingAudio,
  nodeId,
  onAudioDeleted,
  pendingAudioPreview,
  startRecording,
  stopRecording,
}: PopupAudioTabPanelProps) {
  const readonly = useIsReadonly();
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-audio"
      // A short pop-up has less room than the player: it scrolls, as the
      // Media tab does. It cut off Play with no way to reach it (KAL-1018).
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain`}
    >
      {readonly ? null : <div className="flex items-stretch gap-1 border-b border-[var(--divider-on-surface)] pb-1">
        <button
          type="button"
          className={`relative touch-hit flex-1 rounded px-2 py-1 text-[11px] phone:py-1.5 phone:text-[13px] hover:bg-[var(--bg-elev-2)] ${
            audioRecording ? "text-[var(--danger-text)]" : "text-[var(--text-primary)]"
          }`}
          onClick={audioRecording ? stopRecording : startRecording}
          disabled={audioUploading}
          data-testid="popup-audio-record"
        >
          {audioRecording ? "Stop" : "Record"}
        </button>
        <button
          type="button"
          className="relative touch-hit flex-1 rounded px-2 py-1 text-[11px] phone:py-1.5 phone:text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={() => audioFileInputRef.current?.click()}
          disabled={audioRecording || audioUploading}
          data-testid="popup-audio-upload"
        >
          Upload
        </button>
      </div>}
      {audioError && !audioRecording && (
        <div
          className="flex min-h-[24px] items-center justify-center px-1 text-[11px] text-[var(--danger-text)]"
          role="alert"
        >
          {audioError}
        </div>
      )}
      {(hasAudio || audioRecording || audioUploading || pendingAudioPreview) ? (
        <AudioCarousel
          items={nodeAudio}
          waiting={waitingAudio}
          onRetryWaiting={onRetryWaitingAudio}
          onRemoveWaiting={onRemoveWaitingAudio}
          thumbSize="compact"
          uploading={audioUploading && !audioRecording}
          pendingAudio={pendingAudioPreview}
          onPendingAudioUnavailable={clearPendingAudioPreview}
          recording={audioCarouselRecording}
          onDeleted={onAudioDeleted}
        />
      ) : !audioLoaded && (activeRecording || latestCompletedRecording) ? (
        <div
          role="status"
          data-testid="popup-audio-loading"
          className="px-1 py-1 text-[11px] text-[var(--text-secondary)]"
        >
          Loading audio…
        </div>
      ) : null}
      <AudioRangeControls
        nodeId={nodeId}
        activeRecording={activeRecording}
        latestCompletedRecording={latestCompletedRecording}
        audioRanges={audioRanges}
        audioLoaded={audioLoaded}
        dropMoment={dropMoment}
        besideRecord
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
  const readonly = useIsReadonly();
  return (
    <section
      role="tabpanel"
      aria-labelledby="popup-tab-media"
      className={`${POPUP_SECTION_CLASS} flex-1 min-h-0 overflow-y-auto overscroll-contain`}
    >
      {readonly ? null : <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          className="relative touch-hit flex-1 rounded px-2 py-1 text-[11px] phone:py-1.5 phone:text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={() => fileInputRef.current?.click()}
        >
          Upload
        </button>
        <button
          type="button"
          className="relative touch-hit flex-1 rounded px-2 py-1 text-[11px] phone:py-1.5 phone:text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-elev-2)]"
          onClick={onGlobalMediaLinkPanel}
        >
          Link
        </button>
      </div>}
      {/* A short pop-up (a phone, landscape) has less room than the photo
          and its pager. Centre only while it fits, else start under Upload
          and Link and let the tab scroll: centring an item taller than its
          box pushed the photo up over the two buttons. The top padding
          answers the carousel's own -10px top margin. */}
      <div data-testid="popup-media-slot" className="flex min-h-0 flex-1 items-center-safe justify-center pt-[10px]">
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

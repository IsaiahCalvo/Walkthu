"use client";

import { useState } from "react";
import {
  formatRestoreTimeLeft,
  type AudioTranscriptionStatus,
} from "@walkthrough/shared";
import { useBackLayer } from "@/lib/back-layer";
import { WalkthroughAudioPlayer } from "../walkthrough-audio-player";
import { PanelEmptyLine } from "./panel-empty-line";
import { GlobalWorkspaceDeletedRecordings } from "./global-workspace-deleted-recordings";
import { GlobalWorkspaceRecordingPager } from "./global-workspace-recording-pager";
import { MultiDeviceSession } from "./multi-device-session";
import { TimedTranscript } from "./global-workspace-transcript";
import type { GlobalWorkspaceAudioTabState } from "./use-global-workspace-audio";
import { TryAgainButton } from "@/components/try-again-button";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

const STATUS_LABEL: Record<AudioTranscriptionStatus, string> = {
  not_started: "Not started",
  transcribing: "Transcribing",
  cleaning: "Cleaning",
  done: "Done",
  failed: "Failed",
};

export type AudioPlayRequest = { recordingId: string; ms: number; untilMs?: number };

export type GlobalWorkspaceAudioTabProps = GlobalWorkspaceAudioTabState & {
  /** Play this recording from here, once it is the one shown. */
  /** One made with no connection is listed above, so it isn't nothing. */
  hasWaitingRecording?: boolean;
  playRequest?: AudioPlayRequest | null;
  onPlayRequestStarted?: () => void;
};

/** On a phone the question opened under the sheet's foot, its buttons unseen. */
function bringIntoView(element: HTMLElement | null) {
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" });
}

export function GlobalWorkspaceAudioTab({
  audioCurrentMs,
  audioError,
  audioUrl,
  canRunTranscription,
  cloudAllowed,
  completedRecordings,
  confirmDeleteRecordingOpen,
  copyState,
  copyText,
  cuesByRecording,
  deleteRecordingError,
  deletedRecordings,
  restoringRecordingId,
  restoreRecordingError,
  sourceAudioDeleted,
  editableCues,
  editingTranscriptId,
  hasActiveRecording,
  recordingId,
  recordingIndex,
  saveCorrectionsForFuture,
  savingTranscript,
  selectedInsight,
  selectedRecording,
  showOriginalPolished,
  status,
  transcriptEditCanRetry,
  transcriptEditError,
  transcriptEditStatus,
  transcriptTextError,
  onRetryTranscript,
  canEditTranscript = true,
  transcriptView,
  transcriptionButtonLabel,
  transcriptionError,
  transcriptionJobMessage,
  transcriptionUnavailableReason,
  transcriptionWarning,
  visibleTranscript,
  visibleTranscriptCues,
  visibleTranscriptRecord,
  loadingTranscriptText,
  onAudioTimeUpdate,
  onCancelDeleteRecording,
  onCancelTranscriptEdit,
  onConfirmDeleteRecording,
  onCopyMeetingNotes,
  onDeleteRecordingRequest,
  onNextRecording,
  onPreviousRecording,
  onRestoreRecording,
  onRunTranscription,
  onSaveCorrectionsForFutureChange,
  onSaveTranscriptEdit,
  onStartTranscriptEdit,
  onTranscriptCuesChange,
  onTranscriptViewChange,
  hasWaitingRecording = false,
  playRequest = null,
  onPlayRequestStarted,
}: GlobalWorkspaceAudioTabProps) {
  useBackLayer(confirmDeleteRecordingOpen, onCancelDeleteRecording);
  // A clicked transcript line moves the player to it (#567).
  const [seekRequest, setSeekRequest] = useState<{ ms: number } | null>(null);
  const canSeek =
    Boolean(audioUrl && recordingId) &&
    (!visibleTranscriptRecord?.recording_id || visibleTranscriptRecord.recording_id === recordingId);
  // Nothing recorded, playing or written yet: one line, as every empty panel,
  // not a player box, a dead Transcribe button and a transcript box.
  const nothingYet =
    completedRecordings.length === 0 &&
    !recordingId &&
    !hasActiveRecording &&
    !audioError &&
    !sourceAudioDeleted &&
    !loadingTranscriptText &&
    !transcriptTextError &&
    !visibleTranscript &&
    !selectedInsight &&
    !transcriptionError &&
    !transcriptionJobMessage;
  if (nothingYet) {
    return (
      <div className="flex flex-col gap-3 p-3">
        {hasWaitingRecording ? null : <PanelEmptyLine>No audio for this walkthrough yet.</PanelEmptyLine>}
        <GlobalWorkspaceDeletedRecordings
          deletedRecordings={deletedRecordings}
          restoringRecordingId={restoringRecordingId}
          restoreRecordingError={restoreRecordingError}
          onRestoreRecording={onRestoreRecording}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 p-3">
      {completedRecordings.length > 0 ? (
        <GlobalWorkspaceRecordingPager
          recordingIndex={recordingIndex}
          recordingCount={completedRecordings.length}
          startedAt={selectedRecording?.started_at}
          previousAriaLabel="Previous walkthrough audio"
          nextAriaLabel="Next walkthrough audio"
          onPrevious={onPreviousRecording}
          onNext={onNextRecording}
        />
      ) : null}
      <MultiDeviceSession
        recordings={completedRecordings}
        selected={selectedRecording}
        cuesByRecording={cuesByRecording}
      />
      <div className="flex items-center justify-between gap-2">
        {showOriginalPolished ? (
          <div className="grid grid-cols-2 overflow-hidden rounded-md border border-[var(--border-2)] text-[12px]">
            <button
              type="button"
              onClick={() => onTranscriptViewChange("raw")}
              className={`px-3 py-1.5 ${transcriptView === "raw" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"}`}
            >
              Original
            </button>
            <button
              type="button"
              onClick={() => onTranscriptViewChange("cleaned")}
              className={`px-3 py-1.5 ${transcriptView === "cleaned" ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"}`}
            >
              Polished
            </button>
          </div>
        ) : (
          <span className="text-[12px] text-[var(--text-muted)]">Walkthrough audio</span>
        )}
        {/* The dedicated Polish (wand) button was removed because Transcribe
            already creates raw transcripts, cleaned transcripts, and action
            items in one server-side pass. */}
      </div>

      <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
        {sourceAudioDeleted ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-3 text-[12px] text-[var(--text-secondary)]">
            <span>
              Source audio deleted
              {sourceAudioDeleted.restorable
                ? ` · ${formatRestoreTimeLeft(sourceAudioDeleted.restorableUntil) ?? "undo ending"}`
                : ""}
            </span>
            {sourceAudioDeleted.restorable ? (
              <button
                type="button"
                onClick={() => onRestoreRecording(sourceAudioDeleted.recordingId)}
                disabled={restoringRecordingId === sourceAudioDeleted.recordingId}
                className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {restoringRecordingId === sourceAudioDeleted.recordingId
                  ? "Restoring"
                  : "Restore audio"}
              </button>
            ) : null}
          </div>
        ) : audioUrl && recordingId ? (
          <WalkthroughAudioPlayer
            src={audioUrl}
            seedKey={recordingId}
            onTimeUpdateMs={onAudioTimeUpdate}
            seekRequest={seekRequest}
            playFrom={playRequest?.recordingId === recordingId ? playRequest : null}
            onPlayFromStarted={onPlayRequestStarted}
          />
        ) : (
          // Plain words, not a box: a framed box here read as a text field.
          <p className="py-1 text-[12px] text-[var(--text-secondary)]">
            {hasActiveRecording
              ? "Recording in progress."
              : audioError ??
                (recordingId ? "Loading audio\u2026" : "No audio for this walkthrough yet.")}
          </p>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          {recordingId && !sourceAudioDeleted ? (
            <button
              type="button"
              aria-label="Delete recording session"
              title="Delete recording session"
              onClick={onDeleteRecordingRequest}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md pointer-coarse:size-11 text-[var(--text-secondary)] hover:bg-[var(--surface-hover-strong)] hover:text-[var(--danger-text)]"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 6h18" />
                <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
              </svg>
            </button>
          ) : (
            <span aria-hidden />
          )}
          <button
            type="button"
            onClick={onRunTranscription}
            disabled={!canRunTranscription}
            className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] pointer-coarse:min-h-11 enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {transcriptionButtonLabel ??
            (status === "transcribing" || status === "cleaning"
              ? STATUS_LABEL[status]
              : "Transcribe")}
          </button>
        </div>
        {transcriptionJobMessage ? (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            {transcriptionJobMessage}
          </p>
        ) : null}
        {transcriptionWarning ? (
          <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
            {transcriptionWarning}
          </p>
        ) : null}
        {transcriptionError ? (
          <p role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
            {transcriptionError}
          </p>
        ) : null}
        {transcriptionUnavailableReason ? (
          <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
            {transcriptionUnavailableReason}
          </p>
        ) : !cloudAllowed ? (
          <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
            Cloud transcription isn’t part of this plan. Transcription runs on our server instead, which is slower.
          </p>
        ) : null}
        {deleteRecordingError ? (
          <p role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
            {deleteRecordingError}
          </p>
        ) : null}
        {confirmDeleteRecordingOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete recording confirmation"
            ref={bringIntoView}
            className="mt-3 flex flex-col gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-3"
          >
            <p className="text-[12px] text-[var(--text-primary)]">
              Delete this recording? You can undo it for 30 days. Notes, photos and videos stay either way.
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => onConfirmDeleteRecording("audio_only")}
                className="rounded-md border border-[var(--destructive)] px-3 py-1.5 text-left text-[12px] font-medium text-[var(--danger-text)] hover:bg-[var(--bg-elev-1)]"
              >
                Delete audio only
                <span className="block text-[11px] font-normal text-[var(--text-muted)]">
                  Keep the transcript, summary and action items.
                </span>
              </button>
              <button
                type="button"
                onClick={() => onConfirmDeleteRecording("audio_and_derived")}
                className="rounded-md bg-[var(--danger-fill)] px-3 py-1.5 text-left text-[12px] font-medium text-[var(--on-destructive)]"
              >
                Delete audio and everything made from it
                <span className="block text-[11px] font-normal text-[var(--on-destructive)] opacity-80">
                  Also removes the transcript, summary and action items.
                </span>
              </button>
              <button
                type="button"
                onClick={onCancelDeleteRecording}
                className="rounded px-3 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="text-[12px] font-semibold text-[var(--text-muted)]">
            {transcriptView === "cleaned" ? "Polished transcript" : "Original transcript"}
          </div>
          {visibleTranscriptRecord && visibleTranscriptCues.length > 0 ? (
            editingTranscriptId === visibleTranscriptRecord.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onCancelTranscriptEdit}
                  className="rounded px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onSaveTranscriptEdit}
                  disabled={savingTranscript}
                  className="rounded bg-[var(--accent)] px-2 py-1 text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-60"
                >
                  <BusyLabel busy={savingTranscript} doing="Saving">Save</BusyLabel>
                </button>
              </div>
            ) : canEditTranscript && !transcriptTextError ? (
              <button
                type="button"
                onClick={onStartTranscriptEdit}
                className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
              >
                Edit
              </button>
            ) : null
          ) : null}
        </div>
        {loadingTranscriptText ? (
          <p className="text-[13px] text-[var(--text-secondary)]">
            Loading transcript…
          </p>
        ) : transcriptTextError ? (
          <div className="flex items-center justify-between gap-2">
            <p role="alert" className="text-[13px] text-[var(--danger-text)]">
              {transcriptTextError}
            </p>
            {onRetryTranscript ? (
              <TryAgainButton
                onAgain={onRetryTranscript}
                className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
              />
            ) : null}
          </div>
        ) : visibleTranscript && visibleTranscriptCues.length > 0 ? (
          <TimedTranscript
            cues={
              editingTranscriptId === visibleTranscriptRecord?.id
                ? editableCues
                : visibleTranscriptCues
            }
            currentMs={audioCurrentMs}
            editing={editingTranscriptId === visibleTranscriptRecord?.id}
            onChange={onTranscriptCuesChange}
            onSeek={canSeek ? (ms) => setSeekRequest({ ms }) : undefined}
          />
        ) : (
          <PanelEmptyLine>
            {status === "transcribing" || status === "cleaning"
              ? "Writing the transcript. It shows here when it’s done."
              : "Transcribe the audio to see the transcript here."}
          </PanelEmptyLine>
        )}
        {transcriptEditError ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p role="alert" className="text-[12px] text-[var(--danger-text)]">
              {transcriptEditError}
            </p>
            {transcriptEditCanRetry ? (
              <button
                type="button"
                onClick={onSaveTranscriptEdit}
                disabled={savingTranscript}
                className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                Try again
              </button>
            ) : null}
          </div>
        ) : null}
        {editingTranscriptId === visibleTranscriptRecord?.id &&
        visibleTranscriptRecord?.kind === "cleaned" ? (
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-[12px] leading-5 text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={saveCorrectionsForFuture}
              onChange={onSaveCorrectionsForFutureChange}
              className="mt-1"
            />
            <span>Use word and phrase corrections in future transcripts</span>
          </label>
        ) : null}
        {transcriptEditStatus === "saved" ? (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            Transcript saved. The Summary stays as it was; you can edit it in the Summary tab.
          </p>
        ) : null}
        {transcriptEditStatus === "saved_for_future" ? (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            Transcript saved. Its word and phrase corrections will be reused in future transcripts.
          </p>
        ) : null}
      </section>
      {selectedInsight ? (
        <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
          <div className="mb-2 text-[12px] font-semibold text-[var(--text-muted)]">
            Summary
          </div>
          <p className="text-[13px] leading-5 text-[var(--text-primary)]">
            {selectedInsight.summary}
          </p>
          <button
            type="button"
            onClick={onCopyMeetingNotes}
            disabled={!copyText}
            className="mt-3 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copyState === "copied"
              ? "Copied"
              : copyState === "failed"
                ? "Copy failed"
                : "Copy Summary"}
          </button>
        </section>
      ) : null}
      <GlobalWorkspaceDeletedRecordings
        deletedRecordings={deletedRecordings}
        restoringRecordingId={restoringRecordingId}
        restoreRecordingError={restoreRecordingError}
        onRestoreRecording={onRestoreRecording}
      />
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch } from "react";
import { useRouter } from "next/navigation";
import type { MeetingDocumentJson } from "@walkthrough/shared";
import type {
  ActionItemRecord,
  TranscriptInsightRecord,
} from "@/lib/walkthroughs";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import { GlobalWorkspaceRecordingPager } from "./global-workspace-recording-pager";
import { useGlobalWorkspaceMeetingNotesEdit } from "./use-global-workspace-meeting-notes-edit";
import type { SummaryRetryState } from "./use-global-workspace-summary-retry";
import {
  documentJsonForInsight,
  fallbackMeetingSections,
  formatMeetingNotesForCopy,
  nextRecordingIndex,
  previousRecordingIndex,
  sectionsForMeetingNotes,
} from "./global-workspace-model";

type CopyState = "idle" | "copied" | "failed";

export type GlobalWorkspaceMeetingNotesTabProps = {
  walkthroughId: string;
  completedRecordingCount: number;
  recordingIndex: number;
  startedAt?: string | null;
  selectedInsight: TranscriptInsightRecord | null;
  selectedActionItems: ActionItemRecord[];
  transcriptText: string | null;
  summaryRetry?: SummaryRetryState;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  dispatch: Dispatch<PinLayerAction>;
  onRecordingIndexChange: (updater: (index: number) => number) => void;
  onMeetingNotesSaved: (
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
    updatedAt?: string,
  ) => void;
};

export function GlobalWorkspaceMeetingNotesTab({
  walkthroughId,
  completedRecordingCount,
  recordingIndex,
  startedAt,
  selectedInsight,
  selectedActionItems,
  transcriptText,
  summaryRetry,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  dispatch,
  onRecordingIndexChange,
  onMeetingNotesSaved,
}: GlobalWorkspaceMeetingNotesTabProps) {
  const router = useRouter();
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const copyTimerRef = useRef<number | null>(null);

  const fallbackSections = useMemo(
    () =>
      fallbackMeetingSections({
        summary: selectedInsight?.summary ?? null,
        talkingPoints: selectedInsight?.talking_points ?? [],
        actionItems: selectedActionItems,
        nextSteps: selectedInsight?.next_steps ?? [],
      }),
    [selectedInsight, selectedActionItems],
  );
  const meetingDocumentJson = useMemo(
    () => documentJsonForInsight(selectedInsight, selectedActionItems),
    [selectedInsight, selectedActionItems],
  );
  const meetingSections = useMemo(
    () => sectionsForMeetingNotes(meetingDocumentJson, fallbackSections),
    [meetingDocumentJson, fallbackSections],
  );
  const copyText = useMemo(
    () =>
      formatMeetingNotesForCopy({
        summary: selectedInsight?.summary ?? null,
        talkingPoints: selectedInsight?.talking_points ?? [],
        sections: meetingSections,
        actionItems: selectedActionItems,
        nextSteps: selectedInsight?.next_steps ?? [],
        transcript: transcriptText,
      }),
    [selectedInsight, meetingSections, selectedActionItems, transcriptText],
  );

  const {
    editingMeetingNotes,
    meetingNotesDraft,
    meetingNotesError,
    meetingNotesCanRetry,
    meetingNotesSaveStatus,
    savingMeetingNotes,
    onStartMeetingNotesEdit: startMeetingNotesEdit,
    onCancelMeetingNotesEdit: cancelMeetingNotesEdit,
    onMeetingNotesDraftChange: changeMeetingNotesDraft,
    onSaveMeetingNotesEdit: saveMeetingNotesEdit,
  } = useGlobalWorkspaceMeetingNotesEdit({
    walkthroughId,
    selectedInsight,
    meetingDocumentJson,
    onMeetingNotesSaved,
    onSavedRefresh: () => router.refresh(),
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function copyMeetingNotes() {
    if (!copyText) return;
    void navigator.clipboard
      .writeText(copyText)
      .then(() => setCopyState("copied"))
      .catch(() => setCopyState("failed"))
      .finally(() => {
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopyState("idle"), 1600);
      });
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      {completedRecordingCount > 0 ? (
        <GlobalWorkspaceRecordingPager
          recordingIndex={recordingIndex}
          recordingCount={completedRecordingCount}
          startedAt={startedAt}
          previousAriaLabel="Previous meeting notes"
          nextAriaLabel="Next meeting notes"
          onPrevious={() => onRecordingIndexChange(previousRecordingIndex)}
          onNext={() =>
            onRecordingIndexChange((index) =>
              nextRecordingIndex(index, completedRecordingCount),
            )
          }
        />
      ) : null}
      {summaryRetry?.needed && !editingMeetingNotes ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
          <p role="status" className="min-w-0 text-[13px] leading-5 text-[var(--text-secondary)]">
            {summaryRetry.writing
              ? "Writing the Summary..."
              : (summaryRetry.error ??
                (selectedInsight
                  ? "These are only the first lines of the transcript. The Summary could not be written."
                  : "The Summary could not be written. The transcript is in the Audio tab."))}
          </p>
          <button
            type="button"
            onClick={summaryRetry.onRetry}
            disabled={summaryRetry.writing}
            className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1 text-[12px] font-medium text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-progress disabled:opacity-60"
          >
            Retry
          </button>
        </div>
      ) : null}
      {selectedInsight ? (
        <>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                Summary
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                Scrollable recap, editable after transcription.
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {editingMeetingNotes ? (
                <>
                  <button
                    type="button"
                    onClick={cancelMeetingNotesEdit}
                    className="rounded px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveMeetingNotesEdit}
                    disabled={savingMeetingNotes}
                    className="rounded bg-[var(--accent)] px-2 py-1 text-[12px] font-medium text-[var(--on-accent)] disabled:opacity-60"
                  >
                    {savingMeetingNotes ? "Saving" : "Save"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={startMeetingNotesEdit}
                    className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={copyMeetingNotes}
                    disabled={!copyText}
                    className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1 text-[12px] font-medium text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {copyState === "copied" ? "Copied" : "Copy"}
                  </button>
                </>
              )}
            </div>
          </div>
          {meetingNotesError ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2">
              <p role="alert" className="text-[12px] text-[var(--danger-text)]">
                {meetingNotesError}
              </p>
              {meetingNotesCanRetry ? (
                <button
                  type="button"
                  onClick={saveMeetingNotesEdit}
                  disabled={savingMeetingNotes}
                  className="shrink-0 rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] enabled:hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Retry
                </button>
              ) : null}
            </div>
          ) : null}
          {meetingNotesSaveStatus === "saved" ? (
            <p className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2 text-[12px] text-[var(--text-muted)]">
              Meeting notes saved.
            </p>
          ) : null}
          {editingMeetingNotes ? (
            <section className="min-h-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
              <DeferredTipTapEditor
                content={meetingNotesDraft}
                placeholder="Edit the meeting notes document."
                density="full"
                onChange={changeMeetingNotesDraft}
                toolbarLoadout={toolbarLoadout}
                toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                dispatch={dispatch}
              />
            </section>
          ) : (
            meetingSections.map((section) => (
              <section
                key={`${section.title}-${section.kind}`}
                data-selectable
                className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3"
              >
                <div className="mb-2 text-[12px] font-semibold text-[var(--text-muted)]">
                  {section.title}
                </div>
                {section.body ? (
                  <p className="mb-2 text-[13px] leading-5 text-[var(--text-primary)]">
                    {section.body}
                  </p>
                ) : null}
                {section.items.length > 0 ? (
                  <ul className="grid gap-2 text-[13px] leading-5 text-[var(--text-primary)]">
                    {section.items.map((item, index) => (
                      <li key={`${item}-${index}`}>- {item}</li>
                    ))}
                  </ul>
                ) : section.kind === "action_items" ? (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    No action items identified.
                  </p>
                ) : null}
              </section>
            ))
          )}
        </>
      ) : summaryRetry?.needed ? null : (
        <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3 text-[13px] text-[var(--text-secondary)]">
          Transcribe the audio to generate a Summary.
        </div>
      )}
    </div>
  );
}

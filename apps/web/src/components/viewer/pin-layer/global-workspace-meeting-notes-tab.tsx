"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { useRouter } from "next/navigation";
import type { MeetingDocumentJson } from "@walkthrough/shared";
import { updateMeetingNotesDocumentAction } from "@/app/actions/transcript-actions";
import type {
  ActionItemRecord,
  TranscriptInsightRecord,
} from "@/lib/walkthroughs";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { useIsReadonly } from "../viewer-mode";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import { GlobalWorkspaceRecordingPager } from "./global-workspace-recording-pager";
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
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  dispatch: Dispatch<PinLayerAction>;
  onRecordingIndexChange: (updater: (index: number) => number) => void;
  onMeetingNotesSaved: (
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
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
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  dispatch,
  onRecordingIndexChange,
  onMeetingNotesSaved,
}: GlobalWorkspaceMeetingNotesTabProps) {
  const router = useRouter();
  const isReadonly = useIsReadonly();
  const readonlyRef = useRef(isReadonly);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [editingMeetingNotes, setEditingMeetingNotes] = useState(false);
  const [meetingNotesDraft, setMeetingNotesDraft] = useState<string | null>(null);
  const [meetingNotesError, setMeetingNotesError] = useState<string | null>(null);
  const [meetingNotesSaveStatus, setMeetingNotesSaveStatus] = useState<"idle" | "saved">("idle");
  const [savingMeetingNotes, startMeetingNotesSave] = useTransition();
  const copyTimerRef = useRef<number | null>(null);
  const showingEditor = editingMeetingNotes && !isReadonly;

  useLayoutEffect(() => {
    readonlyRef.current = isReadonly;
  }, [isReadonly]);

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

  function startMeetingNotesEdit() {
    if (readonlyRef.current) return;
    setMeetingNotesDraft(JSON.stringify(meetingDocumentJson));
    setMeetingNotesError(null);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(true);
  }

  function cancelMeetingNotesEdit() {
    if (readonlyRef.current) return;
    setMeetingNotesDraft(JSON.stringify(meetingDocumentJson));
    setMeetingNotesError(null);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(false);
  }

  function saveMeetingNotesEdit() {
    if (readonlyRef.current || !selectedInsight || !meetingNotesDraft) return;
    let parsed: MeetingDocumentJson;
    try {
      const raw = JSON.parse(meetingNotesDraft) as unknown;
      if (!raw || typeof raw !== "object" || (raw as Record<string, unknown>).type !== "doc") {
        setMeetingNotesError("Meeting notes document is invalid.");
        return;
      }
      parsed = raw as MeetingDocumentJson;
    } catch {
      setMeetingNotesError("Meeting notes document is invalid.");
      return;
    }
    setMeetingNotesError(null);
    startMeetingNotesSave(async () => {
      if (readonlyRef.current) return;
      const result = await updateMeetingNotesDocumentAction({
        walkthroughId,
        insightId: selectedInsight.id,
        documentJson: parsed,
      });
      if (!result.ok) {
        setMeetingNotesError(result.reason);
        return;
      }
      onMeetingNotesSaved(selectedInsight, result.documentJson);
      setMeetingNotesDraft(JSON.stringify(result.documentJson));
      setMeetingNotesSaveStatus("saved");
      setEditingMeetingNotes(false);
      router.refresh();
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
      {selectedInsight ? (
        <>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                Summary
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                {isReadonly ? "Scrollable recap." : "Scrollable recap, editable after transcription."}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {showingEditor ? (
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
                    className="rounded bg-[var(--accent)] px-2 py-1 text-[12px] font-medium text-white disabled:opacity-60"
                  >
                    {savingMeetingNotes ? "Saving" : "Save"}
                  </button>
                </>
              ) : (
                <>
                  {!isReadonly ? (
                    <button
                      type="button"
                      onClick={startMeetingNotesEdit}
                      className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
                    >
                      Edit
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={copyMeetingNotes}
                    disabled={!copyText}
                    className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)] disabled:opacity-50"
                  >
                    {copyState === "copied" ? "Copied" : "Copy"}
                  </button>
                </>
              )}
            </div>
          </div>
          {!isReadonly && meetingNotesError ? (
            <p role="alert" className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2 text-[12px] text-[var(--destructive,#dc2626)]">
              {meetingNotesError}
            </p>
          ) : null}
          {!isReadonly && meetingNotesSaveStatus === "saved" ? (
            <p className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2 text-[12px] text-[var(--text-muted)]">
              Meeting notes saved.
            </p>
          ) : null}
          {showingEditor ? (
            <section className="min-h-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
              <DeferredTipTapEditor
                content={meetingNotesDraft}
                placeholder="Edit the meeting notes document."
                density="full"
                onChange={(json) => {
                  if (readonlyRef.current) return;
                  setMeetingNotesDraft(json);
                  setMeetingNotesSaveStatus("idle");
                  setMeetingNotesError(null);
                }}
                toolbarLoadout={toolbarLoadout}
                toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                dispatch={dispatch}
              />
            </section>
          ) : (
            meetingSections.map((section) => (
              <section
                key={`${section.title}-${section.kind}`}
                className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3"
              >
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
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
      ) : (
        <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3 text-[13px] text-[var(--text-secondary)]">
          Transcribe the audio to generate a Summary.
        </div>
      )}
    </div>
  );
}

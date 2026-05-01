"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type Dispatch } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  deriveAudioTranscriptionStatus,
  type AudioTranscriptionStatus,
} from "@walkthrough/shared";
import {
  getSignedReadUrlForRecordingAction,
  transcribeWalkthroughAudioAction,
  upsertWalkthroughNotesAction,
} from "@/app/actions";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  NoteRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import { clearDraft, draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import type { PinLayerAction, ToolbarLoadout } from "./pin-state";
import { TipTapEditor } from "./tiptap-editor";

const NOTES_DEBOUNCE_MS = 750;
const RAIL_ROOT_ID = "viewer-notes-rail-root";
const RAIL_OPEN_WIDTH = "340px";
const RAIL_CLOSED_WIDTH = "48px";
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_TEXT = "var(--text-primary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";
const RAIL_ACCENT = "var(--accent)";

type WorkspaceTab = "notes" | "audio" | "actions";
type TranscriptView = "raw" | "cleaned";
type WorkspaceIconName =
  | "notes"
  | "audio"
  | "actions"
  | "chevronLeft"
  | "chevronRight";

const STATUS_LABEL: Record<AudioTranscriptionStatus, string> = {
  not_started: "Not started",
  transcribing: "Transcribing",
  cleaning: "Cleaning",
  done: "Done",
  failed: "Failed",
};

const TABS: Array<{ id: WorkspaceTab; label: string; icon: WorkspaceIconName }> = [
  { id: "notes", label: "Notes", icon: "notes" },
  { id: "audio", label: "Audio", icon: "audio" },
  { id: "actions", label: "Action Items", icon: "actions" },
];

function WorkspaceIcon({
  name,
  size = 16,
  color = "currentColor",
}: {
  name: WorkspaceIconName;
  size?: number;
  color?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  };

  switch (name) {
    case "notes":
      return (
        <svg {...common}>
          <path
            d="M7 3h7l4 4v14H7a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2Z"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M14 3v5h5M8 13h8M8 17h6" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "audio":
      return (
        <svg {...common}>
          <path d="M4 13v-2M8 17V7M12 20V4M16 17V7M20 13v-2" stroke={color} strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case "actions":
      return (
        <svg {...common}>
          <path
            d="M9 6h11M9 12h11M9 18h11"
            stroke={color}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronLeft":
      return (
        <svg {...common}>
          <path d="m15 18-6-6 6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "chevronRight":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

function WandIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
      <path d="m15 4 5 5" />
      <path d="m14 10-8 8a2 2 0 0 0 3 3l8-8" />
      <path d="M5 6v4" />
      <path d="M3 8h4" />
      <path d="M19 16v4" />
      <path d="M17 18h4" />
    </svg>
  );
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getTranscriptText(transcripts: TranscriptRecord[], recordingId: string | null, kind: TranscriptView): string | null {
  const match = transcripts.find(
    (transcript) =>
      transcript.kind === kind &&
      (!recordingId || transcript.recording_id === recordingId) &&
      typeof transcript.text === "string",
  );
  return match?.text ?? null;
}

function TranscriptWords({ text }: { text: string }) {
  const words = useMemo(() => text.split(/(\s+)/), [text]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  return (
    <p className="text-[13px] leading-6 text-[var(--text-primary)]">
      {words.map((word, index) => {
        if (/^\s+$/.test(word)) return word;
        return (
          <button
            key={`${word}-${index}`}
            type="button"
            onClick={() => setActiveIndex(index)}
            className={`rounded px-0.5 text-left hover:bg-[var(--accent-bg)] ${
              activeIndex === index ? "bg-[var(--accent)] text-white" : ""
            }`}
          >
            {word}
          </button>
        );
      })}
    </p>
  );
}

export type GlobalWorkspacePanelProps = {
  walkthroughId: string;
  open: boolean;
  notes: NoteRecord | null;
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  audioRecordings: AudioRecordingRecord[];
  latestCompletedRecording: AudioRecordingRecord | null;
  hasActiveRecording: boolean;
  transcripts: TranscriptRecord[];
  actionItems: ActionItemRecord[];
};

export function GlobalWorkspacePanel({
  walkthroughId,
  open,
  notes,
  recentText,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  audioRecordings,
  latestCompletedRecording,
  hasActiveRecording,
  transcripts,
  actionItems,
}: GlobalWorkspacePanelProps) {
  const drawerKey = draftKey.drawer(walkthroughId);
  const router = useRouter();
  const [content, setContent] = useState<string | null>(() => {
    const draft = readDraft(drawerKey);
    return draft ?? recentText ?? notes?.text ?? null;
  });
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("notes");
  const [hoveredTabId, setHoveredTabId] = useState<WorkspaceTab | null>(null);
  const [recordingIndex, setRecordingIndex] = useState(0);
  const [transcriptView, setTranscriptView] = useState<TranscriptView>("raw");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
  const [status, setStatus] = useState<AudioTranscriptionStatus>(() =>
    deriveAudioTranscriptionStatus({
      hasRecording: latestCompletedRecording !== null,
      hasActiveRecording,
      hasCleanedTranscript: getTranscriptText(transcripts, latestCompletedRecording?.id ?? null, "cleaned") !== null,
    }),
  );
  const [, startSave] = useTransition();
  const [, startTranscription] = useTransition();
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleaningTimerRef = useRef<number | null>(null);
  const completedRecordings = useMemo(
    () => audioRecordings.filter((recording) => recording.ended_at !== null),
    [audioRecordings],
  );
  const selectedRecording =
    completedRecordings[Math.min(recordingIndex, Math.max(0, completedRecordings.length - 1))] ??
    latestCompletedRecording;
  const recordingId = selectedRecording?.id ?? null;
  const rawTranscript = getTranscriptText(transcripts, recordingId, "raw");
  const cleanedTranscript = getTranscriptText(transcripts, recordingId, "cleaned");
  const visibleTranscript = transcriptView === "cleaned" ? cleanedTranscript : rawTranscript;
  const hasCleanedTranscript = cleanedTranscript !== null;
  const selectedTranscriptIds = useMemo(
    () =>
      new Set(
        transcripts
          .filter((transcript) => transcript.recording_id === recordingId)
          .map((transcript) => transcript.id),
      ),
    [transcripts, recordingId],
  );
  const selectedActionItems = useMemo(
    () =>
      recordingId
        ? actionItems.filter(
            (item) => item.transcript_id !== null && selectedTranscriptIds.has(item.transcript_id),
          )
        : actionItems,
    [actionItems, recordingId, selectedTranscriptIds],
  );
  const showOriginalPolished = rawTranscript !== null && cleanedTranscript !== null;
  const canRunTranscription =
    !hasActiveRecording &&
    recordingId !== null &&
    status !== "transcribing" &&
    status !== "cleaning";

  useEffect(() => {
    queueMicrotask(() => {
      setPortalTarget(document.getElementById(RAIL_ROOT_ID));
    });
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--notes-rail-width",
      open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH,
    );
    return () => {
      document.documentElement.style.removeProperty("--notes-rail-width");
    };
  }, [open]);

  useEffect(() => {
    if (recordingIndex >= completedRecordings.length) {
      queueMicrotask(() => setRecordingIndex(Math.max(0, completedRecordings.length - 1)));
    }
  }, [completedRecordings.length, recordingIndex]);

  useEffect(() => {
    queueMicrotask(() => {
      setStatus(
        deriveAudioTranscriptionStatus({
          hasRecording: selectedRecording !== null,
          hasActiveRecording,
          hasCleanedTranscript,
        }),
      );
    });
  }, [selectedRecording, hasActiveRecording, hasCleanedTranscript]);

  useEffect(() => {
    if (!recordingId) {
      queueMicrotask(() => {
        setAudioUrl(null);
        setAudioError(null);
      });
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setAudioError(null);
    });
    void getSignedReadUrlForRecordingAction({ recordingId }).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setAudioUrl(result.signedReadUrl);
      } else {
        setAudioUrl(null);
        setAudioError(result.reason);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [recordingId]);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
    };
  }, []);

  function handleNotesChange(json: string) {
    setContent(json);
    writeDraft(drawerKey, json);
    dispatch({ type: "WALKTHROUGH_NOTES_OPTIMISTIC", text: json });
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      startSave(async () => {
        const result = await upsertWalkthroughNotesAction({ walkthroughId, text: json });
        if (result.ok) clearDraft(drawerKey);
      });
    }, NOTES_DEBOUNCE_MS);
  }

  function openTab(tabId: WorkspaceTab) {
    setActiveTab(tabId);
    if (!open) dispatch({ type: "DRAWER_TOGGLED", force: true });
  }

  function runTranscription() {
    if (!recordingId || !canRunTranscription) return;
    setTranscriptionError(null);
    setStatus("transcribing");
    if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
    cleaningTimerRef.current = window.setTimeout(() => {
      setStatus((current) => (current === "transcribing" ? "cleaning" : current));
    }, 350);
    startTranscription(async () => {
      const result = await transcribeWalkthroughAudioAction({ walkthroughId, recordingId });
      if (cleaningTimerRef.current !== null) {
        window.clearTimeout(cleaningTimerRef.current);
        cleaningTimerRef.current = null;
      }
      if (!result.ok) {
        setStatus("failed");
        setTranscriptionError(result.reason);
        return;
      }
      setStatus("done");
      setTranscriptView("cleaned");
      router.refresh();
    });
  }

  const rail = (
    <aside
      data-testid="global-workspace-panel"
      data-open={open}
      className="pointer-events-auto absolute inset-y-0 right-0 z-[50] flex flex-col overflow-hidden border-l border-[var(--border-1)] bg-[var(--bg-chrome)] text-[var(--text-primary)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] transition-[width] duration-200 ease-out"
      style={{ width: open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH }}
    >
      <div className="flex justify-start border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
        <button
          type="button"
          aria-label={open ? "Collapse workspace" : "Expand workspace"}
          title={open ? "Collapse workspace" : "Expand workspace"}
          onClick={() => dispatch({ type: "DRAWER_TOGGLED", force: !open })}
          className="flex items-center justify-center rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-2)]"
        >
          <WorkspaceIcon
            name={open ? "chevronRight" : "chevronLeft"}
            size={open ? 16 : 20}
            color={RAIL_TEXT_MUTED}
          />
        </button>
      </div>

      {open ? (
        <>
          <div className="flex overflow-x-auto border-b border-[var(--border-1)] bg-[var(--bg-chrome)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex min-w-[70px] flex-1 flex-col items-center gap-1 whitespace-nowrap border-b-2 px-2 py-[10px] text-[11px] transition-all"
                style={{
                  background: isActive ? RAIL_PANEL_BG : "transparent",
                  borderBottomColor: isActive ? RAIL_ACCENT : "transparent",
                  color: isActive ? RAIL_TEXT : RAIL_TEXT_MUTED,
                  fontWeight: isActive ? 500 : 400,
                }}
                onMouseEnter={(event) => {
                  if (!isActive) event.currentTarget.style.background = RAIL_PANEL_BG;
                }}
                onMouseLeave={(event) => {
                  if (!isActive) event.currentTarget.style.background = "transparent";
                }}
              >
                <WorkspaceIcon name={tab.icon} size={16} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
                {tab.label}
              </button>
              );
            })}
          </div>

          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-[var(--bg-chrome)]">
          {activeTab === "notes" ? (
            <div className="h-full p-3">
              <TipTapEditor
                content={content}
                placeholder="Notes for the whole walkthrough - type anything you want to remember."
                density="full"
                onChange={handleNotesChange}
                toolbarLoadout={toolbarLoadout}
                toolbarLoadoutLockedByUser={toolbarLoadoutLockedByUser}
                dispatch={dispatch}
              />
            </div>
          ) : null}

          {activeTab === "audio" ? (
            <div className="flex flex-col gap-3 p-3">
              {completedRecordings.length > 0 ? (
                <div className="flex items-center justify-between rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Previous walkthrough audio"
                    disabled={recordingIndex <= 0}
                    onClick={() => setRecordingIndex((index) => Math.max(0, index - 1))}
                    className="h-7 w-7 rounded text-[18px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-30"
                  >
                    &lsaquo;
                  </button>
                  <div className="min-w-0 text-center">
                    <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {formatDate(selectedRecording?.started_at)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {Math.min(recordingIndex + 1, completedRecordings.length)} / {completedRecordings.length}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Next walkthrough audio"
                    disabled={recordingIndex >= completedRecordings.length - 1}
                    onClick={() => setRecordingIndex((index) => Math.min(completedRecordings.length - 1, index + 1))}
                    className="h-7 w-7 rounded text-[18px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-30"
                  >
                    &rsaquo;
                  </button>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                {showOriginalPolished ? (
                  <div className="grid grid-cols-2 overflow-hidden rounded-md border border-[var(--border-2)] text-[12px]">
                    <button
                      type="button"
                      onClick={() => setTranscriptView("raw")}
                      className={`px-3 py-1.5 ${transcriptView === "raw" ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"}`}
                    >
                      Original
                    </button>
                    <button
                      type="button"
                      onClick={() => setTranscriptView("cleaned")}
                      className={`px-3 py-1.5 ${transcriptView === "cleaned" ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"}`}
                    >
                      Polished
                    </button>
                  </div>
                ) : (
                  <span className="text-[12px] text-[var(--text-muted)]">Global audio</span>
                )}
                <button
                  type="button"
                  title="Polish"
                  aria-label="Polish"
                  onClick={runTranscription}
                  disabled={!canRunTranscription}
                  className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--accent)] text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <WandIcon />
                </button>
              </div>

              <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                {audioUrl ? (
                  <audio controls src={audioUrl} className="w-full" />
                ) : (
                  <div className="rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-3 text-[12px] text-[var(--text-secondary)]">
                    {hasActiveRecording
                      ? "Recording in progress."
                      : audioError ?? "No global audio yet."}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[12px] text-[var(--text-muted)]">
                    {STATUS_LABEL[status]}
                  </span>
                  <button
                    type="button"
                    onClick={runTranscription}
                    disabled={!canRunTranscription}
                    className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Transcribe
                  </button>
                </div>
                {transcriptionError ? (
                  <p role="alert" className="mt-2 text-[12px] text-[var(--destructive,#dc2626)]">
                    {transcriptionError}
                  </p>
                ) : null}
              </div>

              <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
                  {transcriptView === "cleaned" ? "Polished transcript" : "Original transcript"}
                </div>
                {visibleTranscript ? (
                  <TranscriptWords text={visibleTranscript} />
                ) : (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Transcribe the audio to see the transcript here.
                  </p>
                )}
              </section>
            </div>
          ) : null}

          {activeTab === "actions" ? (
            <div className="flex flex-col gap-2 p-3">
              {completedRecordings.length > 0 ? (
                <div className="flex items-center justify-between rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Previous walkthrough actions"
                    disabled={recordingIndex <= 0}
                    onClick={() => setRecordingIndex((index) => Math.max(0, index - 1))}
                    className="h-7 w-7 rounded text-[18px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-30"
                  >
                    &lsaquo;
                  </button>
                  <div className="min-w-0 text-center">
                    <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {formatDate(selectedRecording?.started_at)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {Math.min(recordingIndex + 1, completedRecordings.length)} / {completedRecordings.length}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Next walkthrough actions"
                    disabled={recordingIndex >= completedRecordings.length - 1}
                    onClick={() => setRecordingIndex((index) => Math.min(completedRecordings.length - 1, index + 1))}
                    className="h-7 w-7 rounded text-[18px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-30"
                  >
                    &rsaquo;
                  </button>
                </div>
              ) : null}
              {selectedActionItems.length > 0 ? (
                selectedActionItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1 h-2.5 w-2.5 rounded-full ${
                          item.status === "done" ? "bg-emerald-500" : "bg-[var(--accent)]"
                        }`}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {item.status === "done" ? "Done" : "Open"}
                          {item.created_at ? ` - ${formatDate(item.created_at)}` : ""}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3 text-[13px] text-[var(--text-secondary)]">
                  No action items identified yet.
                </div>
              )}
            </div>
          ) : null}
          </div>
        </>
      ) : (
        <div className="relative flex flex-col gap-1 bg-[var(--bg-chrome)] p-2">
          {TABS.map((tab) => (
            <div
              key={tab.id}
              className="relative"
              onMouseEnter={() => setHoveredTabId(tab.id)}
              onMouseLeave={() => setHoveredTabId(null)}
            >
              <button
                type="button"
                onClick={() => openTab(tab.id)}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
                title={tab.label}
              >
                <WorkspaceIcon name={tab.icon} size={23} color={RAIL_TEXT_MUTED} />
              </button>
              {hoveredTabId === tab.id ? (
                <div className="pointer-events-none absolute right-full top-1/2 z-[1000] mr-2 -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
                  {tab.label}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </aside>
  );

  if (!portalTarget) return null;
  return createPortal(rail, portalTarget);
}

"use client";

import { cloneElement, useEffect, useMemo, useRef, useState, useTransition, type ChangeEvent, type Dispatch, type ReactElement } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  buildEvenTranscriptCues,
  buildMeetingDocumentJson,
  deriveAudioTranscriptionStatus,
  normalizeTranscriptCues,
  type AudioTranscriptionStatus,
  type MeetingDocumentJson,
  type MeetingNoteSection,
  type TranscriptCue,
} from "@walkthrough/shared";
import {
  deleteWalkthroughRecordingAction,
  getSignedReadUrlForMediaAssetAction,
  getSignedReadUrlForRecordingAction,
  transcribeWalkthroughAudioAction,
  updateMeetingNotesDocumentAction,
  updateTranscriptCuesAction,
  upsertWalkthroughNotesAction,
} from "@/app/actions";
import { uploadWalkthroughMedia } from "@/lib/pin-media";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  MediaRecord,
  NoteRecord,
  TranscriptRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
} from "@/lib/walkthroughs";
import {
  canUseCloudTranscription,
  labelForAccountPlan,
  type AccountPlan,
} from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { clearDraft, draftKey, readDraft, writeDraft } from "./pin-draft-persistence";
import type { PendingMediaUpload, PinLayerAction, ToolbarLoadout } from "./pin-state";
import { isNotesEmpty } from "./smart-delete-behavior";
import { MediaCarousel } from "./media-carousel";
import { MediaLightbox } from "./media-lightbox";
import { MediaIcon } from "./popup-icon-row";
import { TipTapEditor } from "./tiptap-editor";
import { WalkthroughAudioPlayer } from "../walkthrough-audio-player";

const NOTES_DEBOUNCE_MS = 750;
const MAX_MEDIA_FILES = 10;
const RAIL_ROOT_ID = "viewer-notes-rail-root";
const RAIL_OPEN_WIDTH = "340px";
const RAIL_CLOSED_WIDTH = "48px";
const RAIL_PANEL_BG = "var(--bg-elev-1)";
const RAIL_TEXT = "var(--text-primary)";
const RAIL_TEXT_MUTED = "var(--text-muted)";
const RAIL_ACCENT = "var(--accent)";

type WorkspaceTab = "notes" | "media" | "audio" | "actions";
type TranscriptView = "raw" | "cleaned";
type WorkspaceIconName =
  | "notes"
  | "media"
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
  { id: "media", label: "Media", icon: "media" },
  { id: "audio", label: "Audio", icon: "audio" },
  { id: "actions", label: "Summary", icon: "actions" },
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
    case "media":
      return <MediaIcon size={size} color={color} />;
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

function TimedTranscript({
  cues,
  currentMs,
  editing,
  onChange,
}: {
  cues: TranscriptCue[];
  currentMs: number;
  editing: boolean;
  onChange: (cues: TranscriptCue[]) => void;
}) {
  const activeIndex = cues.findIndex(
    (cue) => currentMs >= cue.startMs && currentMs < cue.endMs,
  );

  if (editing) {
    return (
      <div className="grid gap-2">
        {cues.map((cue, index) => (
          <div key={`${cue.startMs}-${index}`} className="grid gap-1">
            <div className="text-[10px] tabular-nums text-[var(--text-muted)]">
              {formatCueTime(cue.startMs)} - {formatCueTime(cue.endMs)}
            </div>
            <textarea
              value={cue.text}
              onChange={(event) => {
                const next = cues.slice();
                next[index] = { ...cue, text: event.target.value };
                onChange(next);
              }}
              className="min-h-[58px] resize-y rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] px-2 py-1.5 text-[13px] leading-5 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-1.5 text-[13px] leading-5 text-[var(--text-primary)]">
      {cues.map((cue, index) => (
        <button
          key={`${cue.startMs}-${index}`}
          type="button"
          className={`rounded-md px-2 py-1 text-left transition-colors ${
            index === activeIndex
              ? "bg-[var(--accent)] text-white"
              : "hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <span className="mr-2 text-[10px] tabular-nums opacity-70">
            {formatCueTime(cue.startMs)}
          </span>
          {cue.text}
        </button>
      ))}
    </div>
  );
}

function formatCueTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatMeetingNotesForCopy(input: {
  summary: string | null;
  talkingPoints: string[];
  sections: MeetingNoteSection[];
  actionItems: ActionItemRecord[];
  nextSteps: string[];
  transcript: string | null;
}): string {
  const lines: string[] = [];
  const sections =
    input.sections.length > 0
      ? input.sections
      : fallbackMeetingSections({
          summary: input.summary,
          talkingPoints: input.talkingPoints,
          actionItems: input.actionItems,
          nextSteps: input.nextSteps,
        });
  for (const section of sections) {
    lines.push(section.title);
    if (section.body) lines.push(section.body);
    if (section.items.length > 0) {
      section.items.forEach((item) => lines.push(`- ${item}`));
    } else if (section.kind === "action_items") {
      lines.push("No action items identified.");
    }
    lines.push("");
  }
  if (input.transcript) {
    lines.push("Transcript", input.transcript);
  }
  return lines.join("\n").trim();
}

function fallbackMeetingSections(input: {
  summary: string | null;
  talkingPoints: string[];
  actionItems: ActionItemRecord[];
  nextSteps: string[];
}): MeetingNoteSection[] {
  const sections: MeetingNoteSection[] = [];
  if (input.summary) {
    sections.push({
      title: "Key Outcomes",
      kind: "key_outcomes",
      body: input.summary,
      items: [],
    });
  }
  if (input.talkingPoints.length > 0) {
    sections.push({
      title: "Discussion Notes",
      kind: "discussion_notes",
      items: input.talkingPoints,
    });
  }
  sections.push({
    title: "Action Items",
    kind: "action_items",
    items: input.actionItems.map((item) => item.title),
  });
  if (input.nextSteps.length > 0) {
    sections.push({
      title: "Next Steps",
      kind: "next_steps",
      items: input.nextSteps,
    });
  }
  return sections;
}

function documentJsonForInsight(
  insight: TranscriptInsightRecord | null,
  actionItems: ActionItemRecord[],
): MeetingDocumentJson {
  if (insight?.document_json?.content?.length) return insight.document_json;
  return buildMeetingDocumentJson(
    insight?.sections?.length
      ? insight.sections
      : fallbackMeetingSections({
          summary: insight?.summary ?? null,
          talkingPoints: insight?.talking_points ?? [],
          actionItems,
          nextSteps: insight?.next_steps ?? [],
        }),
  );
}

function sectionsForMeetingNotes(
  documentJson: MeetingDocumentJson,
  fallbackSections: MeetingNoteSection[],
): MeetingNoteSection[] {
  const fromDocument = sectionsFromDocumentJson(documentJson);
  return fromDocument.length > 0 ? fromDocument : fallbackSections;
}

function sectionsFromDocumentJson(documentJson: MeetingDocumentJson): MeetingNoteSection[] {
  const sections: MeetingNoteSection[] = [];
  let current: MeetingNoteSection | null = null;

  for (const node of documentJson.content) {
    if (node.type === "heading") {
      const title = textFromTipTapNode(node).trim();
      if (!title) continue;
      current = {
        title,
        kind: title.toLowerCase() === "action items" ? "action_items" : "document_section",
        items: [],
      };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    if (node.type === "paragraph") {
      const text = textFromTipTapNode(node).trim();
      if (!text) continue;
      if (current.body) current.items.push(text);
      else current.body = text;
      continue;
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      const items = Array.isArray(node.content) ? node.content : [];
      items.forEach((item) => {
        const text = textFromTipTapNode(item as Record<string, unknown>).trim();
        if (text) current?.items.push(text);
      });
    }
  }

  return sections;
}

function textFromTipTapNode(node: Record<string, unknown>): string {
  if (typeof node.text === "string") return node.text;
  const content = Array.isArray(node.content) ? node.content : [];
  return content
    .map((child) =>
      child && typeof child === "object"
        ? textFromTipTapNode(child as Record<string, unknown>)
        : "",
    )
    .filter(Boolean)
    .join(" ");
}

export type GlobalWorkspacePanelProps = {
  walkthroughId: string;
  open: boolean;
  notes: NoteRecord | null;
  globalMedia: MediaRecord[];
  recentText?: string | null;
  dispatch: Dispatch<PinLayerAction>;
  toolbarLoadout?: ToolbarLoadout;
  toolbarLoadoutLockedByUser?: boolean;
  accountPlan?: AccountPlan;
  transcriptionMode?: UserPreferences["transcriptionMode"];
  audioRecordings: AudioRecordingRecord[];
  latestCompletedRecording: AudioRecordingRecord | null;
  hasActiveRecording: boolean;
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
  /** Called after a recording is successfully soft-deleted server-side so the
   * parent viewer can drop it from its merged list without a route refresh. */
  onDeleteRecording?: (recordingId: string) => void;
  railControls?: ReactElement<{ railOpen?: boolean }> | null;
  portalRootId?: string;
};

export function GlobalWorkspacePanel({
  walkthroughId,
  open,
  notes,
  globalMedia,
  recentText,
  dispatch,
  toolbarLoadout,
  toolbarLoadoutLockedByUser,
  accountPlan = "free",
  transcriptionMode = "auto",
  audioRecordings,
  latestCompletedRecording,
  hasActiveRecording,
  transcripts,
  transcriptCues,
  transcriptInsights,
  actionItems,
  onDeleteRecording,
  railControls,
  portalRootId = RAIL_ROOT_ID,
}: GlobalWorkspacePanelProps) {
  const drawerKey = draftKey.drawer(walkthroughId);
  const router = useRouter();
  const [content, setContent] = useState<string | null>(() => {
    const draft = readDraft(drawerKey);
    return draft ?? recentText ?? notes?.text ?? null;
  });
  const noteCountedRef = useRef(
    !isNotesEmpty(readDraft(drawerKey) ?? recentText ?? notes?.text ?? null),
  );
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("notes");
  const [hoveredTabTooltip, setHoveredTabTooltip] = useState<{
    label: string;
    left: number;
    top: number;
  } | null>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [pendingMediaUploads, setPendingMediaUploads] = useState<PendingMediaUpload[]>([]);
  const [confirmedMedia, setConfirmedMedia] = useState<MediaRecord[]>([]);
  const [deletedMediaIds, setDeletedMediaIds] = useState<Set<string>>(() => new Set());
  const [mediaLightboxIndex, setMediaLightboxIndex] = useState<number | null>(null);
  // Default to the LATEST completed recording — the most common intent when
  // the panel opens (user just finished a session and wants to play it back
  // or transcribe it). Older recordings are reachable via the prev arrow.
  const [recordingIndex, setRecordingIndex] = useState(() => {
    const initialCompleted = audioRecordings.filter(
      (recording) => recording.ended_at !== null,
    );
    return Math.max(0, initialCompleted.length - 1);
  });
  const [transcriptView, setTranscriptView] = useState<TranscriptView>("raw");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [localTranscripts, setLocalTranscripts] = useState<TranscriptRecord[]>([]);
  const [localTranscriptCues, setLocalTranscriptCues] = useState<TranscriptCueRecord[]>([]);
  const [localActionItems, setLocalActionItems] = useState<ActionItemRecord[]>([]);
  const [localTranscriptInsights, setLocalTranscriptInsights] = useState<TranscriptInsightRecord[]>([]);
  const [audioCurrentMs, setAudioCurrentMs] = useState(0);
  const [editingTranscriptId, setEditingTranscriptId] = useState<string | null>(null);
  const [editableCues, setEditableCues] = useState<TranscriptCue[]>([]);
  const [transcriptEditError, setTranscriptEditError] = useState<string | null>(null);
  const [transcriptEditStatus, setTranscriptEditStatus] = useState<"idle" | "saved">("idle");
  const [editingMeetingNotes, setEditingMeetingNotes] = useState(false);
  const [meetingNotesDraft, setMeetingNotesDraft] = useState<string | null>(null);
  const [meetingNotesError, setMeetingNotesError] = useState<string | null>(null);
  const [meetingNotesSaveStatus, setMeetingNotesSaveStatus] = useState<"idle" | "saved">("idle");
  const allTranscripts = useMemo(
    () => [...transcripts, ...localTranscripts],
    [transcripts, localTranscripts],
  );
  const allTranscriptCues = useMemo(
    () => [...transcriptCues, ...localTranscriptCues],
    [transcriptCues, localTranscriptCues],
  );
  const allActionItems = useMemo(
    () => [...actionItems, ...localActionItems],
    [actionItems, localActionItems],
  );
  const allTranscriptInsights = useMemo(
    () => [...localTranscriptInsights, ...transcriptInsights],
    [transcriptInsights, localTranscriptInsights],
  );
  const visibleGlobalMedia = useMemo(() => {
    const base = globalMedia.filter((item) => !deletedMediaIds.has(item.id));
    const seen = new Set(base.map((item) => item.id));
    const additions = confirmedMedia.filter(
      (item) => !seen.has(item.id) && !deletedMediaIds.has(item.id),
    );
    return [...base, ...additions];
  }, [confirmedMedia, deletedMediaIds, globalMedia]);
  const [status, setStatus] = useState<AudioTranscriptionStatus>(() =>
    deriveAudioTranscriptionStatus({
      hasRecording: latestCompletedRecording !== null,
      hasActiveRecording,
      hasCleanedTranscript: getTranscriptText(allTranscripts, latestCompletedRecording?.id ?? null, "cleaned") !== null,
    }),
  );
  const [, startSave] = useTransition();
  const [, startTranscription] = useTransition();
  const [, startDeleteRecording] = useTransition();
  const [savingTranscript, startTranscriptSave] = useTransition();
  const [savingMeetingNotes, startMeetingNotesSave] = useTransition();
  const [confirmDeleteRecordingOpen, setConfirmDeleteRecordingOpen] = useState(false);
  const [deleteRecordingError, setDeleteRecordingError] = useState<string | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleaningTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const cloudAllowed = canUseCloudTranscription(accountPlan);
  // Sort oldest-first so the navigation reads "1/N = first session, N/N =
  // most recent session" — the standard chronological convention. The
  // server doesn't guarantee an order, and merging session-completed
  // recordings on top of initialData means the array could be mixed
  // otherwise.
  const completedRecordings = useMemo(
    () =>
      audioRecordings
        .filter((recording) => recording.ended_at !== null)
        .slice()
        .sort((a, b) => (a.started_at < b.started_at ? -1 : 1)),
    [audioRecordings],
  );
  const selectedRecording =
    completedRecordings[Math.min(recordingIndex, Math.max(0, completedRecordings.length - 1))] ??
    latestCompletedRecording;
  const recordingId = selectedRecording?.id ?? null;
  const rawTranscript = getTranscriptText(allTranscripts, recordingId, "raw");
  const cleanedTranscript = getTranscriptText(allTranscripts, recordingId, "cleaned");
  const visibleTranscriptRecord =
    allTranscripts.find(
      (transcript) =>
        transcript.kind === transcriptView &&
        (!recordingId || transcript.recording_id === recordingId),
    ) ?? null;
  const visibleTranscript = transcriptView === "cleaned" ? cleanedTranscript : rawTranscript;
  const visibleTranscriptCues = useMemo(() => {
    if (!visibleTranscriptRecord || !visibleTranscript) return [];
    const stored = allTranscriptCues
      .filter((cue) => cue.transcript_id === visibleTranscriptRecord.id)
      .sort((a, b) => a.cue_index - b.cue_index)
      .map((cue) => ({
        startMs: cue.start_ms,
        endMs: cue.end_ms,
        text: cue.text,
      }));
    if (stored.length > 0) return stored;
    return buildEvenTranscriptCues({
      text: visibleTranscript,
      durationMs: selectedRecording?.duration_ms,
    });
  }, [
    allTranscriptCues,
    selectedRecording?.duration_ms,
    visibleTranscript,
    visibleTranscriptRecord,
  ]);
  const hasCleanedTranscript = cleanedTranscript !== null;
  const selectedTranscriptIds = useMemo(
    () =>
      new Set(
        allTranscripts
          .filter((transcript) => transcript.recording_id === recordingId)
          .map((transcript) => transcript.id),
      ),
    [allTranscripts, recordingId],
  );
  const selectedActionItems = useMemo(
    () =>
      recordingId
        ? allActionItems.filter(
            (item) => item.transcript_id !== null && selectedTranscriptIds.has(item.transcript_id),
          )
        : allActionItems,
    [allActionItems, recordingId, selectedTranscriptIds],
  );
  const selectedInsight = useMemo(
    () =>
      (recordingId
        ? allTranscriptInsights.find((insight) => insight.recording_id === recordingId)
        : allTranscriptInsights[0]) ?? null,
    [allTranscriptInsights, recordingId],
  );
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
        transcript: cleanedTranscript ?? rawTranscript,
      }),
    [selectedInsight, meetingSections, selectedActionItems, cleanedTranscript, rawTranscript],
  );
  const showOriginalPolished = rawTranscript !== null && cleanedTranscript !== null;
  const canRunTranscription =
    !hasActiveRecording &&
    recordingId !== null &&
    status !== "transcribing" &&
    status !== "cleaning";

  useEffect(() => {
    queueMicrotask(() => {
      setPortalTarget(document.getElementById(portalRootId));
    });
  }, [portalRootId]);

  useEffect(() => {
    function handleOpenGlobalMedia(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (detail?.walkthroughId && detail.walkthroughId !== walkthroughId) return;
      setActiveTab("media");
      dispatch({ type: "DRAWER_TOGGLED", force: true });
    }

    window.addEventListener("walkthrough.global-media.open", handleOpenGlobalMedia);
    return () => {
      window.removeEventListener("walkthrough.global-media.open", handleOpenGlobalMedia);
    };
  }, [dispatch, walkthroughId]);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--notes-rail-width",
      open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH,
    );
    return () => {
      document.documentElement.style.removeProperty("--notes-rail-width");
    };
  }, [open]);

  // When the completed-recording list grows (e.g. user just stopped a new
  // walkthrough session), auto-jump to the new latest entry so the audio
  // panel surfaces the freshly-finished recording instead of leaving the
  // user staring at an older session. Length-down (e.g. row deletion) just
  // clamps the index to the new last position.
  const prevCompletedCountRef = useRef(completedRecordings.length);
  useEffect(() => {
    const prev = prevCompletedCountRef.current;
    const next = completedRecordings.length;
    if (next > prev) {
      queueMicrotask(() => setRecordingIndex(Math.max(0, next - 1)));
    } else if (recordingIndex >= next) {
      queueMicrotask(() => setRecordingIndex(Math.max(0, next - 1)));
    }
    prevCompletedCountRef.current = next;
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
    queueMicrotask(() => {
      setAudioCurrentMs(0);
      setEditingTranscriptId(null);
      setEditableCues([]);
      setTranscriptEditError(null);
      setTranscriptEditStatus("idle");
    });
  }, [recordingId, transcriptView]);

  useEffect(() => {
    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function handleNotesChange(json: string) {
    const hasNotesNow = !isNotesEmpty(json);
    if (hasNotesNow !== noteCountedRef.current) {
      noteCountedRef.current = hasNotesNow;
      window.dispatchEvent(
        new CustomEvent("walkthrough.notes.changed", {
          detail: { walkthroughId, scope: "walkthrough", id: walkthroughId, delta: hasNotesNow ? 1 : -1 },
        }),
      );
    }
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
    setHoveredTabTooltip(null);
    setActiveTab(tabId);
    if (!open) dispatch({ type: "DRAWER_TOGGLED", force: true });
  }

  function setMediaPending(localId: string, patch: Partial<PendingMediaUpload>) {
    setPendingMediaUploads((prev) =>
      prev.map((entry) => (entry.localId === localId ? { ...entry, ...patch } : entry)),
    );
  }

  function uploadMediaFile(localId: string, file: File, kind: "photo" | "video") {
    void (async () => {
      const result = await uploadWalkthroughMedia({ walkthroughId, file });
      if (!result.ok) {
        setMediaPending(localId, { status: "error", error: result.reason });
        return;
      }

      const urlResult = await getSignedReadUrlForMediaAssetAction({
        mediaAssetId: result.mediaAssetId,
      });
      if (!urlResult.ok) {
        setMediaPending(localId, { status: "error", error: urlResult.reason });
        return;
      }

      const record: MediaRecord = {
        id: result.mediaAssetId,
        kind,
        node_id: null,
        captured_at_ms: Date.now(),
        storage_path: "",
        created_during_recording_id: result.createdDuringRecordingId,
        createdDuringRecordingStartedAt: result.createdDuringRecordingStartedAt,
        signedUrl: urlResult.signedReadUrl,
      };
      setConfirmedMedia((prev) => [...prev, record]);
      setPendingMediaUploads((prev) =>
        prev.filter((entry) => entry.localId !== localId),
      );
    })();
  }

  function onMediaFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, MAX_MEDIA_FILES);
    event.target.value = "";
    for (const file of files) {
      const kind = file.type.startsWith("video/") ? "video" : "photo";
      const localId = `global-${walkthroughId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setPendingMediaUploads((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          kind,
          status: "uploading",
          file,
        },
      ]);
      uploadMediaFile(localId, file, kind);
    }
  }

  function retryMediaUpload(localId: string) {
    const entry = pendingMediaUploads.find((item) => item.localId === localId);
    if (!entry?.file) return;
    setMediaPending(localId, { status: "uploading", error: undefined });
    uploadMediaFile(localId, entry.file, entry.kind);
  }

  function handleDeleteRecording() {
    if (!recordingId) return;
    setDeleteRecordingError(null);
    const targetId = recordingId;
    // Optimistic — close dialog + drop from the parent's list immediately.
    // The server soft-delete continues in the background; on failure we log
    // (the row stays soft-deleted on the server side, the panel just won't
    // know about a transient error — fine for a demo).
    setConfirmDeleteRecordingOpen(false);
    onDeleteRecording?.(targetId);
    startDeleteRecording(async () => {
      const result = await deleteWalkthroughRecordingAction({ recordingId: targetId });
      if (!result.ok) {
        console.warn("[global-audio] delete recording failed", {
          id: targetId,
          reason: result.reason,
        });
      }
    });
  }

  function runTranscription() {
    if (!recordingId || !canRunTranscription) return;
    if (transcriptionMode === "cloud" && !cloudAllowed) {
      setTranscriptionError("Cloud transcription is not available on this account.");
      return;
    }
    setTranscriptionError(null);
    setStatus("transcribing");
    if (cleaningTimerRef.current !== null) window.clearTimeout(cleaningTimerRef.current);
    cleaningTimerRef.current = window.setTimeout(() => {
      setStatus((current) => (current === "transcribing" ? "cleaning" : current));
    }, 350);
    startTranscription(async () => {
      const result = await transcribeWalkthroughAudioAction({
        walkthroughId,
        recordingId,
        mode: transcriptionMode,
      });
      if (cleaningTimerRef.current !== null) {
        window.clearTimeout(cleaningTimerRef.current);
        cleaningTimerRef.current = null;
      }
      if (!result.ok) {
        setStatus("failed");
        setTranscriptionError(result.reason);
        return;
      }
      const createdAt = new Date().toISOString();
      setLocalTranscripts((prev) => [
        ...prev.filter((transcript) => transcript.recording_id !== recordingId),
        {
          id: result.rawTranscriptId,
          recording_id: recordingId,
          kind: "raw",
          storage_path: "",
          text: result.rawText,
          created_at: createdAt,
        },
        {
          id: result.cleanedTranscriptId,
          recording_id: recordingId,
          kind: "cleaned",
          storage_path: "",
          text: result.cleanedText,
          created_at: createdAt,
        },
      ]);
      const rawCues = buildEvenTranscriptCues({
        text: result.rawText,
        durationMs: selectedRecording?.duration_ms,
      });
      const cleanedCues = buildEvenTranscriptCues({
        text: result.cleanedText,
        durationMs: selectedRecording?.duration_ms,
      });
      setLocalTranscriptCues((prev) => [
        ...prev.filter((cue) => cue.recording_id !== recordingId),
        ...rawCues.map((cue, index) => ({
          id: `local-${result.rawTranscriptId}-${index}`,
          recording_id: recordingId,
          transcript_id: result.rawTranscriptId,
          cue_index: index,
          start_ms: cue.startMs,
          end_ms: cue.endMs,
          text: cue.text,
        })),
        ...cleanedCues.map((cue, index) => ({
          id: `local-${result.cleanedTranscriptId}-${index}`,
          recording_id: recordingId,
          transcript_id: result.cleanedTranscriptId,
          cue_index: index,
          start_ms: cue.startMs,
          end_ms: cue.endMs,
          text: cue.text,
        })),
      ]);
      setLocalActionItems((prev) => [
        ...prev.filter((item) => item.transcript_id !== result.cleanedTranscriptId),
        ...result.actionItems.map((item) => ({
          id: item.id,
          transcript_id: result.cleanedTranscriptId,
          title: item.title,
          status: item.status,
          created_at: item.createdAt,
        })),
      ]);
      setLocalTranscriptInsights((prev) => [
        ...prev.filter((insight) => insight.recording_id !== recordingId),
        {
          id: `local-insight-${result.cleanedTranscriptId}`,
          recording_id: recordingId,
          transcript_id: result.cleanedTranscriptId,
          provider: result.insightProvider,
          model: result.insightModel,
          summary: result.insight.summary,
          talking_points: result.insight.talkingPoints,
          sections: result.insight.sections,
          next_steps: result.insight.nextSteps,
          document_json: result.insight.documentJson,
          created_at: createdAt,
        },
      ]);
      setStatus("done");
      setTranscriptView("cleaned");
      router.refresh();
    });
  }

  function startTranscriptEdit() {
    if (!visibleTranscriptRecord || visibleTranscriptCues.length === 0) return;
    setTranscriptEditError(null);
    setTranscriptEditStatus("idle");
    setEditingTranscriptId(visibleTranscriptRecord.id);
    setEditableCues(visibleTranscriptCues);
  }

  function cancelTranscriptEdit() {
    setEditingTranscriptId(null);
    setEditableCues([]);
    setTranscriptEditError(null);
    setTranscriptEditStatus("idle");
  }

  function saveTranscriptEdit() {
    if (!visibleTranscriptRecord || editingTranscriptId !== visibleTranscriptRecord.id) return;
    const normalized = normalizeTranscriptCues(editableCues);
    if (normalized.length === 0) {
      setTranscriptEditError("Transcript cannot be blank.");
      return;
    }
    setTranscriptEditError(null);
    startTranscriptSave(async () => {
      const result = await updateTranscriptCuesAction({
        walkthroughId,
        transcriptId: visibleTranscriptRecord.id,
        cues: normalized,
      });
      if (!result.ok) {
        setTranscriptEditError(result.reason);
        return;
      }
      setLocalTranscripts((prev) => [
        ...prev.filter((transcript) => transcript.id !== visibleTranscriptRecord.id),
        { ...visibleTranscriptRecord, text: result.text },
      ]);
      setLocalTranscriptCues((prev) => [
        ...prev.filter((cue) => cue.transcript_id !== visibleTranscriptRecord.id),
        ...normalized.map((cue, index) => ({
          id: `local-${visibleTranscriptRecord.id}-${index}`,
          recording_id: visibleTranscriptRecord.recording_id,
          transcript_id: visibleTranscriptRecord.id,
          cue_index: index,
          start_ms: cue.startMs,
          end_ms: cue.endMs,
          text: cue.text,
        })),
      ]);
      setEditingTranscriptId(null);
      setEditableCues([]);
      setTranscriptEditStatus("saved");
    });
  }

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
    setMeetingNotesDraft(JSON.stringify(meetingDocumentJson));
    setMeetingNotesError(null);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(true);
  }

  function cancelMeetingNotesEdit() {
    setMeetingNotesDraft(JSON.stringify(meetingDocumentJson));
    setMeetingNotesError(null);
    setMeetingNotesSaveStatus("idle");
    setEditingMeetingNotes(false);
  }

  function saveMeetingNotesEdit() {
    if (!selectedInsight || !meetingNotesDraft) return;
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
      const result = await updateMeetingNotesDocumentAction({
        walkthroughId,
        insightId: selectedInsight.id,
        documentJson: parsed,
      });
      if (!result.ok) {
        setMeetingNotesError(result.reason);
        return;
      }
      setLocalTranscriptInsights((prev) => {
        const withoutCurrent = prev.filter((insight) => insight.id !== selectedInsight.id);
        return [
          {
            ...selectedInsight,
            document_json: result.documentJson,
          },
          ...withoutCurrent,
        ];
      });
      setMeetingNotesDraft(JSON.stringify(result.documentJson));
      setMeetingNotesSaveStatus("saved");
      setEditingMeetingNotes(false);
      router.refresh();
    });
  }

  const rail = (
    <aside
      data-testid="global-workspace-panel"
      data-open={open}
      className="pointer-events-auto absolute inset-y-0 right-0 z-[80] flex flex-col overflow-visible border-l border-[var(--border-1)] bg-[var(--bg-chrome)] text-[var(--text-primary)] shadow-[-8px_0_24px_rgba(0,0,0,0.25)] transition-[width] duration-200 ease-out"
      style={{ width: open ? RAIL_OPEN_WIDTH : RAIL_CLOSED_WIDTH }}
    >
      <div className="flex justify-start border-b border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
        <button
          type="button"
          aria-label={open ? "Collapse workspace" : "Expand workspace"}
          title={open ? "Collapse workspace" : "Expand workspace"}
          onClick={() => {
            setHoveredTabTooltip(null);
            dispatch({ type: "DRAWER_TOGGLED", force: !open });
          }}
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
                  background: "transparent",
                  borderBottomColor: "transparent",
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

          {activeTab === "media" ? (
            <div className="flex flex-col gap-3 p-3">
              <button
                type="button"
                className="flex w-full items-center gap-1.5 px-2 py-1 text-left text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
                onClick={() => mediaInputRef.current?.click()}
              >
                Add media
              </button>
              <input
                ref={mediaInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={onMediaFilesSelected}
                className="hidden"
                aria-hidden
              />

              {visibleGlobalMedia.length > 0 || pendingMediaUploads.length > 0 ? (
                <section className="rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                  <div className="mb-3 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                    Media
                  </div>
                  <MediaCarousel
                    items={visibleGlobalMedia}
                    thumbSize="full"
                    pendingUploads={pendingMediaUploads}
                    onItemClick={(index) => setMediaLightboxIndex(index)}
                    onDeleted={(mediaId) => {
                      setDeletedMediaIds((prev) => {
                        const next = new Set(prev);
                        next.add(mediaId);
                        return next;
                      });
                    }}
                    onRetryUpload={retryMediaUpload}
                    onDismissUpload={(localId) =>
                      setPendingMediaUploads((prev) =>
                        prev.filter((entry) => entry.localId !== localId),
                      )
                    }
                  />
                </section>
              ) : (
                <div className="rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3 text-[12px] text-[var(--text-secondary)]">
                  No global media yet.
                </div>
              )}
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
                {/* The dedicated Polish (wand) button was removed — Transcribe
                    below already produces both raw + cleaned transcripts AND
                    the action items in one server-side pass, so a separate
                    polish trigger was redundant. The Original/Polished toggle
                    appears only after the cleaned transcript exists. */}
              </div>

              <div className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                {audioUrl && recordingId ? (
                  <WalkthroughAudioPlayer
                    src={audioUrl}
                    seedKey={recordingId}
                    onTimeUpdateMs={setAudioCurrentMs}
                  />
                ) : (
                  <div className="rounded-md border border-[var(--border-2)] bg-[var(--bg-chrome)] p-3 text-[12px] text-[var(--text-secondary)]">
                    {hasActiveRecording
                      ? "Recording in progress."
                      : audioError ?? "No global audio yet."}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between gap-2">
                  {recordingId ? (
                    <button
                      type="button"
                      aria-label="Delete recording session"
                      title="Delete recording session"
                      onClick={() => {
                        setDeleteRecordingError(null);
                        setConfirmDeleteRecordingOpen(true);
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover-strong)] hover:text-[var(--destructive,#dc2626)]"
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
                    onClick={runTranscription}
                    disabled={!canRunTranscription}
                    className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {status === "transcribing" || status === "cleaning"
                      ? STATUS_LABEL[status]
                      : "Transcribe"}
                  </button>
                </div>
                {transcriptionError ? (
                  <p role="alert" className="mt-2 text-[12px] text-[var(--destructive,#dc2626)]">
                    {transcriptionError}
                  </p>
                ) : null}
                {!cloudAllowed ? (
                  <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
                    {labelForAccountPlan(accountPlan)} accounts use offline transcription from a device pack.
                    Cloud transcription is not available for this account.
                  </p>
                ) : null}
                {deleteRecordingError ? (
                  <p role="alert" className="mt-2 text-[12px] text-[var(--destructive,#dc2626)]">
                    {deleteRecordingError}
                  </p>
                ) : null}
                {confirmDeleteRecordingOpen ? (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Delete recording confirmation"
                    className="mt-3 flex flex-col gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] p-3"
                  >
                    <p className="text-[12px] text-[var(--text-primary)]">
                      Delete this walkthrough recording? Audio, transcripts, and meeting notes for this session will be removed.
                    </p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRecordingOpen(false)}
                        className="rounded px-3 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteRecording}
                        className="rounded bg-[var(--destructive,#dc2626)] px-3 py-1 text-[12px] font-medium text-white hover:brightness-110"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
                    {transcriptView === "cleaned" ? "Polished transcript" : "Original transcript"}
                  </div>
                  {visibleTranscriptRecord && visibleTranscriptCues.length > 0 ? (
                    editingTranscriptId === visibleTranscriptRecord.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={cancelTranscriptEdit}
                          className="rounded px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveTranscriptEdit}
                          disabled={savingTranscript}
                          className="rounded bg-[var(--accent)] px-2 py-1 text-[12px] font-medium text-white disabled:opacity-60"
                        >
                          {savingTranscript ? "Saving" : "Save"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={startTranscriptEdit}
                        className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)]"
                      >
                        Edit
                      </button>
                    )
                  ) : null}
                </div>
                {visibleTranscript && visibleTranscriptCues.length > 0 ? (
                  <TimedTranscript
                    cues={
                      editingTranscriptId === visibleTranscriptRecord?.id
                        ? editableCues
                        : visibleTranscriptCues
                    }
                    currentMs={audioCurrentMs}
                    editing={editingTranscriptId === visibleTranscriptRecord?.id}
                    onChange={(next) => {
                      setEditableCues(next);
                      setTranscriptEditStatus("idle");
                    }}
                  />
                ) : (
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Transcribe the audio to see the transcript here.
                  </p>
                )}
                {transcriptEditError ? (
                  <p role="alert" className="mt-2 text-[12px] text-[var(--destructive,#dc2626)]">
                    {transcriptEditError}
                  </p>
                ) : null}
                {transcriptEditStatus === "saved" ? (
                  <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                    Transcript saved. Use Copy meeting notes or regenerate later if the summary needs to change.
                  </p>
                ) : null}
              </section>
              {selectedInsight ? (
                <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
                      Summary
                    </div>
                    <span className="text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      {selectedInsight.provider}
                      {selectedInsight.model ? ` / ${selectedInsight.model}` : ""}
                    </span>
                  </div>
                  <p className="text-[13px] leading-5 text-[var(--text-primary)]">
                    {selectedInsight.summary}
                  </p>
                  <button
                    type="button"
                    onClick={copyMeetingNotes}
                    disabled={!copyText}
                    className="mt-3 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)] disabled:opacity-50"
                  >
                    {copyState === "copied"
                      ? "Copied"
                      : copyState === "failed"
                        ? "Copy failed"
                        : "Copy meeting notes"}
                  </button>
                </section>
              ) : null}
            </div>
          ) : null}

          {activeTab === "actions" ? (
            <div className="flex flex-col gap-2 p-3">
              {completedRecordings.length > 0 ? (
                <div className="flex items-center justify-between rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Previous meeting notes"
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
                    aria-label="Next meeting notes"
                    disabled={recordingIndex >= completedRecordings.length - 1}
                    onClick={() => setRecordingIndex((index) => Math.min(completedRecordings.length - 1, index + 1))}
                    className="h-7 w-7 rounded text-[18px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] disabled:opacity-30"
                  >
                    &rsaquo;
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
                          className="rounded bg-[var(--accent)] px-2 py-1 text-[12px] font-medium text-white disabled:opacity-60"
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
                          className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-1 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover-strong)] disabled:opacity-50"
                        >
                          {copyState === "copied" ? "Copied" : "Copy"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {meetingNotesError ? (
                  <p role="alert" className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2 text-[12px] text-[var(--destructive,#dc2626)]">
                    {meetingNotesError}
                  </p>
                ) : null}
                {meetingNotesSaveStatus === "saved" ? (
                  <p className="rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-2 text-[12px] text-[var(--text-muted)]">
                    Meeting notes saved.
                  </p>
                ) : null}
                {editingMeetingNotes ? (
                  <section className="min-h-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-3">
                    <TipTapEditor
                      content={meetingNotesDraft}
                      placeholder="Edit the meeting notes document."
                      density="full"
                      onChange={(json) => {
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
          ) : null}
          </div>
        </>
      ) : (
        <div className="relative flex flex-col gap-1 bg-[var(--bg-chrome)] p-2">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
            <div
              key={tab.id}
              className="relative"
              onMouseEnter={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                setHoveredTabTooltip({
                  label: tab.label,
                  left: rect.left - 8,
                  top: rect.top + rect.height / 2,
                });
              }}
              onMouseLeave={() => setHoveredTabTooltip(null)}
            >
              <button
                type="button"
                onClick={() => openTab(tab.id)}
                className="flex h-10 w-full items-center justify-center rounded-md p-0 hover:bg-[var(--bg-elev-2)]"
                aria-label={tab.label}
              >
                <WorkspaceIcon name={tab.icon} size={23} color={isActive ? RAIL_ACCENT : RAIL_TEXT_MUTED} />
              </button>
            </div>
            );
          })}
        </div>
      )}
      {railControls ? (
        <div className="mt-auto border-t border-[var(--border-1)] bg-[var(--bg-chrome)] p-2">
          {cloneElement(railControls, { railOpen: open })}
        </div>
      ) : null}
    </aside>
  );

  useEffect(() => {
    setHoveredTabTooltip(null);
  }, [activeTab, open]);

  if (!portalTarget) return null;
  return createPortal(
    <>
      {rail}
      {!open && hoveredTabTooltip ? (
        <div
          className="pointer-events-none fixed z-[2000] -translate-x-full -translate-y-1/2 whitespace-nowrap rounded border border-[var(--border-1)] bg-[var(--bg-chrome)] px-[10px] py-[6px] text-[12px] text-[var(--text-primary)] shadow-[0_2px_8px_rgba(0,0,0,0.3)]"
          style={{
            left: hoveredTabTooltip.left,
            top: hoveredTabTooltip.top,
          }}
        >
          {hoveredTabTooltip.label}
        </div>
      ) : null}
      <MediaLightbox
        open={mediaLightboxIndex !== null}
        items={visibleGlobalMedia}
        initialIndex={mediaLightboxIndex ?? 0}
        onClose={() => setMediaLightboxIndex(null)}
      />
    </>,
    portalTarget,
  );
}

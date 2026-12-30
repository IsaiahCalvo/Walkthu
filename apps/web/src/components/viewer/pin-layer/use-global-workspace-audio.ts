"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import {
  buildEvenTranscriptCues,
  type AudioTranscriptionStatus,
  type MeetingDocumentJson,
  type RecordingDeletionMode,
  type TranscriptCue,
} from "@walkthrough/shared";
import { canUseCloudTranscription, type AccountPlan } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import {
  completedAudioRecordings,
  cueRecordsFromTranscriptEdit,
  documentJsonForInsight,
  fallbackMeetingSections,
  formatMeetingNotesForCopy,
  getTranscriptText,
  initialRecordingIndex,
  mergeRecordsById,
  mergeTranscriptMetadata,
  nextRecordingIndex,
  previousRecordingIndex,
  recordingIndexAfterCompletedCountChange,
  sectionsForMeetingNotes,
  selectedRecordingForIndex,
  type TranscriptView,
} from "./global-workspace-model";
import type { DeletedRecording } from "@/lib/deleted-recordings";
import { useViewerMode } from "../viewer-mode";
import { useGlobalWorkspaceAudioUrl } from "./use-global-workspace-audio-url";
import { useGlobalWorkspaceDeletedRecordings } from "./use-global-workspace-deleted-recordings";
import { useGlobalWorkspaceRecordingDelete } from "./use-global-workspace-recording-delete";
import {
  useGlobalWorkspaceTranscriptEdit,
  type TranscriptEditStatus,
} from "./use-global-workspace-transcript-edit";
import {
  useGlobalWorkspaceSummaryRetry,
  type SummaryRetryState,
} from "./use-global-workspace-summary-retry";
import { useGlobalWorkspaceTranscription } from "./use-global-workspace-transcription";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

type CopyState = "idle" | "copied" | "failed";
type ActiveWorkspaceAudioTab = "audio" | "actions" | null;

const EMPTY_AUDIO_RECORDINGS: AudioRecordingRecord[] = [];
const EMPTY_TRANSCRIPTS: TranscriptRecord[] = [];
const EMPTY_TRANSCRIPT_CUES: TranscriptCueRecord[] = [];
const EMPTY_TRANSCRIPT_INSIGHTS: TranscriptInsightRecord[] = [];
const EMPTY_ACTION_ITEMS: ActionItemRecord[] = [];
const EMPTY_MEETING_DOCUMENT_JSON: MeetingDocumentJson = { type: "doc", content: [] };

export type GlobalWorkspaceAudioTabState = {
  accountPlan: AccountPlan;
  audioCurrentMs: number;
  audioError: string | null;
  audioUrl: string | null;
  canRunTranscription: boolean;
  cloudAllowed: boolean;
  completedRecordings: AudioRecordingRecord[];
  confirmDeleteRecordingOpen: boolean;
  copyState: CopyState;
  copyText: string;
  deleteRecordingError: string | null;
  /** Recordings deleted in the last 30 days (and audio-only deletes after that). */
  deletedRecordings: DeletedRecording[];
  restoringRecordingId: string | null;
  restoreRecordingError: string | null;
  /** Set when the selected recording's audio was deleted but its transcript kept. */
  sourceAudioDeleted: DeletedRecording | null;
  editableCues: TranscriptCue[];
  editingTranscriptId: string | null;
  hasActiveRecording: boolean;
  recordingId: string | null;
  recordingIndex: number;
  saveCorrectionsForFuture: boolean;
  savingTranscript: boolean;
  selectedInsight: TranscriptInsightRecord | null;
  selectedRecording: AudioRecordingRecord | null;
  showOriginalPolished: boolean;
  status: AudioTranscriptionStatus;
  transcriptEditCanRetry?: boolean;
  transcriptEditError: string | null;
  transcriptEditStatus: TranscriptEditStatus;
  transcriptTextError: string | null;
  onRetryTranscript?: () => void;
  /** False until the real line times are here: an edit saved before that would write made-up ones. */
  canEditTranscript?: boolean;
  transcriptView: TranscriptView;
  transcriptionButtonLabel: string | null;
  transcriptionError: string | null;
  transcriptionJobMessage: string | null;
  transcriptionUnavailableReason: string | null;
  transcriptionWarning: string | null;
  visibleTranscript: string | null;
  visibleTranscriptCues: TranscriptCue[];
  visibleTranscriptRecord: TranscriptRecord | null;
  /** Each recording's stored cues (polished first), for one transcript across devices. */
  cuesByRecording: Record<string, TranscriptCue[]>;
  loadingTranscriptText: boolean;
  onAudioTimeUpdate: (currentMs: number) => void;
  onCancelDeleteRecording: () => void;
  onCancelTranscriptEdit: () => void;
  onConfirmDeleteRecording: (mode: RecordingDeletionMode) => void;
  onCopyMeetingNotes: () => void;
  onDeleteRecordingRequest: () => void;
  onNextRecording: () => void;
  onPreviousRecording: () => void;
  onRestoreRecording: (recordingId: string) => void;
  onRunTranscription: () => void;
  onSaveCorrectionsForFutureChange: () => void;
  onSaveTranscriptEdit: () => void;
  onStartTranscriptEdit: () => void;
  onTranscriptCuesChange: (cues: TranscriptCue[]) => void;
  onTranscriptViewChange: (view: TranscriptView) => void;
};

export type GlobalWorkspaceAudioState = {
  audioTab: GlobalWorkspaceAudioTabState;
  completedRecordings: AudioRecordingRecord[];
  recordingIndex: number;
  selectedActionItems: ActionItemRecord[];
  selectedInsight: TranscriptInsightRecord | null;
  selectedRecording: AudioRecordingRecord | null;
  setRecordingIndex: Dispatch<SetStateAction<number>>;
  transcriptText: string | null;
  summaryRetry: SummaryRetryState;
  handleMeetingNotesSaved: (
    insight: TranscriptInsightRecord,
    documentJson: MeetingDocumentJson,
    updatedAt?: string,
  ) => void;
};

type UseGlobalWorkspaceAudioArgs = {
  activeTab: ActiveWorkspaceAudioTab;
  walkthroughId: string;
  accountPlan: AccountPlan;
  transcriptionMode: UserPreferences["transcriptionMode"];
  audioRecordings: AudioRecordingRecord[];
  latestCompletedRecording: AudioRecordingRecord | null;
  hasActiveRecording: boolean;
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
  /** Turn to this recording and stay on it until it is null again. */
  showRecordingId?: string | null;
  onDeleteRecording?: (recordingId: string) => void;
  onRestoreRecording?: (recordingId: string, recording?: AudioRecordingRecord | null) => void;
};

export function useGlobalWorkspaceAudio({
  activeTab,
  walkthroughId,
  accountPlan,
  transcriptionMode,
  audioRecordings,
  latestCompletedRecording,
  hasActiveRecording,
  transcripts,
  transcriptCues,
  transcriptInsights,
  actionItems,
  showRecordingId = null,
  onDeleteRecording,
  onRestoreRecording,
}: UseGlobalWorkspaceAudioArgs): GlobalWorkspaceAudioState {
  const router = useRouter();
  const workspaceAudioActive = activeTab !== null;
  const audioTabActive = activeTab === "audio";
  const transcriptTextLoadEnabled = workspaceAudioActive;
  const viewer = useViewerMode();
  const deletedRecordingsState = useGlobalWorkspaceDeletedRecordings({
    // Signed-in only: a guest on a view link, or with a file kept on this
    // device, has no deleted list.
    enabled: workspaceAudioActive && !viewer.deviceFile && !(viewer.mode === "readonly" && viewer.invite !== true),
    walkthroughId,
    onRestored: (restoredId, recording) => {
      onRestoreRecording?.(restoredId, recording);
      router.refresh();
    },
  });
  const { sourceDeletedRecordings } = deletedRecordingsState;
  const activeAudioRecordings = useMemo(() => {
    if (!workspaceAudioActive) return EMPTY_AUDIO_RECORDINGS;
    if (sourceDeletedRecordings.length === 0) return audioRecordings;
    const liveIds = new Set(audioRecordings.map((recording) => recording.id));
    return [
      ...audioRecordings,
      ...sourceDeletedRecordings.filter((recording) => !liveIds.has(recording.id)),
    ];
  }, [audioRecordings, sourceDeletedRecordings, workspaceAudioActive]);
  const activeTranscripts = workspaceAudioActive ? transcripts : EMPTY_TRANSCRIPTS;
  const activeTranscriptCues = workspaceAudioActive
    ? transcriptCues
    : EMPTY_TRANSCRIPT_CUES;
  const activeTranscriptInsights = workspaceAudioActive
    ? transcriptInsights
    : EMPTY_TRANSCRIPT_INSIGHTS;
  const activeActionItems = workspaceAudioActive ? actionItems : EMPTY_ACTION_ITEMS;
  const activeLatestCompletedRecording = workspaceAudioActive
    ? latestCompletedRecording
    : null;
  // Default to the LATEST completed recording, since the common path is
  // reviewing the session that just finished. Older recordings stay reachable
  // through the pager.
  const [recordingIndex, setRecordingIndex] = useState(() =>
    initialRecordingIndex(activeAudioRecordings),
  );
  const [transcriptView, setTranscriptView] = useState<TranscriptView>("raw");
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [localTranscripts, setLocalTranscripts] = useState<TranscriptRecord[]>([]);
  const [localTranscriptCues, setLocalTranscriptCues] = useState<TranscriptCueRecord[]>([]);
  const [localActionItems, setLocalActionItems] = useState<ActionItemRecord[]>([]);
  const [localTranscriptInsights, setLocalTranscriptInsights] = useState<
    TranscriptInsightRecord[]
  >([]);
  const [loadingTranscriptTextIds, setLoadingTranscriptTextIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [contextLoadedIds, setContextLoadedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [transcriptTextErrors, setTranscriptTextErrors] = useState<Record<string, string>>({});
  const [contextErrors, setContextErrors] = useState<Record<string, string>>({});
  // Goes up on Try again, and when the internet is back: what failed is asked for again.
  const [transcriptTry, setTranscriptTry] = useState(0);
  const [audioCurrentMs, setAudioCurrentMs] = useState(0);
  // Told on every frame; kept in tenths, so the panel is drawn 10 times a second
  // at most. Rounded up: a jump to a line's start must light up that line.
  const tellAudioTime = useCallback((ms: number) => setAudioCurrentMs(Math.ceil(ms / 100) * 100), []);
  const copyTimerRef = useRef<number | null>(null);
  const requestedTranscriptTextIdsRef = useRef<Set<string>>(new Set());
  const requestedTranscriptContextRecordingIdsRef = useRef<Set<string>>(new Set());
  const cloudAllowed = canUseCloudTranscription(accountPlan);

  const allTranscripts = useMemo(
    () =>
      workspaceAudioActive
        ? mergeRecordsById(activeTranscripts, localTranscripts)
        : EMPTY_TRANSCRIPTS,
    [activeTranscripts, localTranscripts, workspaceAudioActive],
  );
  const allTranscriptCues = useMemo(
    () => {
      if (!workspaceAudioActive) return EMPTY_TRANSCRIPT_CUES;
      const localTranscriptIds = new Set(
        localTranscriptCues.map((cue) => cue.transcript_id),
      );
      return [
        ...activeTranscriptCues.filter(
          (cue) => !localTranscriptIds.has(cue.transcript_id),
        ),
        ...localTranscriptCues,
      ];
    },
    [activeTranscriptCues, localTranscriptCues, workspaceAudioActive],
  );
  const allActionItems = useMemo(
    () =>
      workspaceAudioActive
        ? [...activeActionItems, ...localActionItems]
        : EMPTY_ACTION_ITEMS,
    [activeActionItems, localActionItems, workspaceAudioActive],
  );
  const allTranscriptInsights = useMemo(
    () =>
      workspaceAudioActive
        ? [...localTranscriptInsights, ...activeTranscriptInsights]
        : EMPTY_TRANSCRIPT_INSIGHTS,
    [activeTranscriptInsights, localTranscriptInsights, workspaceAudioActive],
  );
  const completedRecordings = useMemo(
    () =>
      workspaceAudioActive
        ? completedAudioRecordings(activeAudioRecordings)
        : EMPTY_AUDIO_RECORDINGS,
    [activeAudioRecordings, workspaceAudioActive],
  );
  const selectedRecording = selectedRecordingForIndex(
    completedRecordings,
    recordingIndex,
    activeLatestCompletedRecording,
  );
  const recordingId = selectedRecording?.id ?? null;
  const sourceAudioDeleted =
    deletedRecordingsState.deletedRecordings.find(
      (item) => item.recordingId === recordingId && item.mode === "audio_only",
    ) ?? null;
  const rawTranscriptRecord =
    allTranscripts.find(
      (transcript) =>
        transcript.kind === "raw" &&
        (!recordingId || transcript.recording_id === recordingId),
    ) ?? null;
  const cleanedTranscriptRecord =
    allTranscripts.find(
      (transcript) =>
        transcript.kind === "cleaned" &&
        (!recordingId || transcript.recording_id === recordingId),
    ) ?? null;
  const rawTranscript = getTranscriptText(allTranscripts, recordingId, "raw");
  const cleanedTranscript = getTranscriptText(allTranscripts, recordingId, "cleaned");
  const visibleTranscriptRecord =
    transcriptView === "cleaned" ? cleanedTranscriptRecord : rawTranscriptRecord;
  const visibleTranscript = transcriptView === "cleaned" ? cleanedTranscript : rawTranscript;
  const visibleTranscriptId = visibleTranscriptRecord?.id ?? null;
  const loadingTranscriptText =
    visibleTranscriptId !== null && loadingTranscriptTextIds.has(visibleTranscriptId);
  const hasLineTimes = useMemo(
    () => allTranscriptCues.some((cue) => cue.transcript_id === visibleTranscriptId),
    [allTranscriptCues, visibleTranscriptId],
  );
  const transcriptTextError =
    (visibleTranscriptId !== null ? transcriptTextErrors[visibleTranscriptId] : null) ??
    // Not loaded is not the same as none: never "Transcribe the audio..." here.
    (recordingId !== null && !hasLineTimes ? contextErrors[recordingId] : null) ??
    null;
  const canEditTranscript = hasLineTimes || (recordingId !== null && contextLoadedIds.has(recordingId));
  const visibleTranscriptCues = useMemo(() => {
    if (!visibleTranscriptRecord || !visibleTranscript) return [];
    const stored = allTranscriptCues
      .filter((cue) => cue.transcript_id === visibleTranscriptRecord.id)
      .sort((a, b) => a.cue_index - b.cue_index)
      .map((cue) => {
        const speaker = typeof cue.speaker === "string" ? cue.speaker.trim() : "";
        return {
          startMs: cue.start_ms,
          endMs: cue.end_ms,
          text: cue.text,
          ...(speaker ? { speaker } : {}),
        };
      });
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
  const cuesByRecording = useMemo(
    () => (audioTabActive ? storedCuesByRecording(allTranscripts, allTranscriptCues) : {}),
    [allTranscriptCues, allTranscripts, audioTabActive],
  );
  const hasCleanedTranscript = cleanedTranscriptRecord !== null;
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
            (item) =>
              item.transcript_id !== null &&
              selectedTranscriptIds.has(item.transcript_id),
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
    () => {
      if (!workspaceAudioActive) return [];
      return fallbackMeetingSections({
        summary: selectedInsight?.summary ?? null,
        talkingPoints: selectedInsight?.talking_points ?? [],
        actionItems: selectedActionItems,
        nextSteps: selectedInsight?.next_steps ?? [],
      });
    },
    [workspaceAudioActive, selectedInsight, selectedActionItems],
  );
  const meetingDocumentJson = useMemo(
    () =>
      workspaceAudioActive
        ? documentJsonForInsight(selectedInsight, selectedActionItems)
        : EMPTY_MEETING_DOCUMENT_JSON,
    [workspaceAudioActive, selectedInsight, selectedActionItems],
  );
  const meetingSections = useMemo(
    () =>
      workspaceAudioActive
        ? sectionsForMeetingNotes(meetingDocumentJson, fallbackSections)
        : [],
    [workspaceAudioActive, meetingDocumentJson, fallbackSections],
  );
  const copyText = useMemo(
    () => {
      if (!workspaceAudioActive) return "";
      return formatMeetingNotesForCopy({
        summary: selectedInsight?.summary ?? null,
        talkingPoints: selectedInsight?.talking_points ?? [],
        sections: meetingSections,
        actionItems: selectedActionItems,
        nextSteps: selectedInsight?.next_steps ?? [],
        transcript: cleanedTranscript ?? rawTranscript,
      });
    },
    [
      workspaceAudioActive,
      selectedInsight,
      meetingSections,
      selectedActionItems,
      cleanedTranscript,
      rawTranscript,
    ],
  );
  const showOriginalPolished =
    rawTranscriptRecord !== null && cleanedTranscriptRecord !== null;
  const transcriptionWarning = localTranscriptionWarning({
    accountPlan,
    transcriptionMode,
    cloudAllowed,
    durationMs: selectedRecording?.duration_ms ?? null,
  });
  const { audioUrl, audioError } = useGlobalWorkspaceAudioUrl(
    sourceAudioDeleted ? null : recordingId,
    audioTabActive,
  );
  const recordingDelete = useGlobalWorkspaceRecordingDelete({
    recordingId: sourceAudioDeleted ? null : recordingId,
    onDeleteRecording,
    onDeleted: deletedRecordingsState.reloadDeletedRecordings,
  });
  const loadTranscriptContext = useCallback(
    async (contextRecordingId: string, signal?: AbortSignal, replaceSummary = false) => {
      const response = await fetch(
        `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/recordings/${encodeURIComponent(contextRecordingId)}/transcript-context`,
        {
          cache: "no-store",
          signal,
        },
      );
      if (!response.ok) {
        throw new Error("Transcript context could not be loaded.");
      }
      const payload = (await response.json()) as {
        transcripts?: TranscriptRecord[];
        transcriptCues?: TranscriptCueRecord[];
        transcriptInsights?: TranscriptInsightRecord[];
        actionItems?: ActionItemRecord[];
      };
      const transcriptIds = new Set((payload.transcripts ?? []).map((item) => item.id));
      setLocalTranscripts((prev) =>
        mergeTranscriptMetadata(prev, payload.transcripts ?? []),
      );
      setLocalTranscriptCues((prev) =>
        mergeRecordsById(prev, payload.transcriptCues ?? []),
      );
      setLocalTranscriptInsights((prev) =>
        mergeRecordsById(
          replaceSummary
            ? prev.filter((item) => item.recording_id !== contextRecordingId)
            : prev,
          payload.transcriptInsights ?? [],
        ),
      );
      setLocalActionItems((prev) =>
        mergeRecordsById(
          replaceSummary
            ? prev.filter((item) => !item.transcript_id || !transcriptIds.has(item.transcript_id))
            : prev,
          payload.actionItems ?? [],
        ),
      );
      setContextLoadedIds((prev) => new Set(prev).add(contextRecordingId));
      setContextErrors((prev) => {
        if (!(contextRecordingId in prev)) return prev;
        const next = { ...prev };
        delete next[contextRecordingId];
        return next;
      });
    },
    [walkthroughId],
  );

  const transcription = useGlobalWorkspaceTranscription({
    enabled: audioTabActive,
    walkthroughId,
    transcriptionMode,
    recordingId,
    selectedRecording,
    latestCompletedRecording: activeLatestCompletedRecording,
    hasActiveRecording,
    hasCleanedTranscript,
    cloudAllowed,
    setTranscriptView,
    setLocalTranscripts,
    setLocalTranscriptCues,
    setLocalActionItems,
    setLocalTranscriptInsights,
    refresh: (transcribedId) => {
      void loadTranscriptContext(transcribedId, undefined, true).catch(() => {});
      router.refresh();
    },
  });
  const transcriptEdit = useGlobalWorkspaceTranscriptEdit({
    walkthroughId,
    // Not the view or the tab: a look at the Original or the Summary must not
    // throw away an edit that isn't saved.
    resetKey: recordingId ?? "none",
    visibleTranscriptRecord: audioTabActive ? visibleTranscriptRecord : null,
    visibleTranscriptCues: audioTabActive ? visibleTranscriptCues : [],
    onTranscriptSaved: ({
      transcript,
      cues,
      text,
      revision,
      storagePath,
      updatedAt,
    }) => {
      setLocalTranscripts((prev) => [
        ...prev.filter((item) => item.id !== transcript.id),
        {
          ...transcript,
          text,
          storage_path: storagePath,
          ai: {
            ...(transcript.ai ?? {
              generationJobId: null,
              provider: null,
              model: null,
              providerProfile: null,
              source: {
                table: null,
                id: null,
                hash: null,
                revision: null,
                updatedAt: null,
              },
              isCurrent: true,
              staleAt: null,
              supersededAt: null,
              freshness: "current",
            }),
            revision,
            editedAt: updatedAt,
            editSource: "user",
          },
        },
      ]);
      setLocalTranscriptCues((prev) => [
        ...prev.filter((cue) => cue.transcript_id !== transcript.id),
        ...cueRecordsFromTranscriptEdit({
          transcript,
          cues,
        }),
      ]);
      // The database stamps the Summary too, and a Summary edit that carries
      // the old stamp is refused.
      if (transcript.recording_id) void loadTranscriptContext(transcript.recording_id).catch(() => {});
    },
  });

  const summaryRetry = useGlobalWorkspaceSummaryRetry({
    walkthroughId,
    mode: transcriptionMode,
    transcript: cleanedTranscriptRecord,
    insight: selectedInsight,
    contextLoaded: recordingId !== null && contextLoadedIds.has(recordingId),
    onWritten: async (writtenRecordingId) => {
      await loadTranscriptContext(writtenRecordingId, undefined, true);
      router.refresh();
    },
  });

  const prevCompletedCountRef = useRef(completedRecordings.length);
  useEffect(() => {
    if (!workspaceAudioActive) return;
    const prev = prevCompletedCountRef.current;
    const next = completedRecordings.length;
    const nextIndex = recordingIndexAfterCompletedCountChange({
      previousCount: prev,
      currentCount: next,
      currentIndex: recordingIndex,
    });
    if (nextIndex !== recordingIndex) {
      queueMicrotask(() => setRecordingIndex(nextIndex));
    }
    prevCompletedCountRef.current = next;
  }, [completedRecordings.length, recordingIndex, workspaceAudioActive]);

  // After the effect above, so a list that grows meanwhile can't turn away.
  useEffect(() => {
    if (!workspaceAudioActive || !showRecordingId) return;
    const wanted = completedRecordings.findIndex((item) => item.id === showRecordingId);
    if (wanted < 0 || wanted === recordingIndex) return;
    queueMicrotask(() => setRecordingIndex(wanted));
  }, [completedRecordings, recordingIndex, showRecordingId, workspaceAudioActive]);

  useEffect(() => {
    if (!workspaceAudioActive) return;
    queueMicrotask(() => setAudioCurrentMs(0));
  }, [recordingId, workspaceAudioActive]);

  useEffect(() => {
    if (!workspaceAudioActive || !recordingId) return;
    const requestedRecordingIds = requestedTranscriptContextRecordingIdsRef.current;
    if (requestedRecordingIds.has(recordingId)) return;

    requestedRecordingIds.add(recordingId);
    const controller = new AbortController();
    void loadTranscriptContext(recordingId, controller.signal).catch((error) => {
      // Left before it arrived: ask again when this recording comes back.
      requestedRecordingIds.delete(recordingId);
      if (controller.signal.aborted) return;
      setContextErrors((prev) => ({ ...prev, [recordingId]: failureWords("Could not load the transcript", error) }));
      console.warn("[global-workspace] transcript-context failed", {
        walkthroughId,
        recordingId,
        reason: error instanceof Error ? error.message : String(error),
      });
    });

    return () => {
      controller.abort();
    };
  }, [loadTranscriptContext, recordingId, transcriptTry, walkthroughId, workspaceAudioActive]);

  useEffect(() => {
    if (!transcriptTextLoadEnabled) return;
    if (!visibleTranscriptRecord || visibleTranscript !== null) return;

    const transcriptId = visibleTranscriptRecord.id;
    const requestedTranscriptTextIds = requestedTranscriptTextIdsRef.current;
    if (requestedTranscriptTextIds.has(transcriptId)) return;

    requestedTranscriptTextIds.add(transcriptId);
    setLoadingTranscriptTextIds((prev) => {
      const next = new Set(prev);
      next.add(transcriptId);
      return next;
    });
    setTranscriptTextErrors((prev) => {
      const next = { ...prev };
      delete next[transcriptId];
      return next;
    });

    const controller = new AbortController();
    void fetch(
      `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/transcripts/${encodeURIComponent(transcriptId)}/text`,
      {
        cache: "no-store",
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Transcript text could not be loaded.");
        }
        const payload = (await response.json()) as {
          transcriptId?: unknown;
          text?: unknown;
        };
        if (payload.transcriptId !== transcriptId || typeof payload.text !== "string") {
          throw new Error("Transcript text response was invalid.");
        }
        const transcriptText = payload.text;
        setLocalTranscripts((prev) => [
          ...prev.filter((item) => item.id !== transcriptId),
          { ...visibleTranscriptRecord, text: transcriptText },
        ]);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setTranscriptTextErrors((prev) => ({
          ...prev,
          [transcriptId]:
            failureWords("Could not load the transcript", error),
        }));
      })
      .finally(() => {
        setLoadingTranscriptTextIds((prev) => {
          const next = new Set(prev);
          next.delete(transcriptId);
          return next;
        });
      });

    return () => {
      requestedTranscriptTextIds.delete(transcriptId);
      controller.abort();
    };
  }, [
    transcriptTextLoadEnabled,
    visibleTranscriptRecord,
    visibleTranscript,
    walkthroughId,
    transcriptTry,
  ]);

  const retryTranscript = useCallback(() => {
    setTranscriptTextErrors({});
    setContextErrors({});
    setTranscriptTry((tries) => tries + 1);
  }, []);
  const transcriptFailed =
    Object.keys(transcriptTextErrors).length > 0 || Object.keys(contextErrors).length > 0;
  useEffect(() => {
    if (!transcriptFailed) return;
    window.addEventListener("online", retryTranscript);
    return () => window.removeEventListener("online", retryTranscript);
  }, [retryTranscript, transcriptFailed]);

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

  return {
    audioTab: {
      accountPlan,
      audioCurrentMs,
      audioError,
      audioUrl,
      // A recording whose file never reached the server has nothing to
      // transcribe; the server would only say so after the click.
      canRunTranscription:
        transcription.canRunTranscription &&
        sourceAudioDeleted === null &&
        Boolean(selectedRecording?.storage_path),
      cloudAllowed,
      completedRecordings,
      confirmDeleteRecordingOpen: recordingDelete.confirmDeleteRecordingOpen,
      copyState,
      copyText,
      deleteRecordingError: recordingDelete.deleteRecordingError,
      deletedRecordings: deletedRecordingsState.deletedRecordings,
      restoringRecordingId: deletedRecordingsState.restoringId,
      restoreRecordingError: deletedRecordingsState.restoreError,
      sourceAudioDeleted,
      editableCues: transcriptEdit.editableCues,
      editingTranscriptId: transcriptEdit.editingTranscriptId,
      hasActiveRecording,
      recordingId,
      recordingIndex,
      saveCorrectionsForFuture: transcriptEdit.saveCorrectionsForFuture,
      savingTranscript: transcriptEdit.savingTranscript,
      selectedInsight,
      selectedRecording,
      showOriginalPolished,
      status: transcription.status,
      transcriptEditCanRetry: transcriptEdit.transcriptEditCanRetry,
      transcriptEditError: transcriptEdit.transcriptEditError,
      transcriptEditStatus: transcriptEdit.transcriptEditStatus,
      transcriptTextError,
      onRetryTranscript: retryTranscript,
      canEditTranscript,
      transcriptView,
      transcriptionButtonLabel: transcription.transcriptionButtonLabel,
      transcriptionError: transcription.transcriptionError,
      transcriptionJobMessage: transcription.transcriptionJobMessage,
      transcriptionUnavailableReason: transcription.transcriptionUnavailableReason,
      transcriptionWarning,
      visibleTranscript,
      visibleTranscriptCues,
      visibleTranscriptRecord,
      cuesByRecording,
      loadingTranscriptText,
      onAudioTimeUpdate: tellAudioTime,
      onCancelDeleteRecording: recordingDelete.onCancelDeleteRecording,
      onCancelTranscriptEdit: transcriptEdit.onCancelTranscriptEdit,
      onConfirmDeleteRecording: recordingDelete.onConfirmDeleteRecording,
      onCopyMeetingNotes: copyMeetingNotes,
      onDeleteRecordingRequest: recordingDelete.onDeleteRecordingRequest,
      onNextRecording: () =>
        setRecordingIndex((index) =>
          nextRecordingIndex(index, completedRecordings.length),
        ),
      onPreviousRecording: () => setRecordingIndex(previousRecordingIndex),
      onRestoreRecording: deletedRecordingsState.restoreRecording,
      onRunTranscription: transcription.onRunTranscription,
      onSaveCorrectionsForFutureChange:
        transcriptEdit.onSaveCorrectionsForFutureChange,
      onSaveTranscriptEdit: transcriptEdit.onSaveTranscriptEdit,
      onStartTranscriptEdit: transcriptEdit.onStartTranscriptEdit,
      onTranscriptCuesChange: transcriptEdit.onTranscriptCuesChange,
      onTranscriptViewChange: setTranscriptView,
    },
    completedRecordings,
    recordingIndex,
    selectedActionItems,
    selectedInsight,
    selectedRecording,
    setRecordingIndex,
    transcriptText: workspaceAudioActive ? cleanedTranscript ?? rawTranscript : null,
    summaryRetry,
    handleMeetingNotesSaved: transcription.handleMeetingNotesSaved,
  };
}

function localTranscriptionWarning(input: {
  accountPlan: AccountPlan;
  transcriptionMode: UserPreferences["transcriptionMode"];
  cloudAllowed: boolean;
  durationMs: number | null;
}): string | null {
  const durationMs = Number(input.durationMs ?? 0);
  if (durationMs <= 10 * 60 * 1000) return null;
  const localLikely =
    input.transcriptionMode === "offline" ||
    !input.cloudAllowed ||
    (input.accountPlan === "free" && input.transcriptionMode !== "cloud");
  return localLikely
    ? "Local transcriptions take noticeably longer than cloud transcriptions for files over 10 minutes. Consider upgrading for faster and more accurate results."
    : null;
}

function storedCuesByRecording(
  transcripts: readonly TranscriptRecord[],
  cues: readonly TranscriptCueRecord[],
): Record<string, TranscriptCue[]> {
  const cuesByTranscript = new Map<string, TranscriptCueRecord[]>();
  for (const cue of cues) {
    const list = cuesByTranscript.get(cue.transcript_id) ?? [];
    list.push(cue);
    cuesByTranscript.set(cue.transcript_id, list);
  }
  const chosen = new Map<string, TranscriptRecord>();
  for (const transcript of transcripts) {
    if (!transcript.recording_id || !cuesByTranscript.has(transcript.id)) continue;
    const kept = chosen.get(transcript.recording_id);
    if (!kept || (kept.kind === "raw" && transcript.kind === "cleaned")) {
      chosen.set(transcript.recording_id, transcript);
    }
  }
  const result: Record<string, TranscriptCue[]> = {};
  for (const [recordingId, transcript] of chosen) {
    result[recordingId] = (cuesByTranscript.get(transcript.id) ?? [])
      .slice()
      .sort((a, b) => a.cue_index - b.cue_index)
      .map((cue) => {
        const speaker = typeof cue.speaker === "string" ? cue.speaker.trim() : "";
        return {
          startMs: cue.start_ms,
          endMs: cue.end_ms,
          text: cue.text,
          ...(speaker ? { speaker } : {}),
        };
      });
  }
  return result;
}

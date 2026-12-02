import {
  buildEvenTranscriptCues,
  buildMeetingDocumentJson,
  type MeetingDocumentJson,
  type MeetingNoteSection,
  type TranscriptCue,
} from "@walkthrough/shared";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";

export type TranscriptView = "raw" | "cleaned";

export type LocalTranscriptionSuccess = {
  rawTranscriptId: string;
  cleanedTranscriptId: string;
  rawText: string;
  cleanedText: string;
  actionItems: Array<{
    id: string;
    title: string;
    status: ActionItemRecord["status"];
    createdAt: string;
  }>;
  insightProvider?: TranscriptInsightRecord["provider"];
  insightModel?: string | null;
  insight?: {
    summary: string;
    talkingPoints: string[];
    sections: MeetingNoteSection[];
    nextSteps: string[];
    documentJson: MeetingDocumentJson;
  };
};

export function completedAudioRecordings(
  recordings: AudioRecordingRecord[],
): AudioRecordingRecord[] {
  return recordings
    .filter((recording) => recording.ended_at !== null)
    .slice()
    .sort((a, b) => (a.started_at < b.started_at ? -1 : 1));
}

export function clampRecordingIndex(index: number, recordingCount: number): number {
  return Math.min(Math.max(0, index), Math.max(0, recordingCount - 1));
}

export function initialRecordingIndex(recordings: AudioRecordingRecord[]): number {
  const completedCount = completedAudioRecordings(recordings).length;
  return clampRecordingIndex(completedCount - 1, completedCount);
}

export function previousRecordingIndex(index: number): number {
  return Math.max(0, index - 1);
}

export function nextRecordingIndex(index: number, recordingCount: number): number {
  return Math.min(Math.max(0, recordingCount - 1), index + 1);
}

export function recordingIndexAfterCompletedCountChange(input: {
  previousCount: number;
  currentCount: number;
  currentIndex: number;
}): number {
  if (input.currentCount > input.previousCount) {
    return clampRecordingIndex(input.currentCount - 1, input.currentCount);
  }
  if (input.currentIndex >= input.currentCount) {
    return clampRecordingIndex(input.currentCount - 1, input.currentCount);
  }
  return input.currentIndex;
}

export function selectedRecordingForIndex(
  completedRecordings: AudioRecordingRecord[],
  recordingIndex: number,
  fallbackRecording: AudioRecordingRecord | null,
): AudioRecordingRecord | null {
  return (
    completedRecordings[
      clampRecordingIndex(recordingIndex, completedRecordings.length)
    ] ?? fallbackRecording
  );
}

export function cueRecordsFromTranscriptEdit(input: {
  transcript: TranscriptRecord;
  cues: TranscriptCue[];
}): TranscriptCueRecord[] {
  return input.cues.map((cue, index) => ({
    id: `local-${input.transcript.id}-${index}`,
    recording_id: input.transcript.recording_id,
    transcript_id: input.transcript.id,
    cue_index: index,
    start_ms: cue.startMs,
    end_ms: cue.endMs,
    text: cue.text,
    ...(cue.speaker ? { speaker: cue.speaker } : {}),
  }));
}

export function recordsFromTranscriptionResult(input: {
  recordingId: string;
  result: LocalTranscriptionSuccess;
  createdAt: string;
  durationMs?: number | null;
}): {
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  actionItems: ActionItemRecord[];
  transcriptInsights: TranscriptInsightRecord[];
} {
  const rawCues = buildEvenTranscriptCues({
    text: input.result.rawText,
    durationMs: input.durationMs,
  });
  const cleanedCues = buildEvenTranscriptCues({
    text: input.result.cleanedText,
    durationMs: input.durationMs,
  });

  return {
    transcripts: [
      {
        id: input.result.rawTranscriptId,
        recording_id: input.recordingId,
        kind: "raw",
        storage_path: "",
        text: input.result.rawText,
        created_at: input.createdAt,
      },
      {
        id: input.result.cleanedTranscriptId,
        recording_id: input.recordingId,
        kind: "cleaned",
        storage_path: "",
        text: input.result.cleanedText,
        created_at: input.createdAt,
      },
    ],
    transcriptCues: [
      ...cueRecordsFromTranscriptEdit({
        transcript: {
          id: input.result.rawTranscriptId,
          recording_id: input.recordingId,
          kind: "raw",
          storage_path: "",
          text: input.result.rawText,
          created_at: input.createdAt,
        },
        cues: rawCues,
      }),
      ...cueRecordsFromTranscriptEdit({
        transcript: {
          id: input.result.cleanedTranscriptId,
          recording_id: input.recordingId,
          kind: "cleaned",
          storage_path: "",
          text: input.result.cleanedText,
          created_at: input.createdAt,
        },
        cues: cleanedCues,
      }),
    ],
    actionItems: input.result.actionItems.map((item) => ({
      id: item.id,
      transcript_id: input.result.cleanedTranscriptId,
      title: item.title,
      status: item.status,
      created_at: item.createdAt,
    })),
    transcriptInsights:
      input.result.insight && input.result.insightProvider !== undefined
        ? [
            {
              id: `local-insight-${input.result.cleanedTranscriptId}`,
              recording_id: input.recordingId,
              transcript_id: input.result.cleanedTranscriptId,
              provider: input.result.insightProvider,
              model: input.result.insightModel ?? null,
              summary: input.result.insight.summary,
              talking_points: input.result.insight.talkingPoints,
              sections: input.result.insight.sections,
              next_steps: input.result.insight.nextSteps,
              document_json: input.result.insight.documentJson,
              created_at: input.createdAt,
            },
          ]
        : [],
  };
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getTranscriptText(
  transcripts: TranscriptRecord[],
  recordingId: string | null,
  kind: TranscriptView,
): string | null {
  const match = transcripts.find(
    (transcript) =>
      transcript.kind === kind &&
      (!recordingId || transcript.recording_id === recordingId) &&
      typeof transcript.text === "string",
  );
  return match?.text ?? null;
}

export function mergeRecordsById<TRecord extends { id: string }>(
  current: TRecord[],
  incoming: TRecord[],
): TRecord[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((record) => [record.id, record]));
  for (const record of incoming) {
    byId.set(record.id, { ...(byId.get(record.id) ?? {}), ...record });
  }
  return [...byId.values()];
}

export function mergeTranscriptMetadata(
  current: TranscriptRecord[],
  incoming: TranscriptRecord[],
): TranscriptRecord[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((record) => [record.id, record]));
  for (const record of incoming) {
    const existing = byId.get(record.id);
    byId.set(record.id, {
      ...existing,
      ...record,
      text: existing?.text ?? record.text,
    });
  }
  return [...byId.values()];
}

export function formatCueTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function formatMeetingNotesForCopy(input: {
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

export function fallbackMeetingSections(input: {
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

export function documentJsonForInsight(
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

export function sectionsForMeetingNotes(
  documentJson: MeetingDocumentJson,
  fallbackSections: MeetingNoteSection[],
): MeetingNoteSection[] {
  const fromDocument = sectionsFromDocumentJson(documentJson);
  return fromDocument.length > 0 ? fromDocument : fallbackSections;
}

export function sectionsFromDocumentJson(
  documentJson: MeetingDocumentJson,
): MeetingNoteSection[] {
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

export function textFromTipTapNode(node: Record<string, unknown>): string {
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

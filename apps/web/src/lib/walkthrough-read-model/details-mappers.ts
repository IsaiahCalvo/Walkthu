import {
  cleanMeetingDocumentJson,
  cleanMeetingSections,
} from "./meeting-normalizers";
import { getAiOutputFreshness } from "../ai-job-lifecycle";
import type { SignedStorageUrl } from "./storage-urls";
import type {
  ActionItemRecord,
  AiGeneratedOutputMetadata,
  AnnotationRecord,
  AudioRangeRecord,
  AudioRecordingRecord,
  MediaRecord,
  NodeRecord,
  NoteRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
} from "./types";

export type RawNode = {
  id: string;
  floor_id: string;
  node_type_id: string | null;
  title: string;
  page_index: number | null;
  x_pct: number | null;
  y_pct: number | null;
  updated_at: string;
  created_at?: string;
  created_during_recording_id: string | null;
};

export type RawMedia = {
  id: string;
  kind: string;
  node_id: string | null;
  captured_at_ms: number;
  storage_path: string;
  created_during_recording_id: string | null;
  updated_at?: string;
};

export type RawNote = {
  id: string;
  node_id: string | null;
  floor_id: string | null;
  walkthrough_id: string;
  input_kind: string;
  text: string | null;
  version?: number | null;
  updated_at: string;
  created_during_recording_id: string | null;
};

export type RawRange = {
  id: string;
  recording_id: string;
  node_id: string | null;
  start_ms: number | string;
  end_ms: number | string | null;
  duration_ms: number | string | null;
};

export type RawTranscriptInsight = {
  id: string;
  recording_id: string | null;
  transcript_id: string | null;
  provider: string;
  model: string | null;
  summary: string;
  talking_points: unknown;
  sections: unknown;
  next_steps: unknown;
  document_json: unknown;
  created_at: string;
  updated_at?: string;
  generation_job_id?: string | null;
  source_transcript_id?: string | null;
  source_transcript_revision?: number | string | null;
  source_hash?: string | null;
  provider_profile?: string | null;
  is_current?: boolean | null;
  stale_at?: string | null;
  superseded_at?: string | null;
};

export type RawAnnotation = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  page_index: number;
  kind: string;
  stroke: unknown;
  version: number;
  updated_at: string;
  created_at?: string | null;
  owner_id?: string | null;
};

export function recordingStartedAtMap(
  audioRecordings: AudioRecordingRecord[] | null,
) {
  return new Map(
    (audioRecordings ?? []).map((recording) => [
      recording.id,
      recording.started_at,
    ]),
  );
}

export function mapNodes(
  rows: RawNode[] | null,
  recordingStartedAtById: Map<string, string>,
): NodeRecord[] {
  return (rows ?? []).map((row) => ({
    id: row.id,
    floor_id: row.floor_id,
    nodeTypeId: row.node_type_id ?? null,
    title: row.title,
    pageIndex: normalizeNodePageIndex(row.page_index),
    xPct: normalizeNodePercentage(row.x_pct),
    yPct: normalizeNodePercentage(row.y_pct),
    updated_at: row.updated_at,
    created_during_recording_id: row.created_during_recording_id,
    createdDuringRecordingStartedAt: row.created_during_recording_id
      ? recordingStartedAtById.get(row.created_during_recording_id) ?? null
      : null,
  }));
}

function normalizeNodePageIndex(value: number | null): number {
  const numeric = Number(value ?? 0);
  return Number.isInteger(numeric) && numeric >= 0 ? numeric : 0;
}

function normalizeNodePercentage(value: number | null): number {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(1, numeric));
}

export async function mapMedia(
  rows: RawMedia[] | null,
  recordingStartedAtById: Map<string, string>,
  signedMediaUrl: (storagePath: string) => Promise<SignedMediaResult>,
): Promise<MediaRecord[]> {
  return Promise.all(
    (rows ?? []).map(async (m) => {
      const signed = normalizeSignedMediaResult(
        await signedMediaUrl(m.storage_path),
      );
      return {
        id: m.id,
        kind: m.kind as MediaRecord["kind"],
        node_id: m.node_id,
        captured_at_ms: m.captured_at_ms,
        storage_path: m.storage_path,
        ...(m.updated_at ? { updated_at: m.updated_at } : {}),
        created_during_recording_id: m.created_during_recording_id,
        createdDuringRecordingStartedAt: m.created_during_recording_id
          ? recordingStartedAtById.get(m.created_during_recording_id) ?? null
          : null,
        signedUrl: signed.signedUrl,
        signedUrlExpiresAt: signed.signedUrlExpiresAt,
      };
    }),
  );
}

export type SignedMediaResult = string | null | SignedStorageUrl;

export function normalizeSignedMediaResult(
  result: SignedMediaResult,
): SignedStorageUrl {
  if (result && typeof result === "object" && "signedUrl" in result) {
    return result;
  }
  return { signedUrl: result, signedUrlExpiresAt: null };
}

export function partitionMedia(allMedia: MediaRecord[]) {
  const nodeMedia: Record<string, MediaRecord[]> = {};
  const nodeAudio: Record<string, MediaRecord[]> = {};
  const globalMedia: MediaRecord[] = [];

  for (const media of allMedia) {
    if (!media.node_id) {
      if (media.kind !== "audio") globalMedia.push(media);
      continue;
    }
    if (media.kind === "audio") {
      (nodeAudio[media.node_id] ??= []).push(media);
    } else {
      (nodeMedia[media.node_id] ??= []).push(media);
    }
  }

  return { nodeMedia, nodeAudio, globalMedia };
}

export function mapNotes(
  rows: RawNote[] | null,
  recordingStartedAtById: Map<string, string>,
): NoteRecord[] {
  return (rows ?? []).map((note) => ({
    id: note.id,
    node_id: note.node_id,
    floor_id: note.floor_id,
    walkthrough_id: note.walkthrough_id,
    input_kind: note.input_kind,
    text: note.text,
    ...(typeof note.version === "number" ? { version: note.version } : {}),
    updated_at: note.updated_at,
    created_during_recording_id: note.created_during_recording_id,
    createdDuringRecordingStartedAt: note.created_during_recording_id
      ? recordingStartedAtById.get(note.created_during_recording_id) ?? null
      : null,
  }));
}

export function partitionNotes(allNotes: NoteRecord[]) {
  const nodeNotes: Record<string, NoteRecord> = {};
  let walkthroughNotes: NoteRecord | null = null;

  for (const note of allNotes) {
    if (note.node_id) {
      const existing = nodeNotes[note.node_id];
      if (!existing || note.updated_at > existing.updated_at) {
        nodeNotes[note.node_id] = note;
      }
    } else if (!note.floor_id) {
      if (!walkthroughNotes || note.updated_at > walkthroughNotes.updated_at) {
        walkthroughNotes = note;
      }
    }
  }

  return { nodeNotes, walkthroughNotes };
}

export function mapAudioRecordings(rows: AudioRecordingRecord[] | null) {
  return (rows ?? []).map((recording) => ({
    ...recording,
    paused_at: recording.paused_at ?? null,
    paused_duration_ms:
      recording.paused_duration_ms === null ||
      recording.paused_duration_ms === undefined
        ? 0
        : Number(recording.paused_duration_ms),
  }));
}

export function mapAudioRanges(rows: RawRange[] | null): AudioRangeRecord[] {
  return (rows ?? [])
    .filter((range): range is RawRange & { node_id: string } => range.node_id !== null)
    .map((range) => ({
      id: range.id,
      recording_id: range.recording_id,
      node_id: range.node_id,
      start_ms: Number(range.start_ms),
      end_ms: range.end_ms === null ? null : Number(range.end_ms),
      duration_ms: range.duration_ms === null ? null : Number(range.duration_ms),
    }));
}

export function mapTranscriptCues(rows: TranscriptCueRecord[] | null) {
  return (rows ?? []).map((cue) => {
    const speaker = typeof cue.speaker === "string" ? cue.speaker.trim() : "";
    const { speaker: _rawSpeaker, ...rest } = cue;
    return {
      ...rest,
      start_ms: Number(cue.start_ms),
      end_ms: Number(cue.end_ms),
      cue_index: Number(cue.cue_index),
      ...(speaker ? { speaker } : {}),
    };
  });
}

export function mapTranscriptInsights(
  rows: RawTranscriptInsight[] | null,
): TranscriptInsightRecord[] {
  return (rows ?? []).map((insight) => ({
    id: insight.id,
    recording_id: insight.recording_id,
    transcript_id: insight.transcript_id,
    provider:
      insight.provider === "offline" || insight.provider === "cloud"
        ? insight.provider
        : "fallback",
    model: insight.model,
    summary: insight.summary,
    talking_points: Array.isArray(insight.talking_points)
      ? insight.talking_points.filter((item): item is string => typeof item === "string")
      : [],
    sections: cleanMeetingSections(insight.sections),
    next_steps: Array.isArray(insight.next_steps)
      ? insight.next_steps.filter((item): item is string => typeof item === "string")
      : [],
    document_json: cleanMeetingDocumentJson(insight.document_json),
    created_at: insight.created_at,
    ...(typeof insight.updated_at === "string" && insight.updated_at
      ? { updated_at: insight.updated_at }
      : {}),
    ai: {
      ...mapAiGeneratedOutputMetadata({
        generation_job_id: insight.generation_job_id ?? null,
        provider: insight.provider,
        model: insight.model,
        provider_profile: insight.provider_profile ?? null,
        source_table: "transcripts",
        source_id: insight.source_transcript_id ?? insight.transcript_id,
        source_hash: insight.source_hash ?? null,
        source_revision:
          insight.source_transcript_revision === null ||
          insight.source_transcript_revision === undefined
            ? null
            : String(insight.source_transcript_revision),
        source_updated_at: null,
        revision: null,
        is_current: insight.is_current ?? true,
        stale_at: insight.stale_at ?? null,
        superseded_at: insight.superseded_at ?? null,
        edited_at: null,
        edit_source: null,
      }),
      sourceTranscriptId: insight.source_transcript_id ?? insight.transcript_id,
      sourceTranscriptRevision:
        insight.source_transcript_revision === null ||
        insight.source_transcript_revision === undefined
          ? null
          : Number(insight.source_transcript_revision),
    },
  }));
}

export type RawAiGeneratedOutputMetadata = {
  generation_job_id?: string | null;
  provider?: string | null;
  model?: string | null;
  provider_profile?: string | null;
  source_table?: string | null;
  source_id?: string | null;
  source_hash?: string | null;
  source_revision?: string | number | null;
  source_updated_at?: string | null;
  revision?: number | string | null;
  is_current?: boolean | null;
  stale_at?: string | null;
  superseded_at?: string | null;
  edited_at?: string | null;
  edit_source?: string | null;
};

export function mapAiGeneratedOutputMetadata(
  row: RawAiGeneratedOutputMetadata,
): AiGeneratedOutputMetadata {
  const freshnessStaleAt =
    row.stale_at ?? (row.is_current === false ? "not_current" : null);
  const sourceRevision =
    row.source_revision === null || row.source_revision === undefined
      ? null
      : String(row.source_revision);

  return {
    generationJobId: row.generation_job_id ?? null,
    provider: row.provider ?? null,
    model: row.model ?? null,
    providerProfile: row.provider_profile ?? null,
    source: {
      table: row.source_table ?? null,
      id: row.source_id ?? null,
      hash: row.source_hash ?? null,
      revision: sourceRevision,
      updatedAt: row.source_updated_at ?? null,
    },
    revision:
      row.revision === null || row.revision === undefined
        ? null
        : Number(row.revision),
    isCurrent: row.is_current ?? true,
    staleAt: row.stale_at ?? null,
    supersededAt: row.superseded_at ?? null,
    editedAt: row.edited_at ?? null,
    editSource: parseEditSource(row.edit_source),
    freshness: getAiOutputFreshness({
      output: {
        generationJobId: row.generation_job_id ?? null,
        sourceHash: row.source_hash ?? null,
        sourceRevision,
        sourceUpdatedAt: row.source_updated_at ?? null,
        providerProfile: row.provider_profile ?? null,
        staleAt: freshnessStaleAt,
        supersededAt: row.superseded_at ?? null,
      },
    }),
  };
}

function parseEditSource(
  value: string | null | undefined,
): AiGeneratedOutputMetadata["editSource"] {
  if (value === "user" || value === "ai_generated" || value === "system") {
    return value;
  }
  return null;
}

export function mapActionItems(rows: ActionItemRecord[] | null) {
  return rows ?? [];
}

export function mapAnnotationsByPage(
  rows: RawAnnotation[] | null,
): Record<string, AnnotationRecord[]> {
  const annotationsByPage: Record<string, AnnotationRecord[]> = {};

  for (const row of rows ?? []) {
    if (row.kind !== "pen" && row.kind !== "highlighter") continue;
    const stroke = row.stroke as AnnotationRecord["stroke"] | null;
    if (!stroke || !Array.isArray(stroke.points)) continue;
    const record: AnnotationRecord = {
      id: row.id,
      walkthrough_id: row.walkthrough_id,
      floor_id: row.floor_id,
      pageIndex: row.page_index,
      kind: row.kind,
      stroke,
      revision: row.version,
      updated_at: row.updated_at,
      ...(row.owner_id ? { authorId: row.owner_id } : {}),
      ...(row.created_at ? { createdAt: row.created_at } : {}),
    };
    const key = `${row.floor_id ?? "all"}:${row.page_index}`;
    (annotationsByPage[key] ??= []).push(record);
  }

  return annotationsByPage;
}

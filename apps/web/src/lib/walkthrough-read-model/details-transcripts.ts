import { createStorageBlobReader, downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";
import { readCuePages } from "../transcript-cue-pages";
import { pgrErrorFields } from "./errors";
import {
  mapActionItems,
  mapAiGeneratedOutputMetadata,
  mapTranscriptCues,
  mapTranscriptInsights,
  type RawAiGeneratedOutputMetadata,
  type RawTranscriptInsight,
} from "./details-mappers";
import type {
  ActionItemRecord,
  TranscriptCueRecord,
  TranscriptInsightRecord,
  TranscriptRecord,
} from "./types";

type QueryResult<T> = { data: T | null; error: unknown };

type QueryBuilder<T> = PromiseLike<QueryResult<T>> & {
  in(column: string, values: string[]): QueryBuilder<T>;
  eq(column: string, value: string): QueryBuilder<T>;
  is(column: string, value: null): QueryBuilder<T>;
  maybeSingle(): Promise<QueryResult<T>>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  range(start: number, end: number): QueryBuilder<T>;
};

type TableBuilder<T> = {
  select(columns: string): QueryBuilder<T>;
};

type StorageBucket = {
  createSignedUrl?(
    path: string,
    expiresIn: number,
  ): Promise<{ data: { signedUrl?: string } | null; error: unknown }>;
  createSignedUrls?(
    paths: string[],
    expiresIn: number,
  ): Promise<{
    data: { path: string | null; signedUrl?: string | null; error?: string | null }[] | null;
    error: unknown;
  }>;
  download(path: string): Promise<{ data: Blob | null; error: unknown }>;
};

type SupabaseClient = {
  from<T = unknown>(table: string): TableBuilder<T>;
  storage: {
    from(bucket: string): StorageBucket;
  };
};

export const TRANSCRIPT_METADATA_SELECT = [
  "id",
  "recording_id",
  "kind",
  "storage_path",
  "created_at",
  "generation_job_id",
  "provider",
  "model",
  "provider_profile",
  "source_table",
  "source_id",
  "source_hash",
  "source_revision",
  "source_updated_at",
  "revision",
  "is_current",
  "stale_at",
  "superseded_at",
  "edited_at",
  "edit_source",
].join(",");

export type RawTranscriptRow = TranscriptRecord & RawAiGeneratedOutputMetadata;

export const TRANSCRIPT_INSIGHT_DETAIL_SELECT =
  "id,recording_id,transcript_id,provider,model,summary,talking_points,sections,next_steps,document_json,created_at,updated_at,generation_job_id,source_transcript_id,source_transcript_revision,source_hash,provider_profile,is_current,stale_at,superseded_at";

export type TranscriptRecordingContext = {
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
};

export async function loadTranscriptTexts(
  supabase: unknown,
  transcriptRows: TranscriptRecord[],
) {
  const db = supabase as SupabaseClient;
  const readBlob = createStorageBlobReader({
    bucket: db.storage.from("walkthrough-assets"),
    storagePaths: transcriptRows.map((transcript) => transcript.storage_path),
  });
  return Promise.all(
    transcriptRows.map(async (transcript) => {
      const { data: blob, error: transcriptDownloadErr } =
        await readBlob(transcript.storage_path);
      if (transcriptDownloadErr || !blob) {
        return { ...transcript, text: null };
      }
      return { ...transcript, text: await blob.text() };
    }),
  );
}

export function loadTranscriptMetadata(transcriptRows: RawTranscriptRow[]): TranscriptRecord[] {
  return mapTranscriptRows(transcriptRows).map((transcript) => ({
    ...transcript,
    text: undefined,
  }));
}

export function mapTranscriptRows(
  transcriptRows: RawTranscriptRow[] | null,
): TranscriptRecord[] {
  return (transcriptRows ?? []).map((transcript) => ({
    id: transcript.id,
    recording_id: transcript.recording_id,
    kind: transcript.kind,
    storage_path: transcript.storage_path,
    text: transcript.text,
    created_at: transcript.created_at,
    ai: mapAiGeneratedOutputMetadata(transcript),
  }));
}

export async function loadTranscriptTextForWalkthrough({
  supabase,
  walkthroughId,
  transcriptId,
}: {
  supabase: unknown;
  walkthroughId: string;
  transcriptId: string;
}): Promise<(TranscriptRecord & { text: string }) | null> {
  const db = supabase as SupabaseClient;
  const { data: transcript, error: transcriptErr } = await db
    .from<RawTranscriptRow>("transcripts")
    .select(TRANSCRIPT_METADATA_SELECT)
    .eq("id", transcriptId)
    .eq("walkthrough_id", walkthroughId)
    .is("deleted_at", null)
    .maybeSingle();

  if (transcriptErr || !transcript) {
    console.error("[transcriptText:lookup]", {
      walkthroughId,
      transcriptId,
      ...pgrErrorFields(transcriptErr),
    });
    return null;
  }

  const { data: blob, error: downloadErr } = await downloadStorageBlobViaR2({
    bucket: db.storage.from("walkthrough-assets"),
    storagePath: transcript.storage_path,
  });

  if (downloadErr || !blob) {
    console.error("[transcriptText:download]", {
      walkthroughId,
      transcriptId,
      ...pgrErrorFields(downloadErr),
    });
    return null;
  }

  const [mapped] = mapTranscriptRows([transcript]);
  return { ...mapped, text: await blob.text() };
}

export const TRANSCRIPT_CUE_SELECT_WITHOUT_SPEAKER =
  "id,recording_id,transcript_id,cue_index,start_ms,end_ms,text";
/** Includes each cue's speaker label (#538). */
export const TRANSCRIPT_CUE_SELECT = `${TRANSCRIPT_CUE_SELECT_WITHOUT_SPEAKER},speaker`;
const UNDEFINED_COLUMN = "42703";

export async function loadTranscriptCues({
  supabase,
  walkthroughId,
  transcriptIds,
}: {
  supabase: unknown;
  walkthroughId: string;
  transcriptIds: string[];
}): Promise<TranscriptCueRecord[]> {
  if (transcriptIds.length === 0) return [];

  const db = supabase as SupabaseClient;
  const readCues = (columns: string) => readCuePages<TranscriptCueRecord>((start, end) =>
    db
      .from<TranscriptCueRecord[]>("transcript_cues")
      .select(columns)
      .in("transcript_id", transcriptIds)
      .is("deleted_at", null)
      .order("cue_index", { ascending: true })
      .order("id", { ascending: true })
      .range(start, end));
  let { data: cueRows, error: cuesErr } = await readCues(TRANSCRIPT_CUE_SELECT);
  if ((cuesErr as { code?: unknown } | null)?.code === UNDEFINED_COLUMN) {
    // The speaker column ships through Survey's database deploy, which can
    // land after this code. Until then, read the cues without labels.
    ({ data: cueRows, error: cuesErr } = await readCues(TRANSCRIPT_CUE_SELECT_WITHOUT_SPEAKER));
  }

  if (cuesErr) {
    console.error("[getWalkthroughDetails:transcriptCues]", {
      walkthroughId,
      ...pgrErrorFields(cuesErr),
    });
  }

  return mapTranscriptCues(cueRows);
}

export function buildTranscriptInsights(
  rows: RawTranscriptInsight[] | null,
): TranscriptInsightRecord[] {
  return mapTranscriptInsights(rows);
}

export async function loadTranscriptRecordingContext({
  supabase,
  walkthroughId,
  recordingId,
}: {
  supabase: unknown;
  walkthroughId: string;
  recordingId: string;
}): Promise<TranscriptRecordingContext> {
  const db = supabase as SupabaseClient;
  const { data: transcriptRows, error: transcriptsErr } = await db
    .from<RawTranscriptRow[]>("transcripts")
    .select(TRANSCRIPT_METADATA_SELECT)
    .eq("walkthrough_id", walkthroughId)
    .eq("recording_id", recordingId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (transcriptsErr) {
    console.error("[recordingTranscriptContext:transcripts]", {
      walkthroughId,
      recordingId,
      ...pgrErrorFields(transcriptsErr),
    });
  }

  const transcripts = loadTranscriptMetadata(transcriptRows ?? []);
  const transcriptIds = transcripts.map((transcript) => transcript.id);

  const [transcriptCues, insightsResult, actionItemsResult] = await Promise.all([
    loadTranscriptCues({
      supabase,
      walkthroughId,
      transcriptIds,
    }),
    db
      .from<RawTranscriptInsight[]>("transcript_insights")
      .select(TRANSCRIPT_INSIGHT_DETAIL_SELECT)
      .eq("walkthrough_id", walkthroughId)
      .eq("recording_id", recordingId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    transcriptIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : db
          .from<ActionItemRecord[]>("action_items")
          .select("id,transcript_id,title,status,created_at")
          .eq("walkthrough_id", walkthroughId)
          .in("transcript_id", transcriptIds)
          .is("deleted_at", null)
          .order("created_at", { ascending: false }),
  ]);

  if (insightsResult.error) {
    console.error("[recordingTranscriptContext:transcriptInsights]", {
      walkthroughId,
      recordingId,
      ...pgrErrorFields(insightsResult.error),
    });
  }
  if (actionItemsResult.error) {
    console.error("[recordingTranscriptContext:actionItems]", {
      walkthroughId,
      recordingId,
      ...pgrErrorFields(actionItemsResult.error),
    });
  }

  return {
    transcripts,
    transcriptCues,
    transcriptInsights: buildTranscriptInsights(insightsResult.data),
    actionItems: mapActionItems(actionItemsResult.data),
  };
}

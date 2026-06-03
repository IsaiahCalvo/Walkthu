import "server-only";

import { createHash } from "node:crypto";
import {
  buildEvenTranscriptCues,
  cleanTranscriptText,
  type MeetingIntelligence,
} from "@walkthrough/shared";
import {
  completeAiJobAttempt,
  failAiJobAttempt,
  type AiJobRecord,
} from "@/lib/ai-job-repository";
import {
  assertPaidAiTextUsageAllowed,
  isCloudAiEnabled,
  type PaidAiGuardSupabase,
} from "@/lib/paid-ai-guard";
import { recordBillingUsageEvent } from "@/lib/billing-usage-events";
import { enqueueAndRunMeetingNotesJob } from "@/lib/meeting-notes-job-worker";
import { verifyCloudAudioDuration } from "@/lib/audio-duration-verification";

export type TranscriptionMode = "auto" | "offline" | "cloud";

export type TranscriptionJobRecording = {
  id: string;
  storage_path: string | null;
  duration_ms: number | null;
};

export type ExecuteTranscriptionJobInput = {
  supabase: TranscriptionJobSupabase;
  job: AiJobRecord;
  attemptId: string;
  ownerId: string;
  walkthroughId: string;
  recording: TranscriptionJobRecording;
  effectiveMode: TranscriptionMode;
  estimatedSeconds: number;
  autoCloudUnavailableReason?: string | null;
};

export type TranscriptionJobExecutionResult =
  | {
      ok: true;
      rawTranscriptId: string;
      cleanedTranscriptId: string;
      rawText: string;
      cleanedText: string;
      actionItems: Array<{
        id: string;
        title: string;
        status: "open";
        createdAt: string;
      }>;
      actionItemCount: number;
      insight?: MeetingIntelligence;
      insightProvider?: "offline" | "cloud" | "fallback";
      insightModel?: string | null;
      transcriptionProvider: "offline" | "cloud";
      transcriptionProviderName?: string | null;
      transcriptionModel: string;
      transcriptionRequestId?: string | null;
      transcriptionComparison?: TranscriptionProviderComparisonResult | null;
      aiJobId: string;
      aiJobStatus: "succeeded";
      meetingNotesJobId: string | null;
      meetingNotesStatus:
        | "queued"
        | "running"
        | "retrying"
        | "succeeded"
        | "failed"
        | "canceled"
        | "superseded"
        | null;
      meetingNotesError?: string;
    }
  | { ok: false; reason: string };

export type ExecuteTranscriptionJobDependencies = {
  transcribeAudio?: (input: {
    supabase: TranscriptionJobSupabase;
    recordingId: string;
    storagePath: string | null;
    mode: TranscriptionMode;
    expectedDurationMs: number | null;
  }) => Promise<
    | {
        ok: true;
        text: string;
        provider: "offline" | "cloud";
        model: string;
        providerName?: string | null;
        requestId?: string | null;
        comparison?: TranscriptionProviderComparison | null;
      }
    | { ok: false; reason: string }
  >;
  generateMeetingIntelligence?: (input: {
    transcript: string;
    mode: TranscriptionMode;
  }) => Promise<{
    provider: "offline" | "cloud" | "fallback";
    model: string | null;
    insight: MeetingIntelligence;
    rawOutput: unknown;
  }>;
  now?: () => Date;
};

type TranscriptionProviderComparison = {
  providerName: string;
  model: string;
  text: string;
  requestId?: string | null;
};

type TranscriptionProviderComparisonResult = Omit<
  TranscriptionProviderComparison,
  "text"
> & {
  storagePath: string;
  textLength: number;
};

export async function executeTranscriptionJob(
  input: ExecuteTranscriptionJobInput,
  dependencies: ExecuteTranscriptionJobDependencies = {},
): Promise<TranscriptionJobExecutionResult> {
  const transcribeAudio = dependencies.transcribeAudio ?? transcribeAudioWithStorage;
  const transcription = await transcribeAudio({
    supabase: input.supabase,
    recordingId: input.recording.id,
    storagePath: input.recording.storage_path,
    mode: input.effectiveMode,
    expectedDurationMs: input.recording.duration_ms,
  });
  if (!transcription.ok) {
    return failJob(input, {
      reason: input.autoCloudUnavailableReason ?? transcription.reason,
      errorCode: input.autoCloudUnavailableReason ? "quota_exceeded" : "unknown",
    });
  }

  const rawText = transcription.text;
  const cleanedText = cleanTranscriptText(rawText);
  const now = (dependencies.now ?? (() => new Date()))().toISOString();
  const output = buildTranscriptionJobOutputIdentity({
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    recordingId: input.recording.id,
    jobId: input.job.id,
  });

  const oldTranscriptResult = (await input.supabase
    .from("transcripts")
    .select("id")
    .eq("recording_id", input.recording.id)
    .eq("owner_id", input.ownerId)
    .is("deleted_at", null)) as TranscriptionJobQueryResult<Array<{ id: string }>>;
  const oldTranscriptIds = (oldTranscriptResult.data ?? []).map((row) => row.id);
  if (oldTranscriptIds.length > 0) {
    await input.supabase
      .from("action_items")
      .update({ deleted_at: now })
      .in("transcript_id", oldTranscriptIds)
      .eq("owner_id", input.ownerId);
    await input.supabase
      .from("transcript_cues")
      .update({ deleted_at: now })
      .in("transcript_id", oldTranscriptIds)
      .eq("owner_id", input.ownerId);
    await input.supabase
      .from("transcripts")
      .update({ deleted_at: now })
      .in("id", oldTranscriptIds)
      .eq("owner_id", input.ownerId);
  }
  await input.supabase
    .from("transcript_insights")
    .update({ is_current: false, stale_at: now })
    .eq("recording_id", input.recording.id)
    .eq("owner_id", input.ownerId)
    .is("deleted_at", null)
    .is("stale_at", null);

  const rawUpload = await input.supabase.storage
    .from("walkthrough-assets")
    .upload(
      output.rawPath,
      new Blob([rawText], { type: "text/plain;charset=utf-8" }),
      {
        contentType: "text/plain;charset=utf-8",
        upsert: true,
      },
    );
  if (rawUpload.error) {
    return failJob(input, {
      reason: rawUpload.error.message,
      errorCode: "storage_write_failed",
    });
  }

  const cleanedUpload = await input.supabase.storage
    .from("walkthrough-assets")
    .upload(
      output.cleanedPath,
      new Blob([cleanedText], { type: "text/plain;charset=utf-8" }),
      {
        contentType: "text/plain;charset=utf-8",
        upsert: true,
      },
    );
  if (cleanedUpload.error) {
    await input.supabase.storage.from("walkthrough-assets").remove([output.rawPath]);
    return failJob(input, {
      reason: cleanedUpload.error.message,
      errorCode: "storage_write_failed",
    });
  }

  const comparison = transcription.comparison ?? null;
  const comparisonOutput = comparison
    ? buildTranscriptionComparisonOutput({
        output,
        comparison,
      })
    : null;
  if (comparisonOutput && comparison) {
    const comparisonUpload = await input.supabase.storage
      .from("walkthrough-assets")
      .upload(
        comparisonOutput.storagePath,
        new Blob([comparison.text], {
          type: "text/plain;charset=utf-8",
        }),
        {
          contentType: "text/plain;charset=utf-8",
          upsert: true,
        },
      );
    if (comparisonUpload.error) {
      await input.supabase.storage
        .from("walkthrough-assets")
        .remove([output.rawPath, output.cleanedPath]);
      return failJob(input, {
        reason: comparisonUpload.error.message,
        errorCode: "storage_write_failed",
      });
    }
  }

  const transcriptOutputMetadata = {
    generation_job_id: input.job.id,
    provider: transcription.providerName ?? transcription.provider,
    model: transcription.model,
    provider_profile: input.effectiveMode,
    source_table: "audio_recordings",
    source_id: input.recording.id,
    source_hash: input.job.source.hash,
    source_revision: input.job.source.revision,
    source_updated_at: input.job.source.updatedAt,
    revision: 1,
    is_current: true,
    stale_at: null,
    superseded_at: null,
    edited_at: null,
    edit_source: null,
  };

  const { error: transcriptErr } = await input.supabase.from("transcripts").upsert(
    [
      {
        id: output.rawTranscriptId,
        owner_id: input.ownerId,
        walkthrough_id: input.walkthroughId,
        recording_id: input.recording.id,
        kind: "raw",
        storage_path: output.rawPath,
        ...transcriptOutputMetadata,
      },
      {
        id: output.cleanedTranscriptId,
        owner_id: input.ownerId,
        walkthrough_id: input.walkthroughId,
        recording_id: input.recording.id,
        kind: "cleaned",
        storage_path: output.cleanedPath,
        ...transcriptOutputMetadata,
      },
    ],
    { onConflict: "id" },
  );
  if (transcriptErr) {
    return failJob(input, { reason: transcriptErr.message, errorCode: "unknown" });
  }

  const rawCues = buildEvenTranscriptCues({
    text: rawText,
    durationMs: input.recording.duration_ms,
  });
  const cleanedCues = buildEvenTranscriptCues({
    text: cleanedText,
    durationMs: input.recording.duration_ms,
  });
  const cueRows = [
    ...rawCues.map((cue, index) => ({
      owner_id: input.ownerId,
      walkthrough_id: input.walkthroughId,
      recording_id: input.recording.id,
      transcript_id: output.rawTranscriptId,
      cue_index: index,
      start_ms: cue.startMs,
      end_ms: cue.endMs,
      text: cue.text,
    })),
    ...cleanedCues.map((cue, index) => ({
      owner_id: input.ownerId,
      walkthrough_id: input.walkthroughId,
      recording_id: input.recording.id,
      transcript_id: output.cleanedTranscriptId,
      cue_index: index,
      start_ms: cue.startMs,
      end_ms: cue.endMs,
      text: cue.text,
    })),
  ];
  if (cueRows.length > 0) {
    const { error: cueErr } = await input.supabase
      .from("transcript_cues")
      .insert(cueRows);
    if (cueErr) {
      return failJob(input, { reason: cueErr.message, errorCode: "unknown" });
    }
  }

  if (transcription.provider === "cloud") {
    const billing = await recordBillingUsageEvent({
      supabase: input.supabase,
      userId: input.ownerId,
      organizationId: input.job.organizationId,
      feature: "cloud_transcription",
      quantity: input.estimatedSeconds,
      unit: "seconds",
      sourceId: input.recording.id,
      sourceTable: "audio_recordings",
      aiJobId: input.job.id,
      providerName:
        transcription.providerName ?? input.job.provider.name ?? transcription.provider,
      providerModel: transcription.model,
      providerProfile: input.effectiveMode,
      providerRequestId: transcription.requestId ?? input.job.provider.requestId,
      metadata: {
        walkthroughId: input.walkthroughId,
        recordingId: input.recording.id,
        transcriptionModel: transcription.model,
        transcriptionProvider: transcription.provider,
        transcriptionProviderName: transcription.providerName ?? null,
      },
    });
    if (!billing.ok) {
      console.warn("[billing_usage_events] insert failed", billing.reason);
    }
  }

  const completedJob = await completeAiJobAttempt({
    supabase: input.supabase,
    job: input.job,
    attemptId: input.attemptId,
    ownerId: input.ownerId,
    result: {
      rawTranscriptId: output.rawTranscriptId,
      cleanedTranscriptId: output.cleanedTranscriptId,
      transcriptionProvider: transcription.provider,
      transcriptionProviderName: transcription.providerName ?? null,
      transcriptionModel: transcription.model,
      transcriptionRequestId: transcription.requestId ?? null,
      transcriptionComparison: comparisonOutput,
    },
    providerRequestId: transcription.requestId ?? input.job.provider.requestId,
  });
  if (!completedJob.ok) return completedJob;

  const meetingNotesGuard = await assertPaidAiTextUsageAllowed({
    supabase: input.supabase as unknown as PaidAiGuardSupabase,
    ownerId: input.ownerId,
    feature: "meeting_notes",
    mode: input.effectiveMode,
    requestedCharacters: cleanedText.length,
  });
  if (!meetingNotesGuard.ok) {
    return {
      ok: true,
      rawTranscriptId: output.rawTranscriptId,
      cleanedTranscriptId: output.cleanedTranscriptId,
      rawText,
      cleanedText,
      actionItems: [],
      actionItemCount: 0,
      transcriptionProvider: transcription.provider,
      transcriptionProviderName: transcription.providerName ?? null,
      transcriptionModel: transcription.model,
      transcriptionRequestId: transcription.requestId ?? null,
      transcriptionComparison: comparisonOutput,
      aiJobId: completedJob.job.id,
      aiJobStatus: "succeeded",
      meetingNotesJobId: null,
      meetingNotesStatus: "failed",
      meetingNotesError: meetingNotesGuard.reason,
    };
  }

  const meetingNotes = await enqueueAndRunMeetingNotesJob({
    supabase: input.supabase,
    ownerId: input.ownerId,
    organizationId: input.job.organizationId,
    walkthroughId: input.walkthroughId,
    recordingId: input.recording.id,
    transcriptId: output.cleanedTranscriptId,
    transcriptText: cleanedText,
    transcriptRevision: 1,
    providerProfile: input.effectiveMode,
    parentJobId: completedJob.job.id,
    workerId: `meeting-notes:${input.ownerId}:${input.job.id}`,
    dependencies: {
      generateMeetingIntelligence: dependencies.generateMeetingIntelligence,
      now: dependencies.now,
    },
  });
  const meetingExecution = meetingNotes.ok ? meetingNotes.execution : null;

  return {
    ok: true,
    rawTranscriptId: output.rawTranscriptId,
    cleanedTranscriptId: output.cleanedTranscriptId,
    rawText,
    cleanedText,
    actionItems: meetingExecution?.actionItems ?? [],
    actionItemCount: meetingExecution?.actionItemCount ?? 0,
    insight: meetingExecution?.insight,
    insightProvider: meetingExecution?.insightProvider,
    insightModel: meetingExecution?.insightModel,
    transcriptionProvider: transcription.provider,
    transcriptionProviderName: transcription.providerName ?? null,
    transcriptionModel: transcription.model,
    transcriptionRequestId: transcription.requestId ?? null,
    transcriptionComparison: comparisonOutput,
    aiJobId: completedJob.job.id,
    aiJobStatus: "succeeded",
    meetingNotesJobId: meetingNotes.ok ? meetingNotes.job.id : null,
	    meetingNotesStatus: meetingExecution
	      ? "succeeded"
	      : meetingNotes.ok
	        ? meetingNotes.job.status
	        : "failed",
	    meetingNotesError: meetingNotes.ok
	      ? meetingNotes.failureReason
	      : meetingNotes.reason,
	  };
}

export function buildTranscriptionJobOutputIdentity(input: {
  ownerId: string;
  walkthroughId: string;
  recordingId: string;
  jobId: string;
}) {
  const rawTranscriptId = stableUuid(`${input.jobId}:raw`);
  const cleanedTranscriptId = stableUuid(`${input.jobId}:cleaned`);
  const basePath = `${input.ownerId}/walkthroughs/${input.walkthroughId}/transcripts/${input.recordingId}/${input.jobId}`;

  return {
    rawTranscriptId,
    cleanedTranscriptId,
    rawPath: `${basePath}/${rawTranscriptId}-raw.txt`,
    cleanedPath: `${basePath}/${cleanedTranscriptId}-cleaned.txt`,
    comparisonBasePath: `${basePath}/provider-comparisons`,
  };
}

function buildTranscriptionComparisonOutput(input: {
  output: ReturnType<typeof buildTranscriptionJobOutputIdentity>;
  comparison: TranscriptionProviderComparison;
}): TranscriptionProviderComparisonResult {
  const providerName = safePathPart(input.comparison.providerName);
  const requestId = input.comparison.requestId
    ? safePathPart(input.comparison.requestId)
    : "no-request-id";
  return {
    providerName: input.comparison.providerName,
    model: input.comparison.model,
    requestId: input.comparison.requestId ?? null,
    storagePath: `${input.output.comparisonBasePath}/${providerName}-${requestId}.txt`,
    textLength: input.comparison.text.length,
  };
}

function safePathPart(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9._-]+/g, "-") || "unknown";
}

async function failJob(
  input: ExecuteTranscriptionJobInput,
  failure: { reason: string; errorCode: string },
): Promise<TranscriptionJobExecutionResult> {
  await failAiJobAttempt({
    supabase: input.supabase,
    job: input.job,
    attemptId: input.attemptId,
    ownerId: input.ownerId,
    errorCode: failure.errorCode,
    errorMessage: failure.reason,
  });
  return { ok: false, reason: failure.reason };
}

async function transcribeAudioWithStorage(input: {
  supabase: TranscriptionJobSupabase;
  recordingId: string;
  storagePath: string | null;
  mode: TranscriptionMode;
  expectedDurationMs: number | null;
}): Promise<
  | {
      ok: true;
      text: string;
      provider: "offline" | "cloud";
      model: string;
      providerName?: string | null;
      requestId?: string | null;
      comparison?: TranscriptionProviderComparison | null;
    }
  | { ok: false; reason: string }
> {
  if (!input.storagePath) {
    return { ok: false, reason: "Recording audio is still uploading." };
  }

  const { data: blob, error } = await input.supabase.storage
    .from("walkthrough-assets")
    .download(input.storagePath);
  if (error || !blob) {
    return { ok: false, reason: error?.message ?? "Could not read recording audio." };
  }

  let mode = input.mode;
  if (input.mode !== "offline" && isCloudAiEnabled(process.env)) {
    const duration = await verifyCloudAudioDuration({
      blob,
      storagePath: input.storagePath,
      expectedDurationMs: input.expectedDurationMs,
    });
    if (!duration.ok) {
      if (input.mode === "auto") {
        mode = "offline";
      } else {
        return duration;
      }
    }
  }

  const { transcribeAudioBlob } = await import("@/lib/audio-transcription-server");
  return transcribeAudioBlob({
    recordingId: input.recordingId,
    storagePath: input.storagePath,
    blob,
    mode,
  });
}

function stableUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, "0");

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(18, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

export type TranscriptionJobSupabase = {
  from: (table: string) => TranscriptionJobTableBuilder;
  storage: {
    from: (bucket: string) => TranscriptionJobStorageBucket;
  };
  rpc?: (functionName: string, args: Record<string, unknown>) => unknown;
};

type TranscriptionJobError = {
  message: string;
};

type TranscriptionJobQueryResult<TData = unknown> = {
  data: TData | null;
  error: TranscriptionJobError | null;
};

type TranscriptionJobTableBuilder = {
  select: (columns: string) => TranscriptionJobQueryBuilder;
  insert: (row: unknown) => TranscriptionJobQueryBuilder;
  upsert: (
    row: unknown,
    options?: Record<string, unknown>,
  ) => TranscriptionJobQueryBuilder;
  update: (row: Record<string, unknown>) => TranscriptionJobQueryBuilder;
};

type TranscriptionJobQueryBuilder<TData = unknown> =
  PromiseLike<TranscriptionJobQueryResult<TData>> & {
    select: (columns: string) => TranscriptionJobQueryBuilder<TData>;
    eq: (column: string, value: unknown) => TranscriptionJobQueryBuilder<TData>;
    neq: (column: string, value: unknown) => TranscriptionJobQueryBuilder<TData>;
    in: (column: string, values: unknown[]) => TranscriptionJobQueryBuilder<TData>;
    is: (column: string, value: unknown) => TranscriptionJobQueryBuilder<TData>;
    maybeSingle: () => Promise<TranscriptionJobQueryResult<TData>>;
  };

type TranscriptionJobStorageBucket = {
  download: (path: string) => Promise<{
    data: Blob | null;
    error: TranscriptionJobError | null;
  }>;
  upload: (
    path: string,
    body: Blob,
    options: Record<string, unknown>,
  ) => Promise<{ error: TranscriptionJobError | null }>;
  remove: (paths: string[]) => Promise<{ error: TranscriptionJobError | null }>;
};

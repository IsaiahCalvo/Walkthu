import "server-only";

import { createHash } from "node:crypto";
import {
  buildEvenTranscriptCues,
  cleanTranscriptText,
  normalizeTranscriptCues,
  type MeetingIntelligence,
  type TranscriptCue,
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
import { hasOpenAiTranscriptionKey } from "@/lib/openai-transcription-provider";
import { applyTranscriptCleanup } from "@/lib/transcript-cleanup";
import { loadWalkWordHints } from "@/lib/transcription-word-hints";
import { loadEffectiveTranscriptCleanupRules } from "@/lib/transcript-cleanup-repository";
import { downloadStorageBlobViaR2 } from "@/lib/r2/r2-reads";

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
    walkthroughId: string;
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
        segments?: TranscriptCue[];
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
  // Reuse provider output already obtained on an earlier attempt that failed
  // during cleanup/storage/publish (#626), avoiding duplicate provider calls.
  const cachedTranscription = extractCachedTranscription(input.job.result);
  const transcription =
    cachedTranscription ??
    (await transcribeAudio({
      supabase: input.supabase,
      recordingId: input.recording.id,
      walkthroughId: input.walkthroughId,
      storagePath: input.recording.storage_path,
      mode: input.effectiveMode,
      expectedDurationMs: input.recording.duration_ms,
    }));
  if (!transcription.ok) {
    return failJob(input, {
      reason: input.autoCloudUnavailableReason ?? transcription.reason,
      errorCode: input.autoCloudUnavailableReason ? "quota_exceeded" : "unknown",
    });
  }

  const rawText = transcription.text;
  const effectiveRules = await loadEffectiveTranscriptCleanupRules({
    supabase: input.supabase as Parameters<
      typeof loadEffectiveTranscriptCleanupRules
    >[0]["supabase"],
    actorId: input.ownerId,
    organizationId: input.job.organizationId,
  });
  if (!effectiveRules.ok) {
    return failJob(input, {
      reason: effectiveRules.reason,
      errorCode: "correction_load_failed",
      cachedTranscription: transcription,
    });
  }
  let cleanup: ReturnType<typeof applyTranscriptCleanup>;
  try {
    cleanup = applyTranscriptCleanup({ text: rawText, rules: effectiveRules.rules });
  } catch {
    return failJob(input, {
      reason: "Transcript corrections are temporarily unavailable.",
      errorCode: "correction_load_failed",
      cachedTranscription: transcription,
    });
  }
  const cleanedText = cleanTranscriptText(cleanup.text);
  const output = buildTranscriptionJobOutputIdentity({
    ownerId: input.ownerId,
    walkthroughId: input.walkthroughId,
    recordingId: input.recording.id,
    jobId: input.job.id,
  });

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
      cachedTranscription: transcription,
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
      cachedTranscription: transcription,
    });
  }

  const comparison = transcription.comparison ?? null;
  let comparisonOutput = comparison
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
      console.warn("[transcription-comparison] evidence upload failed", {
        jobId: input.job.id,
        providerName: comparison.providerName,
        reason: comparisonUpload.error.message,
      });
      comparisonOutput = null;
    }
  }

  // Real line times when the engine gave them, so "what was said at this
  // Node" lines up with the walk. Otherwise lines are spread evenly.
  const timedCues = transcription.segments?.length
    ? normalizeTranscriptCues(transcription.segments)
    : [];
  const rawCues = timedCues.length
    ? timedCues
    : buildEvenTranscriptCues({ text: rawText, durationMs: input.recording.duration_ms });
  const cleanedCues = timedCues.length
    ? cleanTimedCues(timedCues, effectiveRules.rules)
    : buildEvenTranscriptCues({ text: cleanedText, durationMs: input.recording.duration_ms });
  const cueRows = [
    ...rawCues.map((cue, index) => ({
      transcriptId: output.rawTranscriptId,
      cueIndex: index,
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: cue.text,
      ...(cue.speaker ? { speaker: cue.speaker } : {}),
    })),
    ...cleanedCues.map((cue, index) => ({
      transcriptId: output.cleanedTranscriptId,
      cueIndex: index,
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: cue.text,
      ...(cue.speaker ? { speaker: cue.speaker } : {}),
    })),
  ];

  const publication = await publishTranscriptionOutputs(input, {
    rawTranscriptId: output.rawTranscriptId,
    cleanedTranscriptId: output.cleanedTranscriptId,
    rawStoragePath: output.rawPath,
    cleanedStoragePath: output.cleanedPath,
    provider: transcription.providerName ?? transcription.provider,
    model: transcription.model,
    cues: cueRows,
    cleanupApplications: cleanup.applications,
  });
  if (!publication.ok) {
    const uploadedPaths = [output.rawPath, output.cleanedPath];
    if (comparisonOutput) uploadedPaths.push(comparisonOutput.storagePath);
    await input.supabase.storage.from("walkthrough-assets").remove(uploadedPaths);
    console.warn("[ai-output-publication] transcription rejected", {
      jobId: input.job.id,
      reason: publication.reason,
    });
    return failJob(input, {
      reason: "Transcription could not be published. Try again.",
      errorCode: "unknown",
      cachedTranscription: transcription,
    });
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

async function publishTranscriptionOutputs(
  input: ExecuteTranscriptionJobInput,
  output: {
    rawTranscriptId: string;
    cleanedTranscriptId: string;
    rawStoragePath: string;
    cleanedStoragePath: string;
    provider: string;
    model: string;
    cues: Array<{
      transcriptId: string;
      cueIndex: number;
      startMs: number;
      endMs: number;
      text: string;
      speaker?: string;
    }>;
    cleanupApplications: ReturnType<
      typeof applyTranscriptCleanup
    >["applications"];
  },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const rpc = input.supabase.rpc?.(
    "publish_transcription_job_outputs_with_cleanup",
    {
      p_job_id: input.job.id,
      p_attempt_id: input.attemptId,
      p_actor_id: input.ownerId,
      p_walkthrough_id: input.walkthroughId,
      p_recording_id: input.recording.id,
      p_raw_transcript_id: output.rawTranscriptId,
      p_cleaned_transcript_id: output.cleanedTranscriptId,
      p_raw_storage_path: output.rawStoragePath,
      p_cleaned_storage_path: output.cleanedStoragePath,
      p_provider: output.provider,
      p_model: output.model,
      p_provider_profile: input.effectiveMode,
      p_cues: output.cues,
      p_cleanup_applications: output.cleanupApplications,
    },
  ) as TranscriptionJobRpcBuilder | undefined;
  if (!rpc) return { ok: false, reason: "Output publication is unavailable." };

  const { data, error } = await rpc;
  if (error || data !== true) {
    return {
      ok: false,
      reason: error?.message ?? "Output publication was rejected.",
    };
  }
  return { ok: true };
}

type SuccessfulTranscriptionOutput = {
  ok: true;
  text: string;
  provider: "offline" | "cloud";
  model: string;
  providerName?: string | null;
  requestId?: string | null;
  comparison?: TranscriptionProviderComparison | null;
  segments?: TranscriptCue[];
};

function extractCachedTranscription(
  result: Record<string, unknown> | null | undefined,
): SuccessfulTranscriptionOutput | null {
  const cached = result?.cachedTranscription;
  if (!cached || typeof cached !== "object" || Array.isArray(cached)) return null;
  const record = cached as Record<string, unknown>;
  if (
    typeof record.text !== "string" ||
    !record.text.trim() ||
    (record.provider !== "offline" && record.provider !== "cloud") ||
    typeof record.model !== "string"
  ) {
    return null;
  }
  return {
    ok: true,
    text: record.text,
    provider: record.provider,
    model: record.model,
    ...(typeof record.providerName === "string" || record.providerName === null
      ? { providerName: record.providerName }
      : {}),
    ...(typeof record.requestId === "string" || record.requestId === null
      ? { requestId: record.requestId }
      : {}),
    ...(Array.isArray(record.segments)
      ? { segments: normalizeTranscriptCues(record.segments as TranscriptCue[]) }
      : {}),
  };
}

async function failJob(
  input: ExecuteTranscriptionJobInput,
  failure: {
    reason: string;
    errorCode: string;
    cachedTranscription?: SuccessfulTranscriptionOutput;
  },
): Promise<TranscriptionJobExecutionResult> {
  const cached = failure.cachedTranscription
    ? {
        cachedTranscription: {
          text: failure.cachedTranscription.text,
          provider: failure.cachedTranscription.provider,
          model: failure.cachedTranscription.model,
          providerName: failure.cachedTranscription.providerName ?? null,
          requestId: failure.cachedTranscription.requestId ?? null,
          ...(failure.cachedTranscription.segments?.length
            ? { segments: failure.cachedTranscription.segments }
            : {}),
        },
      }
    : undefined;
  await failAiJobAttempt({
    supabase: input.supabase,
    job: input.job,
    attemptId: input.attemptId,
    ownerId: input.ownerId,
    errorCode: failure.errorCode,
    errorMessage: failure.reason,
    ...(cached ? { result: cached } : {}),
  });
  return { ok: false, reason: failure.reason };
}

/** Each timed line through the same word fixes and tidy-up as the whole text. */
function cleanTimedCues(
  cues: TranscriptCue[],
  rules: Parameters<typeof applyTranscriptCleanup>[0]["rules"],
): TranscriptCue[] {
  return cues
    .map((cue) => {
      let text = cue.text;
      try {
        text = applyTranscriptCleanup({ text, rules }).text;
      } catch {
        // The whole-text pass above already succeeded; keep the line as heard.
      }
      return { ...cue, text: cleanTranscriptText(text) };
    })
    .filter((cue) => cue.text.length > 0);
}

async function transcribeAudioWithStorage(input: {
  supabase: TranscriptionJobSupabase;
  recordingId: string;
  walkthroughId: string;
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
      segments?: TranscriptCue[];
    }
  | { ok: false; reason: string }
> {
  if (!input.storagePath) {
    return { ok: false, reason: "Recording audio is still uploading." };
  }

  const { data: blob, error } = await downloadStorageBlobViaR2({
    bucket: input.supabase.storage.from("walkthrough-assets"),
    storagePath: input.storagePath,
  });
  if (error || !blob) {
    const message =
      error && typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : null;
    return { ok: false, reason: message ?? "Could not read recording audio." };
  }

  let mode = input.mode;
  if (input.mode !== "offline" && isCloudAiEnabled(process.env)) {
    const duration = await verifyCloudAudioDuration({
      blob,
      storagePath: input.storagePath,
      expectedDurationMs: input.expectedDurationMs,
    });
    // Vercel has no ffprobe. OpenAI still bounds the cost without it: it
    // holds credit for the longest audio the file's size could hold, and
    // refuses files over 25 MB.
    const openAiBoundsCost =
      !duration.ok && duration.notConfigured && hasOpenAiTranscriptionKey(process.env);
    if (!duration.ok && !openAiBoundsCost) {
      if (input.mode === "auto") {
        mode = "offline";
      } else {
        return duration;
      }
    }
  }

  const hints = mode === "offline" ? [] : await loadWalkWordHints(input.supabase, input.walkthroughId);
  const { transcribeAudioBlob } = await import("@/lib/audio-transcription-server");
  return transcribeAudioBlob({
    recordingId: input.recordingId,
    storagePath: input.storagePath,
    blob,
    mode,
    durationMs: input.expectedDurationMs,
    hints,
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

type TranscriptionJobRpcBuilder = PromiseLike<{
  data: boolean | null;
  error: TranscriptionJobError | null;
}>;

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

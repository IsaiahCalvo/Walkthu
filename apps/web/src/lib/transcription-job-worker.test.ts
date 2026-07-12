import { describe, expect, it, vi } from "vitest";
import {
  buildTranscriptionJobOutputIdentity,
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "./transcription-job-worker";
import type { AiJobRecord } from "./ai-job-repository";

describe("buildTranscriptionJobOutputIdentity", () => {
  it("creates stable job-scoped transcript ids and storage paths", () => {
    const input = {
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      jobId: "job-1",
    };

    expect(buildTranscriptionJobOutputIdentity(input)).toEqual(
      buildTranscriptionJobOutputIdentity(input),
    );
    expect(buildTranscriptionJobOutputIdentity(input)).toMatchObject({
      rawPath: expect.stringContaining("/recording-1/job-1/"),
      cleanedPath: expect.stringContaining("/recording-1/job-1/"),
    });
    expect(buildTranscriptionJobOutputIdentity(input).rawTranscriptId).not.toBe(
      buildTranscriptionJobOutputIdentity(input).cleanedTranscriptId,
    );
  });
});

describe("executeTranscriptionJob", () => {
  it("writes transcript outputs and completes the claimed attempt", async () => {
    const supabase = createTranscriptionSupabaseMock({
      jobResult: makeJobRow({ status: "succeeded" }),
      attemptResult: makeAttempt({ status: "succeeded" }),
    });
    const result = await executeTranscriptionJob(
      {
        supabase,
        job: makeJob({ status: "running", attempts: 1 }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: {
          id: "recording-1",
          storage_path: "audio/source.webm",
          duration_ms: 30_000,
        },
        effectiveMode: "offline",
        estimatedSeconds: 30,
      },
      {
        now: () => new Date("2026-05-30T00:00:00Z"),
        transcribeAudio: vi.fn(async () => ({
          ok: true as const,
          text: "Follow up with Lisa. Confirm panel access.",
          provider: "offline" as const,
          model: "whisper-local",
        })),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "fallback" as const,
          model: null,
          rawOutput: null,
          insight: {
            summary: "Follow up with Lisa.",
            talkingPoints: ["Confirm panel access"],
            sections: [],
            actionItems: [
              {
                owner: "Isaiah",
                title: "Call Lisa",
                due: null,
                evidenceQuote: null,
              },
            ],
            nextSteps: ["Confirm access"],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

	    expect(result).toMatchObject({
	      ok: true,
	      transcriptionProvider: "offline",
	      aiJobId: "job-1",
	      aiJobStatus: "succeeded",
	      actionItemCount: 1,
	      meetingNotesStatus: "succeeded",
	    });
    expect(supabase.storageUploads.map((upload) => upload.path)).toEqual([
      expect.stringContaining("/recording-1/job-1/"),
      expect.stringContaining("/recording-1/job-1/"),
    ]);
    expect(supabase.upserts.transcripts?.[0]).toHaveLength(2);
	    expect(supabase.upserts.action_items?.[0]?.[0]).toMatchObject({
	      title: "Isaiah: Call Lisa",
	      transcript_id: buildTranscriptionJobOutputIdentity({
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        jobId: "job-1",
      }).cleanedTranscriptId,
    });
    expect(supabase.updates.ai_job_attempts?.[0]).toMatchObject({
      status: "succeeded",
      completed_at: expect.any(String),
    });
    expect(supabase.updates.ai_jobs?.[0]).toMatchObject({
      status: "succeeded",
      locked_at: null,
      locked_by: null,
    });
  });

  it("records cloud transcription billing with AI job idempotency metadata", async () => {
    const supabase = createTranscriptionSupabaseMock({
      jobResult: makeJobRow({ status: "succeeded" }),
      attemptResult: makeAttempt({ status: "succeeded" }),
    });

    const result = await executeTranscriptionJob(
      {
        supabase,
        job: makeJob({
          organizationId: "org-1",
          provider: {
            name: "deepgram",
            model: "nova",
            profile: "cloud",
            requestId: "provider-request-1",
          },
        }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: {
          id: "recording-1",
          storage_path: "audio/source.webm",
          duration_ms: 30_000,
        },
        effectiveMode: "cloud",
        estimatedSeconds: 30,
      },
      {
        transcribeAudio: vi.fn(async () => ({
          ok: true as const,
          text: "Confirm panel access.",
          provider: "cloud" as const,
          providerName: "assemblyai",
          model: "universal-2",
          requestId: "assembly-request-1",
        })),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: null,
          insight: {
            summary: "Confirm panel access.",
            talkingPoints: [],
            sections: [],
            actionItems: [],
            nextSteps: [],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(result).toMatchObject({
      ok: true,
      transcriptionProvider: "cloud",
      transcriptionProviderName: "assemblyai",
      transcriptionModel: "universal-2",
      transcriptionRequestId: "assembly-request-1",
    });
    expect(supabase.inserts.billing_usage_events?.[0]?.[0]).toMatchObject({
      owner_id: "owner-1",
      organization_id: "org-1",
      feature: "cloud_transcription",
      quantity: 30,
      unit: "seconds",
      source_id: "recording-1",
      source_table: "audio_recordings",
      ai_job_id: "job-1",
      provider_name: "assemblyai",
      provider_model: "universal-2",
      provider_profile: "cloud",
      provider_request_id: "assembly-request-1",
      metadata: {
        walkthroughId: "walk-1",
        recordingId: "recording-1",
        transcriptionModel: "universal-2",
        transcriptionProvider: "cloud",
        transcriptionProviderName: "assemblyai",
      },
    });
  });

  it("stores provider comparison evidence without replacing the canonical transcript", async () => {
    const supabase = createTranscriptionSupabaseMock({
      jobResult: makeJobRow({ status: "succeeded" }),
      attemptResult: makeAttempt({ status: "succeeded" }),
    });

    const result = await executeTranscriptionJob(
      {
        supabase,
        job: makeJob({
          provider: {
            name: "deepgram",
            model: "nova-3",
            profile: "cloud",
            requestId: null,
          },
        }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: {
          id: "recording-1",
          storage_path: "audio/source.webm",
          duration_ms: 30_000,
        },
        effectiveMode: "cloud",
        estimatedSeconds: 30,
      },
      {
        transcribeAudio: vi.fn(async () => ({
          ok: true as const,
          text: "Deepgram canonical transcript.",
          provider: "cloud" as const,
          providerName: "deepgram",
          model: "nova-3",
          comparison: {
            providerName: "assemblyai",
            model: "universal-2",
            requestId: "assembly-compare-1",
            text: "AssemblyAI comparison transcript.",
          },
        })),
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "cloud" as const,
          model: "gemini",
          rawOutput: null,
          insight: {
            summary: "Deepgram canonical transcript.",
            talkingPoints: [],
            sections: [],
            actionItems: [],
            nextSteps: [],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(result).toMatchObject({
      ok: true,
      transcriptionProviderName: "deepgram",
      transcriptionComparison: {
        providerName: "assemblyai",
        model: "universal-2",
        requestId: "assembly-compare-1",
        textLength: "AssemblyAI comparison transcript.".length,
      },
    });
    expect(
      supabase.storageUploads.map((upload) => upload.path),
    ).toContainEqual(expect.stringContaining("/provider-comparisons/"));
    expect(supabase.upserts.transcripts?.[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "raw",
          provider: "deepgram",
          model: "nova-3",
        }),
        expect.objectContaining({
          kind: "cleaned",
          provider: "deepgram",
          model: "nova-3",
        }),
      ]),
    );
  });

  it("marks provider failures on the attempt without uploading outputs", async () => {
    const supabase = createTranscriptionSupabaseMock({
      jobResult: makeJobRow({
        status: "failed",
        errorCode: "unknown",
        errorMessage: "The job failed. Retry or contact support if it continues.",
      }),
      attemptResult: makeAttempt({
        status: "failed",
        errorCode: "unknown",
        errorMessage: "The job failed. Retry or contact support if it continues.",
      }),
    });

    const result = await executeTranscriptionJob(
      {
        supabase,
        job: makeJob({ status: "running", attempts: 2, maxAttempts: 2 }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: {
          id: "recording-1",
          storage_path: "audio/source.webm",
          duration_ms: 30_000,
        },
        effectiveMode: "offline",
        estimatedSeconds: 30,
      },
      {
        transcribeAudio: vi.fn(async () => ({
          ok: false as const,
          reason: "Provider failed",
        })),
      },
    );

    expect(result).toEqual({ ok: false, reason: "Provider failed" });
    expect(supabase.storageUploads).toEqual([]);
    expect(supabase.updates.ai_job_attempts?.[0]).toMatchObject({
      status: "failed",
      error_code: "unknown",
      error_message: "The job failed. Retry or contact support if it continues.",
    });
    expect(supabase.updates.ai_jobs?.[0]).toMatchObject({
      status: "failed",
      completed_at: expect.any(String),
      locked_at: null,
      locked_by: null,
    });
  });
});

function createTranscriptionSupabaseMock(input: {
  jobResult: AiJobRow;
  attemptResult: AiJobAttemptRow;
}) {
	  const inserts: Record<string, unknown[][]> = {};
	  const upserts: Record<string, unknown[][]> = {};
	  const updates: Record<string, Array<Record<string, unknown>>> = {};
	  const storageUploads: Array<{ path: string; body: Blob }> = [];
	  const meetingQueuedJob = makeJobRow({
	    id: "meeting-job-1",
	    surface: "meeting_notes",
	    status: "queued",
	    source_table: "transcripts",
	    source_id: "cleaned-transcript-1",
	    source_revision: "1",
	    target_table: "transcript_insights",
	    target_kind: "meeting_notes",
	    provider_profile: "offline",
	  });
	  const meetingRunningJob = makeJobRow({
	    ...meetingQueuedJob,
	    status: "running",
	    attempts: 1,
	    locked_at: "2026-05-30T00:00:00Z",
	    locked_by: "meeting-worker-1",
	  });
	  const meetingSucceededJob = makeJobRow({
	    ...meetingQueuedJob,
	    status: "succeeded",
	    completed_at: "2026-05-30T00:00:01Z",
	  });
	  const meetingRunningAttempt = makeAttempt({
	    id: "meeting-attempt-1",
	    job_id: "meeting-job-1",
	    surface: "meeting_notes",
	    status: "running",
	  });
	  const meetingSucceededAttempt = makeAttempt({
	    id: "meeting-attempt-1",
	    job_id: "meeting-job-1",
	    surface: "meeting_notes",
	    status: "succeeded",
	  });

	  const supabase = {
	    inserts,
    upserts,
    updates,
    storageUploads,
    from(table: string) {
      return makeQueryBuilder({
        table,
        inserts,
	        upserts,
	        updates,
	        jobResult: input.jobResult,
	        attemptResult: input.attemptResult,
	        insertedMeetingJob: meetingQueuedJob,
	        meetingJobResult: meetingSucceededJob,
	        meetingAttemptResult: meetingSucceededAttempt,
	      });
	    },
	    rpc: vi.fn(() => ({
	      maybeSingle: vi.fn(async () => ({
	        data: {
	          job: meetingRunningJob,
	          attempt: meetingRunningAttempt,
	        },
	        error: null,
	      })),
	    })),
	    storage: {
	      from: vi.fn(() => ({
        download: vi.fn(async () => ({
          data: new Blob(["audio"], { type: "audio/webm" }),
          error: null,
        })),
        upload: vi.fn(async (path: string, body: Blob) => {
          storageUploads.push({ path, body });
          return { error: null };
        }),
        remove: vi.fn(async () => ({ error: null })),
      })),
    },
  };

  return supabase as typeof supabase & TranscriptionJobSupabase;
}

function makeQueryBuilder(input: {
  table: string;
  inserts: Record<string, unknown[][]>;
  upserts: Record<string, unknown[][]>;
	  updates: Record<string, Array<Record<string, unknown>>>;
	  jobResult: AiJobRow;
	  attemptResult: AiJobAttemptRow;
	  insertedMeetingJob: AiJobRow;
	  meetingJobResult: AiJobRow;
	  meetingAttemptResult: AiJobAttemptRow;
	}) {
	  let operation: "select" | "insert" | "upsert" | "update" = "select";
	  const filters: Record<string, unknown> = {};
	  const builder = {
	    select: vi.fn(() => builder),
	    insert: vi.fn((row: unknown) => {
      operation = "insert";
      input.inserts[input.table] ??= [];
      input.inserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    upsert: vi.fn((row: unknown) => {
      operation = "upsert";
      input.upserts[input.table] ??= [];
      input.upserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
	    update: vi.fn((row: Record<string, unknown>) => {
	      operation = "update";
	      input.updates[input.table] ??= [];
	      input.updates[input.table]?.push(row);
	      return builder;
	    }),
	    eq: vi.fn((column: string, value: unknown) => {
	      filters[column] = value;
	      return builder;
	    }),
	    neq: vi.fn(() => builder),
	    in: vi.fn(() => builder),
	    gte: vi.fn(() => builder),
	    is: vi.fn(() => builder),
	    order: vi.fn(() => builder),
	    limit: vi.fn(() => builder),
	    single: vi.fn(async () => ({
	      data:
	        operation === "insert" && input.table === "ai_jobs"
	          ? input.insertedMeetingJob
	          : null,
	      error: null,
	    })),
	    maybeSingle: vi.fn(async () => ({
	      data:
	        input.table === "ai_jobs"
	          ? operation === "select"
	            ? null
	            : filters.id === "meeting-job-1"
	              ? input.meetingJobResult
	              : input.jobResult
	          : input.table === "ai_job_attempts"
	            ? filters.id === "meeting-attempt-1"
	              ? input.meetingAttemptResult
	              : input.attemptResult
	            : null,
	      error: null,
	    })),
    then: (
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) =>
      Promise.resolve({
        data: operation === "select" && input.table === "transcripts" ? [] : null,
        error: null,
      }).then(resolve, reject),
  };
  return builder;
}

function makeJob(overrides: Partial<AiJobRecord> = {}): AiJobRecord {
  return {
    id: "job-1",
    ownerId: "owner-1",
    organizationId: null,
    walkthroughId: "walk-1",
    parentJobId: null,
    supersedesJobId: null,
    supersededByJobId: null,
    surface: "transcription",
    status: "running",
    idempotencyKey: "key-1",
    source: {
      table: "audio_recordings",
      id: "recording-1",
      hash: null,
      revision: null,
      updatedAt: null,
    },
    target: {
      table: "transcripts",
      id: null,
      kind: "raw_and_cleaned",
    },
    provider: {
      name: null,
      model: null,
      profile: "offline",
      requestId: null,
    },
    attempts: 1,
    maxAttempts: 3,
    runAfter: "2026-05-30T00:00:00Z",
    lockedAt: "2026-05-30T00:00:00Z",
    lockedBy: "worker-1",
    startedAt: "2026-05-30T00:00:00Z",
    completedAt: null,
    canceledAt: null,
    errorCode: null,
    errorMessage: null,
    metadata: {},
    result: null,
    createdAt: "2026-05-30T00:00:00Z",
    updatedAt: "2026-05-30T00:00:00Z",
    ...overrides,
  };
}

function makeJobRow(
  overrides: Partial<AiJobRow> & {
    errorCode?: string | null;
    errorMessage?: string | null;
  } = {},
): AiJobRow {
  return {
    id: "job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    parent_job_id: null,
    supersedes_job_id: null,
    superseded_by_job_id: null,
    surface: overrides.surface ?? "transcription",
    status: overrides.status ?? "running",
    idempotency_key: "key-1",
    source_table: "audio_recordings",
    source_id: "recording-1",
    source_hash: null,
    source_revision: null,
    source_updated_at: null,
    target_table: "transcripts",
    target_id: null,
    target_kind: "raw_and_cleaned",
    provider_name: null,
    provider_model: null,
    provider_profile: "offline",
    provider_request_id: null,
    attempts: 1,
    max_attempts: 3,
    run_after: "2026-05-30T00:00:00Z",
    locked_at: null,
    locked_by: null,
    started_at: "2026-05-30T00:00:00Z",
    completed_at:
      overrides.status === "succeeded" || overrides.status === "failed"
        ? "2026-05-30T00:00:01Z"
        : null,
    canceled_at: null,
    error_code: overrides.error_code ?? overrides.errorCode ?? null,
    error_message: overrides.error_message ?? overrides.errorMessage ?? null,
    metadata: {},
    result: null,
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
  };
}

function makeAttempt(
  overrides: Partial<AiJobAttemptRow> & {
    jobId?: string;
    errorCode?: string | null;
    errorMessage?: string | null;
  } = {},
): AiJobAttemptRow {
  return {
    id: "attempt-1",
    job_id: overrides.job_id ?? overrides.jobId ?? "job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    surface: overrides.surface ?? "transcription",
    attempt_number: 1,
    worker_id: "worker-1",
    provider_name: null,
    provider_model: null,
    provider_request_id: null,
    status: overrides.status ?? "running",
    error_code: overrides.error_code ?? overrides.errorCode ?? null,
    error_message: overrides.error_message ?? overrides.errorMessage ?? null,
    started_at: "2026-05-30T00:00:00Z",
    completed_at:
      overrides.status === "succeeded" || overrides.status === "failed"
        ? "2026-05-30T00:00:01Z"
        : null,
    metadata: {},
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
  };
}

type AiJobRow = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  parent_job_id: string | null;
  supersedes_job_id: string | null;
  superseded_by_job_id: string | null;
  surface: "transcription" | "meeting_notes" | "tts";
  status:
    | "queued"
    | "running"
    | "retrying"
    | "succeeded"
    | "failed"
    | "canceled"
    | "superseded";
  idempotency_key: string;
  source_table: string;
  source_id: string;
  source_hash: string | null;
  source_revision: string | null;
  source_updated_at: string | null;
  target_table: string | null;
  target_id: string | null;
  target_kind: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_profile: string | null;
  provider_request_id: string | null;
  attempts: number;
  max_attempts: number;
  run_after: string;
  locked_at: string | null;
  locked_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  canceled_at: string | null;
  error_code: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
  result: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

type AiJobAttemptRow = {
  id: string;
  job_id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  surface: "transcription" | "meeting_notes" | "tts";
  attempt_number: number;
  worker_id: string | null;
  provider_name: string | null;
  provider_model: string | null;
  provider_request_id: string | null;
  status: "running" | "succeeded" | "failed";
  error_code: string | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

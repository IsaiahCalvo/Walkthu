import { describe, expect, it, vi } from "vitest";
import {
  buildAiJobIdempotencyKey,
  claimAiJob,
  completeAiJobAttempt,
  enqueueAiJob,
  failAiJobAttempt,
  getAiJobRetryRunAfter,
  updateAiJobStatus,
} from "./ai-job-repository";
import type { AiJobStatus, AiJobSurface } from "./ai-job-lifecycle";

describe("buildAiJobIdempotencyKey", () => {
  it("is stable and changes when source or provider identity changes", () => {
    const base = {
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      surface: "transcription" as const,
      source: {
        table: "audio_recordings",
        id: "recording-1",
        hash: "hash-a",
        updatedAt: new Date("2026-05-30T00:00:00Z"),
      },
      provider: { profile: "premium-fast" },
    };

    expect(buildAiJobIdempotencyKey(base)).toBe(
      buildAiJobIdempotencyKey({
        ...base,
        source: {
          ...base.source,
          updatedAt: "2026-05-30T00:00:00.000Z",
        },
      }),
    );
    expect(buildAiJobIdempotencyKey(base)).not.toBe(
      buildAiJobIdempotencyKey({
        ...base,
        source: { ...base.source, hash: "hash-b" },
      }),
    );
    expect(buildAiJobIdempotencyKey(base)).not.toBe(
      buildAiJobIdempotencyKey({
        ...base,
        provider: { profile: "premium-best" },
      }),
    );
  });
});

describe("enqueueAiJob", () => {
  it("returns an existing reusable job instead of inserting a duplicate", async () => {
    const existing = makeAiJobRow({
      id: "job-existing",
      status: "running",
      idempotency_key: "existing-key",
    });
    const supabase = createAiJobsSupabaseMock({
      existingResults: [{ data: existing, error: null }],
    });

    const result = await enqueueAiJob({
      supabase,
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      surface: "transcription",
      source: { table: "audio_recordings", id: "recording-1" },
      idempotencyKey: "existing-key",
    });

    expect(result).toMatchObject({
      ok: true,
      reused: true,
      job: {
        id: "job-existing",
        status: "running",
        idempotencyKey: "existing-key",
      },
    });
    expect(supabase.insert).not.toHaveBeenCalled();
  });

  it("inserts a queued job with normalized metadata when no reusable job exists", async () => {
    const inserted = makeAiJobRow({
      id: "job-new",
      idempotency_key: "new-key",
      source_hash: "hash-a",
      source_updated_at: "2026-05-30T00:00:00.000Z",
      provider_profile: "premium-fast",
      metadata: { requestedBy: "test" },
    });
    const supabase = createAiJobsSupabaseMock({
      existingResults: [{ data: null, error: null }],
      insertResult: { data: inserted, error: null },
    });

    const result = await enqueueAiJob({
      supabase,
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      surface: "transcription",
      source: {
        table: "audio_recordings",
        id: "recording-1",
        hash: "hash-a",
        updatedAt: new Date("2026-05-30T00:00:00Z"),
      },
      provider: { profile: "premium-fast" },
      idempotencyKey: "new-key",
      runAfter: "2026-05-30T00:05:00Z",
      metadata: { requestedBy: "test" },
    });

    expect(result).toMatchObject({
      ok: true,
      reused: false,
      job: {
        id: "job-new",
        source: {
          hash: "hash-a",
          updatedAt: "2026-05-30T00:00:00.000Z",
        },
        provider: { profile: "premium-fast" },
      },
    });
    expect(supabase.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        owner_id: "owner-1",
        walkthrough_id: "walk-1",
        surface: "transcription",
        status: "queued",
        idempotency_key: "new-key",
        source_table: "audio_recordings",
        source_id: "recording-1",
        source_hash: "hash-a",
        source_updated_at: "2026-05-30T00:00:00.000Z",
        provider_profile: "premium-fast",
        run_after: "2026-05-30T00:05:00Z",
        metadata: { requestedBy: "test" },
      }),
    );
  });

  it("re-reads the reusable job when a concurrent insert wins the race", async () => {
    const raced = makeAiJobRow({
      id: "job-raced",
      idempotency_key: "race-key",
    });
    const supabase = createAiJobsSupabaseMock({
      existingResults: [
        { data: null, error: null },
        { data: raced, error: null },
      ],
      insertResult: {
        data: null,
        error: { code: "23505", message: "duplicate key value violates unique constraint" },
      },
    });

    const result = await enqueueAiJob({
      supabase,
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      surface: "meeting_notes",
      source: { table: "transcripts", id: "transcript-1" },
      idempotencyKey: "race-key",
    });

    expect(result).toMatchObject({
      ok: true,
      reused: true,
      job: { id: "job-raced", idempotencyKey: "race-key" },
    });
    expect(supabase.maybeSingle).toHaveBeenCalledTimes(2);
  });

  it("normalizes raw terminal failure details before job persistence", async () => {
    const failed = makeAiJobRow({
      id: "job-failed",
      status: "failed",
      completed_at: "2026-05-30T00:01:00Z",
      error_code: "provider_timeout",
      error_message: "This took too long on our side. Try again in a moment.",
    });
    const supabase = createAiJobsSupabaseMock({
      existingResults: [{ data: failed, error: null }],
    });

    const result = await updateAiJobStatus({
      supabase,
      jobId: "job-failed",
      ownerId: "owner-1",
      status: "failed",
      errorCode: "provider_timeout",
      errorMessage: new Error(
        "Authorization: Bearer provider-secret\n    at transcribe (/srv/worker.ts:42:7)",
      ),
    });

    expect(result).toMatchObject({
      ok: true,
      job: {
        id: "job-failed",
        status: "failed",
        errorCode: "provider_timeout",
      },
    });
    expect(supabase.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        completed_at: expect.any(String),
        error_code: "provider_timeout",
        error_message: "This took too long on our side. Try again in a moment.",
      }),
    );
  });
});

describe("claimAiJob", () => {
  it("claims a runnable job through the lease RPC and maps the attempt", async () => {
    const job = makeAiJobRow({
      id: "job-claim",
      status: "running",
      attempts: 1,
      locked_by: "worker-1",
      locked_at: "2026-05-30T00:00:10Z",
    });
    const attempt = makeAiJobAttemptRow({
      id: "attempt-1",
      job_id: "job-claim",
      attempt_number: 1,
      worker_id: "worker-1",
    });
    const rpc = vi.fn(() => ({
      maybeSingle: vi.fn(async () => ({
        data: { job, attempt },
        error: null,
      })),
    }));
    const supabase = { from: vi.fn(), rpc };

    const result = await claimAiJob({
      supabase,
      workerId: "worker-1",
      jobId: "job-claim",
      leaseSeconds: 120,
    });

    expect(rpc).toHaveBeenCalledWith("claim_ai_job", {
      p_worker_id: "worker-1",
      p_job_id: "job-claim",
      p_lease_seconds: 120,
    });
    expect(result).toMatchObject({
      ok: true,
      job: { id: "job-claim", status: "running", attempts: 1 },
      attempt: {
        id: "attempt-1",
        jobId: "job-claim",
        attemptNumber: 1,
        status: "running",
      },
    });
  });

  it("returns a typed failure when no runnable job is available", async () => {
    const supabase = {
      from: vi.fn(),
      rpc: vi.fn(() => ({
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      })),
    };

    await expect(
      claimAiJob({ supabase, workerId: "worker-1" }),
    ).resolves.toEqual({ ok: false, reason: "No runnable AI job found." });
  });
});

describe("finish ai job attempts", () => {
  it("marks the attempt and job succeeded", async () => {
    const jobRow = makeAiJobRow({
      id: "job-success",
      status: "succeeded",
      completed_at: "2026-05-30T00:02:00Z",
      locked_at: null,
      locked_by: null,
      result: { transcriptId: "transcript-1" },
    });
    const attemptRow = makeAiJobAttemptRow({
      id: "attempt-success",
      job_id: "job-success",
      status: "succeeded",
      completed_at: "2026-05-30T00:02:00Z",
    });
    const supabase = createAiJobAttemptSupabaseMock({
      attemptResults: [{ data: attemptRow, error: null }],
      jobResults: [{ data: jobRow, error: null }],
    });

    const result = await completeAiJobAttempt({
      supabase,
      job: mapFixtureJob(jobRow),
      attemptId: "attempt-success",
      ownerId: "owner-1",
      result: { transcriptId: "transcript-1" },
      metadata: { durationMs: 12_000 },
    });

    expect(result).toMatchObject({
      ok: true,
      job: { id: "job-success", status: "succeeded" },
      attempt: { id: "attempt-success", status: "succeeded" },
    });
    expect(supabase.attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "succeeded",
        completed_at: expect.any(String),
        metadata: { durationMs: 12_000 },
      }),
    );
    expect(supabase.jobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "succeeded",
        completed_at: expect.any(String),
        locked_at: null,
        locked_by: null,
        result: { transcriptId: "transcript-1" },
      }),
    );
  });

  it("marks retryable failures as retrying while attempts remain", async () => {
    const claimedJob = makeAiJobRow({
      id: "job-retry",
      status: "running",
      attempts: 1,
      max_attempts: 3,
    });
    const retryJob = makeAiJobRow({
      id: "job-retry",
      status: "retrying",
      attempts: 1,
      max_attempts: 3,
      run_after: "2026-05-30T00:03:00Z",
      locked_at: null,
      locked_by: null,
      error_code: "provider_rate_limited",
      error_message: "Our AI service is busy. Try again in a moment.",
    });
    const attemptRow = makeAiJobAttemptRow({
      id: "attempt-retry",
      job_id: "job-retry",
      status: "failed",
      completed_at: "2026-05-30T00:02:00Z",
      error_code: "provider_rate_limited",
      error_message: "Our AI service is busy. Try again in a moment.",
    });
    const supabase = createAiJobAttemptSupabaseMock({
      attemptResults: [{ data: attemptRow, error: null }],
      jobResults: [{ data: retryJob, error: null }],
    });

    const result = await failAiJobAttempt({
      supabase,
      job: mapFixtureJob(claimedJob),
      attemptId: "attempt-retry",
      ownerId: "owner-1",
      errorCode: "rate_limited",
      errorMessage:
        '{"message":"429","authorization":"Bearer provider-secret","signedUrl":"https://storage.test/file?token=secret"}',
      retryRunAfter: "2026-05-30T00:03:00Z",
    });

    expect(result).toMatchObject({
      ok: true,
      job: { id: "job-retry", status: "retrying" },
      attempt: { id: "attempt-retry", status: "failed" },
    });
    expect(supabase.jobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "retrying",
        run_after: "2026-05-30T00:03:00Z",
        locked_at: null,
        locked_by: null,
        error_code: "provider_rate_limited",
        error_message: "Our AI service is busy. Try again in a moment.",
      }),
    );
    expect(supabase.attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        error_code: "provider_rate_limited",
        error_message: "Our AI service is busy. Try again in a moment.",
      }),
    );
  });

  it("replaces unrecognized codes and secret-bearing payloads with safe defaults", async () => {
    const claimedJob = makeAiJobRow({
      id: "job-unknown",
      status: "running",
      attempts: 1,
      max_attempts: 1,
    });
    const terminalJob = makeAiJobRow({
      id: "job-unknown",
      status: "failed",
      attempts: 1,
      max_attempts: 1,
      completed_at: "2026-05-30T00:04:00Z",
      error_code: "unknown",
      error_message: "Something went wrong on our side. Try again.",
    });
    const attemptRow = makeAiJobAttemptRow({
      id: "attempt-unknown",
      job_id: "job-unknown",
      status: "failed",
      completed_at: "2026-05-30T00:04:00Z",
      error_code: "unknown",
      error_message: "Something went wrong on our side. Try again.",
    });
    const supabase = createAiJobAttemptSupabaseMock({
      attemptResults: [{ data: attemptRow, error: null }],
      jobResults: [{ data: terminalJob, error: null }],
    });

    await failAiJobAttempt({
      supabase,
      job: mapFixtureJob(claimedJob),
      attemptId: "attempt-unknown",
      ownerId: "owner-1",
      errorCode: "postgres_error api_key=database-secret",
      errorMessage: new Error(
        "password=database-secret\n    at persist (/srv/repository.ts:9:3)",
      ),
    });

    const safeFailure = {
      error_code: "unknown",
      error_message: "Something went wrong on our side. Try again.",
    };
    expect(supabase.attemptUpdate).toHaveBeenCalledWith(
      expect.objectContaining(safeFailure),
    );
    expect(supabase.jobUpdate).toHaveBeenCalledWith(
      expect.objectContaining(safeFailure),
    );
  });

  it.each([
    ["anchor_unresolved", "The requested source could not be found."],
    ["blank_source", "There is no text to process."],
  ])(
    "preserves non-retryable lifecycle failure %s on jobs and attempts",
    async (errorCode, errorMessage) => {
      const claimedJob = makeAiJobRow({
        id: `job-${errorCode}`,
        status: "running",
        attempts: 1,
        max_attempts: 3,
      });
      const terminalJob = makeAiJobRow({
        id: `job-${errorCode}`,
        status: "failed",
        attempts: 1,
        max_attempts: 3,
        completed_at: "2026-05-30T00:04:00Z",
        error_code: errorCode,
        error_message: errorMessage,
      });
      const attemptRow = makeAiJobAttemptRow({
        id: `attempt-${errorCode}`,
        job_id: `job-${errorCode}`,
        status: "failed",
        completed_at: "2026-05-30T00:04:00Z",
        error_code: errorCode,
        error_message: errorMessage,
      });
      const supabase = createAiJobAttemptSupabaseMock({
        attemptResults: [{ data: attemptRow, error: null }],
        jobResults: [{ data: terminalJob, error: null }],
      });

      await failAiJobAttempt({
        supabase,
        job: mapFixtureJob(claimedJob),
        attemptId: `attempt-${errorCode}`,
        ownerId: "owner-1",
        errorCode,
        errorMessage: "raw internal detail",
      });

      const safeFailure = {
        status: "failed",
        error_code: errorCode,
        error_message: errorMessage,
      };
      expect(supabase.attemptUpdate).toHaveBeenCalledWith(
        expect.objectContaining(safeFailure),
      );
      expect(supabase.jobUpdate).toHaveBeenCalledWith(
        expect.objectContaining(safeFailure),
      );
    },
  );

  it("drops secret-bearing failure metadata while preserving claimed metadata", async () => {
    const claimedJob = makeAiJobRow({
      id: "job-safe-metadata",
      status: "running",
      attempts: 1,
      max_attempts: 1,
    });
    const terminalJob = makeAiJobRow({
      id: "job-safe-metadata",
      status: "failed",
      attempts: 1,
      max_attempts: 1,
      completed_at: "2026-05-30T00:04:00Z",
      error_code: "unknown",
      error_message: "Something went wrong on our side. Try again.",
    });
    const attemptRow = makeAiJobAttemptRow({
      id: "attempt-safe-metadata",
      job_id: "job-safe-metadata",
      status: "failed",
      completed_at: "2026-05-30T00:04:00Z",
      error_code: "unknown",
      error_message: "Something went wrong on our side. Try again.",
      metadata: { claimedAt: "2026-05-30T00:00:00Z" },
    });
    const supabase = createAiJobAttemptSupabaseMock({
      attemptResults: [{ data: attemptRow, error: null }],
      jobResults: [{ data: terminalJob, error: null }],
    });

    const result = await failAiJobAttempt({
      supabase,
      job: mapFixtureJob(claimedJob),
      attemptId: "attempt-safe-metadata",
      ownerId: "owner-1",
      errorCode: "unknown",
      errorMessage: "raw failure",
      metadata: {
        claimedAt: "overwritten",
        stack: "at worker (/srv/worker.ts:42)",
        authorization: "Bearer provider-secret",
      },
    });

    const attemptPatch = supabase.attemptUpdate.mock.calls[0]?.[0];
    expect(attemptPatch).not.toHaveProperty("metadata");
    expect(JSON.stringify(attemptPatch)).not.toContain("provider-secret");
    expect(result).toMatchObject({
      ok: true,
      attempt: {
        metadata: { claimedAt: "2026-05-30T00:00:00Z" },
      },
    });
  });

  it("marks failures terminal when max attempts are exhausted", async () => {
    const claimedJob = makeAiJobRow({
      id: "job-terminal",
      status: "running",
      attempts: 3,
      max_attempts: 3,
    });
    const terminalJob = makeAiJobRow({
      id: "job-terminal",
      status: "failed",
      attempts: 3,
      max_attempts: 3,
      completed_at: "2026-05-30T00:04:00Z",
      error_code: "provider_timeout",
      error_message: "This took too long on our side. Try again in a moment.",
    });
    const attemptRow = makeAiJobAttemptRow({
      id: "attempt-terminal",
      job_id: "job-terminal",
      status: "failed",
      completed_at: "2026-05-30T00:04:00Z",
    });
    const supabase = createAiJobAttemptSupabaseMock({
      attemptResults: [{ data: attemptRow, error: null }],
      jobResults: [{ data: terminalJob, error: null }],
    });

    await failAiJobAttempt({
      supabase,
      job: mapFixtureJob(claimedJob),
      attemptId: "attempt-terminal",
      ownerId: "owner-1",
      errorCode: "provider_timeout",
      errorMessage: "This took too long on our side. Try again in a moment.",
    });

    expect(supabase.jobUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        completed_at: expect.any(String),
        locked_at: null,
        locked_by: null,
      }),
    );
  });
});

describe("getAiJobRetryRunAfter", () => {
  it("uses exponential backoff capped to a bounded delay", () => {
    const now = new Date("2026-05-30T00:00:00Z");
    expect(getAiJobRetryRunAfter({ attempts: 1 }, now)).toBe(
      "2026-05-30T00:00:30.000Z",
    );
    expect(getAiJobRetryRunAfter({ attempts: 3 }, now)).toBe(
      "2026-05-30T00:02:00.000Z",
    );
    expect(getAiJobRetryRunAfter({ attempts: 20 }, now)).toBe(
      "2026-05-30T00:15:00.000Z",
    );
  });
});

function createAiJobsSupabaseMock({
  existingResults,
  insertResult = { data: makeAiJobRow({}), error: null },
}: {
  existingResults: Array<{ data: AiJobRowFixture | null; error: unknown | null }>;
  insertResult?: { data: AiJobRowFixture | null; error: unknown | null };
}) {
  const maybeSingle = vi.fn(async () => {
    const next = existingResults.shift();
    return next ?? { data: null, error: null };
  });
  const single = vi.fn(async () => insertResult);
  const builder = {
    select: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    update: vi.fn((row: Record<string, unknown>) => {
      void row;
      return builder;
    }),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    maybeSingle,
    single,
  };
  return {
    from: vi.fn(() => builder),
    insert: builder.insert,
    update: builder.update,
    maybeSingle,
  };
}

function createAiJobAttemptSupabaseMock({
  attemptResults,
  jobResults,
}: {
  attemptResults: Array<{ data: AiJobAttemptRowFixture | null; error: unknown | null }>;
  jobResults: Array<{ data: AiJobRowFixture | null; error: unknown | null }>;
}) {
  const attemptMaybeSingle = vi.fn(async () => {
    const next = attemptResults.shift();
    return next ?? { data: null, error: null };
  });
  const jobMaybeSingle = vi.fn(async () => {
    const next = jobResults.shift();
    return next ?? { data: null, error: null };
  });
  const attemptBuilder = makeUpdateBuilder(attemptMaybeSingle);
  const jobBuilder = makeUpdateBuilder(jobMaybeSingle);
  const from = vi.fn((table: string) => {
    if (table === "ai_job_attempts") return attemptBuilder;
    if (table === "ai_jobs") return jobBuilder;
    throw new Error(`Unexpected table ${table}`);
  });

  return {
    from,
    attemptUpdate: attemptBuilder.update,
    jobUpdate: jobBuilder.update,
  };
}

function makeUpdateBuilder(
  maybeSingle: () => Promise<{ data: unknown | null; error: unknown | null }>,
) {
  const builder = {
    select: vi.fn(() => builder),
    insert: vi.fn(() => builder),
    update: vi.fn((row: Record<string, unknown>) => {
      void row;
      return builder;
    }),
    eq: vi.fn(() => builder),
    maybeSingle: vi.fn(maybeSingle),
  };
  return builder;
}

function makeAiJobRow(
  overrides: Partial<AiJobRowFixture>,
) {
  return { ...makeAiJobRowBase(), ...overrides } satisfies AiJobRowFixture;
}

function makeAiJobAttemptRow(
  overrides: Partial<AiJobAttemptRowFixture>,
) {
  return {
    ...makeAiJobAttemptRowBase(),
    ...overrides,
  } satisfies AiJobAttemptRowFixture;
}

function mapFixtureJob(row: AiJobRowFixture) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    organizationId: row.organization_id,
    walkthroughId: row.walkthrough_id,
    parentJobId: row.parent_job_id,
    supersedesJobId: row.supersedes_job_id,
    supersededByJobId: row.superseded_by_job_id,
    surface: row.surface,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    source: {
      table: row.source_table,
      id: row.source_id,
      hash: row.source_hash,
      revision: row.source_revision,
      updatedAt: row.source_updated_at,
    },
    target: {
      table: row.target_table,
      id: row.target_id,
      kind: row.target_kind,
    },
    provider: {
      name: row.provider_name,
      model: row.provider_model,
      profile: row.provider_profile,
      requestId: row.provider_request_id,
    },
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAfter: row.run_after,
    lockedAt: row.locked_at,
    lockedBy: row.locked_by,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    canceledAt: row.canceled_at,
    errorCode: row.error_code,
    errorMessage: row.error_message,
    metadata: row.metadata,
    result: row.result,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type AiJobRowFixture = {
  id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  parent_job_id: string | null;
  supersedes_job_id: string | null;
  superseded_by_job_id: string | null;
  surface: AiJobSurface;
  status: AiJobStatus;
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

type AiJobAttemptRowFixture = {
  id: string;
  job_id: string;
  owner_id: string;
  organization_id: string | null;
  walkthrough_id: string;
  surface: AiJobSurface;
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

function makeAiJobRowBase(): AiJobRowFixture {
  return {
    id: "job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    parent_job_id: null,
    supersedes_job_id: null,
    superseded_by_job_id: null,
    surface: "transcription",
    status: "queued",
    idempotency_key: "key-1",
    source_table: "audio_recordings",
    source_id: "recording-1",
    source_hash: null,
    source_revision: null,
    source_updated_at: null,
    target_table: null,
    target_id: null,
    target_kind: null,
    provider_name: null,
    provider_model: null,
    provider_profile: null,
    provider_request_id: null,
    attempts: 0,
    max_attempts: 3,
    run_after: "2026-05-30T00:00:00Z",
    locked_at: null,
    locked_by: null,
    started_at: null,
    completed_at: null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    metadata: {},
    result: null,
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
  };
}

function makeAiJobAttemptRowBase(): AiJobAttemptRowFixture {
  return {
    id: "attempt-1",
    job_id: "job-1",
    owner_id: "owner-1",
    organization_id: null,
    walkthrough_id: "walk-1",
    surface: "transcription",
    attempt_number: 1,
    worker_id: "worker-1",
    provider_name: null,
    provider_model: null,
    provider_request_id: null,
    status: "running",
    error_code: null,
    error_message: null,
    started_at: "2026-05-30T00:00:00Z",
    completed_at: null,
    metadata: {},
    created_at: "2026-05-30T00:00:00Z",
    updated_at: "2026-05-30T00:00:00Z",
  };
}

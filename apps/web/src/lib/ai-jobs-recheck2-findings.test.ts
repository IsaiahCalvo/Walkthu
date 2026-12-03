import { describe, expect, it, vi } from "vitest";
import type { AiJobRecord } from "./ai-job-repository";
import {
  evaluateReusedAiJob,
  markExhaustedAiJobFailed,
} from "./ai-job-recovery";
import { loadAiJobsForWalkthrough } from "./ai-job-read-model";
import {
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "./transcription-job-worker";

// Codex recheck of PR 637 at b47c7659 (walkthru-637-codex-recheck.md).

describe("Recheck finding 6: a running job with no lock timestamp can use Retry", () => {
  it("treats running + locked_at null as claimable, like the claim RPC", () => {
    expect(
      evaluateReusedAiJob({
        status: "running",
        attempts: 1,
        maxAttempts: 3,
        runAfter: "2026-12-02T12:00:00Z",
        lockedAt: null,
      }),
    ).toBe("claimable");
    expect(
      evaluateReusedAiJob({
        status: "running",
        attempts: 3,
        maxAttempts: 3,
        runAfter: "2026-12-02T12:00:00Z",
        lockedAt: null,
      }),
    ).toBe("exhausted");
  });

  it("marks that job recoverable in the read model so Audio shows Retry", async () => {
    const row = {
      id: "job-null-lock",
      owner_id: "owner-1",
      organization_id: null,
      walkthrough_id: "walk-1",
      surface: "transcription",
      status: "running",
      attempts: 1,
      max_attempts: 3,
      run_after: "2026-12-02T12:00:00Z",
      locked_at: null,
      locked_by: null,
      error_code: null,
      error_message: null,
      source_table: "audio_recordings",
      source_id: "rec-1",
      source_hash: "hash-1",
      source_revision: null,
      source_updated_at: null,
      target_table: "transcripts",
      target_id: null,
      target_kind: "raw_and_cleaned",
      provider_profile: "cloud",
      result: null,
      created_at: "2026-12-02T12:00:00Z",
      updated_at: "2026-12-02T12:00:00Z",
      completed_at: null,
      started_at: "2026-12-02T12:00:00Z",
    };
    const builder: Record<string, unknown> = {};
    Object.assign(builder, {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      is: () => builder,
      order: () => builder,
      limit: () => builder,
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [row], error: null }).then(resolve),
    });
    const result = await loadAiJobsForWalkthrough({
      supabase: { from: () => builder },
      walkthroughId: "walk-1",
    } as unknown as Parameters<typeof loadAiJobsForWalkthrough>[0]);
    if (!result.ok) throw new Error(result.reason);
    const items = (result as unknown as { jobs?: unknown[]; items?: unknown[] }).jobs ??
      (result as unknown as { items?: unknown[] }).items ?? [];
    const item = (items as Array<{ id: string; isRecoverable?: boolean }>).find(
      (entry) => entry.id === "job-null-lock",
    );
    expect(item?.isRecoverable).toBe(true);
  });
});

describe("Recheck finding 5: a stale Retry cannot fail a freshly renewed final attempt", () => {
  it("fences the exhausted update on the lock timestamp the action read", async () => {
    const filters: Array<[string, string, unknown]> = [];
    const query: Record<string, unknown> = {};
    Object.assign(query, {
      eq: (col: string, val: unknown) => {
        filters.push(["eq", col, val]);
        return query;
      },
      is: (col: string, val: unknown) => {
        filters.push(["is", col, val]);
        return query;
      },
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(resolve),
    });
    const supabase = { from: () => ({ update: () => query }) };

    await markExhaustedAiJobFailed(supabase, {
      id: "job-1",
      ownerId: "owner-1",
      status: "running",
      attempts: 3,
      lockedAt: "2026-12-02T12:00:00.123456+00:00",
    });
    expect(filters).toContainEqual(["eq", "locked_at", "2026-12-02T12:00:00.123456+00:00"]);

    filters.length = 0;
    await markExhaustedAiJobFailed(supabase, {
      id: "job-2",
      ownerId: "owner-1",
      status: "queued",
      attempts: 3,
      lockedAt: null,
    });
    expect(filters).toContainEqual(["is", "locked_at", null]);
  });
});

describe("Recheck finding 4: Offline never reuses billed cloud output", () => {
  const cloudCache = {
    cachedTranscription: {
      text: "Cloud words from the first try.",
      provider: "cloud",
      providerName: "deepgram",
      model: "nova-3",
      requestId: "req-1",
    },
  };

  function makeSupabase(priorFailedResult: Record<string, unknown> | null) {
    const builder: Record<string, unknown> = {};
    Object.assign(builder, {
      select: () => builder,
      insert: () => Promise.resolve({ error: null }),
      update: () => builder,
      eq: () => builder,
      neq: () => builder,
      in: () => builder,
      is: () => builder,
      order: () => builder,
      limit: () =>
        Promise.resolve({
          data: priorFailedResult ? [{ id: "job-old", result: priorFailedResult }] : [],
          error: null,
        }),
      maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    });
    return {
      from: () => builder,
      storage: {
        from: () => ({
          upload: vi.fn(async () => ({ error: null })),
          remove: vi.fn(async () => ({ error: null })),
        }),
      },
      rpc: vi.fn(async (fn: string) => {
        if (fn === "effective_transcript_cleanup_rules") return { data: [], error: null };
        // Stop right after the transcription step: this test only checks which
        // output the worker chose.
        if (fn === "renew_ai_job_lease") return { data: false, error: null };
        return { data: true, error: null };
      }),
    } as unknown as TranscriptionJobSupabase;
  }

  const offlineTranscribe = () =>
    vi.fn(async (_input: { mode: string }) => ({
      ok: true as const,
      text: "Offline words.",
      provider: "offline" as const,
      model: "whisper-local",
    }));

  it("runs the offline model instead of the cloud cache on the same job", async () => {
    const transcribeAudio = offlineTranscribe();
    await executeTranscriptionJob(
      {
        supabase: makeSupabase(null),
        job: makeJob({ result: cloudCache }),
        attemptId: "attempt-2",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 60_000 },
        effectiveMode: "offline",
        estimatedSeconds: 60,
      },
      { transcribeAudio },
    );
    expect(transcribeAudio).toHaveBeenCalledTimes(1);
    expect(transcribeAudio.mock.calls[0]?.[0]).toMatchObject({ mode: "offline" });
  });

  it("runs the offline model instead of a failed job's cloud cache (Auto fell back to Offline)", async () => {
    const transcribeAudio = offlineTranscribe();
    await executeTranscriptionJob(
      {
        supabase: makeSupabase(cloudCache),
        job: makeJob({ id: "job-new", result: null }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 60_000 },
        effectiveMode: "offline",
        estimatedSeconds: 60,
        autoCloudUnavailableReason: "Monthly cloud transcription limit reached for this plan.",
      },
      { transcribeAudio },
    );
    expect(transcribeAudio).toHaveBeenCalledTimes(1);
  });
});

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
      id: "rec-1",
      hash: "hash-1",
      revision: null,
      updatedAt: null,
    },
    target: { table: "transcripts", id: null, kind: "raw_and_cleaned" },
    provider: { name: null, model: null, profile: "offline", requestId: null },
    attempts: 1,
    maxAttempts: 3,
    runAfter: "2026-12-02T12:00:00Z",
    lockedAt: "2026-12-02T12:00:00Z",
    lockedBy: "worker-1",
    startedAt: "2026-12-02T12:00:00Z",
    completedAt: null,
    canceledAt: null,
    errorCode: null,
    errorMessage: null,
    metadata: {},
    result: null,
    createdAt: "2026-12-02T12:00:00Z",
    updatedAt: "2026-12-02T12:00:00Z",
    ...overrides,
  };
}

import { describe, expect, it, vi } from "vitest";
import { buildAiJobIdempotencyKey } from "./ai-job-repository";
import { evaluateReusedAiJob } from "./ai-job-recovery";
import { reserveCloudTranscriptionMinutes } from "./cloud-transcription-quota";
import { executeTranscriptionJob, type TranscriptionJobSupabase } from "./transcription-job-worker";
import type { AiJobRecord } from "./ai-job-repository";

describe("#626 AI job recovery states and cached provider output", () => {
  const now = new Date("2026-12-02T12:10:00Z");

  it("classifies due retrying, future retrying, expired running, active running, and exhausted jobs", () => {
    expect(
      evaluateReusedAiJob(
        {
          status: "retrying",
          attempts: 1,
          maxAttempts: 3,
          runAfter: "2026-12-02T12:05:00Z",
          lockedAt: null,
        },
        now,
      ),
    ).toBe("claimable");

    expect(
      evaluateReusedAiJob(
        {
          status: "retrying",
          attempts: 1,
          maxAttempts: 3,
          runAfter: "2026-12-02T12:15:00Z",
          lockedAt: null,
        },
        now,
      ),
    ).toBe("in_progress");

    expect(
      evaluateReusedAiJob(
        {
          status: "running",
          attempts: 1,
          maxAttempts: 3,
          runAfter: "2026-12-02T12:00:00Z",
          lockedAt: "2026-12-02T12:00:00Z",
        },
        now,
        300,
      ),
    ).toBe("claimable");

    expect(
      evaluateReusedAiJob(
        {
          status: "running",
          attempts: 1,
          maxAttempts: 3,
          runAfter: "2026-12-02T12:00:00Z",
          lockedAt: "2026-12-02T12:08:00Z",
        },
        now,
        300,
      ),
    ).toBe("in_progress");

    expect(
      evaluateReusedAiJob(
        {
          status: "retrying",
          attempts: 3,
          maxAttempts: 3,
          runAfter: "2026-12-02T12:05:00Z",
          lockedAt: null,
        },
        now,
      ),
    ).toBe("exhausted");
  });

  it("reuses provider output already obtained on a retry instead of calling the provider again", async () => {
    const jobRow = {
      id: "job-cached",
      owner_id: "owner-1",
      organization_id: null,
      walkthrough_id: "walk-1",
      parent_job_id: null,
      supersedes_job_id: null,
      superseded_by_job_id: null,
      surface: "transcription",
      status: "succeeded",
      idempotency_key: "key-1",
      source_table: "audio_recordings",
      source_id: "rec-1",
      source_hash: "hash-1",
      source_revision: null,
      source_updated_at: null,
      target_table: "transcripts",
      target_id: null,
      target_kind: "raw_and_cleaned",
      provider_name: "deepgram",
      provider_model: "nova-3",
      provider_profile: "cloud",
      provider_request_id: "req-1",
      attempts: 2,
      max_attempts: 3,
      run_after: "2026-12-02T12:00:00Z",
      locked_at: null,
      locked_by: null,
      started_at: "2026-12-02T12:00:00Z",
      completed_at: "2026-12-02T12:10:00Z",
      canceled_at: null,
      error_code: null,
      error_message: null,
      metadata: {},
      result: null,
      created_at: "2026-12-02T12:00:00Z",
      updated_at: "2026-12-02T12:10:00Z",
    };
    const attemptRow = {
      id: "attempt-2",
      job_id: "job-cached",
      owner_id: "owner-1",
      organization_id: null,
      walkthrough_id: "walk-1",
      surface: "transcription",
      attempt_number: 2,
      worker_id: "worker-1",
      provider_name: "deepgram",
      provider_model: "nova-3",
      provider_request_id: "req-1",
      status: "succeeded",
      error_code: null,
      error_message: null,
      started_at: "2026-12-02T12:10:00Z",
      completed_at: "2026-12-02T12:10:01Z",
      metadata: {},
      created_at: "2026-12-02T12:10:00Z",
      updated_at: "2026-12-02T12:10:01Z",
    };
    const builder = (table: string) => {
      const q = {
        select: () => q,
        insert: () => Promise.resolve({ error: null }),
        upsert: () => q,
        update: () => q,
        eq: () => q,
        neq: () => q,
        in: () => q,
        is: () => q,
        or: () => q,
        gte: () => q,
        order: () => q,
        limit: () => q,
        single: async () => ({ data: jobRow, error: null }),
        maybeSingle: async () => ({
          data: table === "ai_jobs" ? jobRow : table === "ai_job_attempts" ? attemptRow : null,
          error: null,
        }),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            table === "transcript_cleanup_rules"
              ? { data: [], error: null }
              : { data: [], count: 0, error: null },
          ).then(resolve),
      };
      return q;
    };
    const supabase = {
      from: (table: string) => builder(table),
      storage: {
        from: () => ({
          download: vi.fn(),
          upload: vi.fn(async () => ({ error: null })),
          remove: vi.fn(async () => ({ error: null })),
        }),
      },
      rpc: vi.fn((fn: string) => {
        if (fn === "effective_transcript_cleanup_rules") {
          return Promise.resolve({ data: [], error: null });
        }
        if (fn === "claim_ai_job") {
          return {
            maybeSingle: async () => ({
              data: { job: jobRow, attempt: attemptRow },
              error: null,
            }),
          };
        }
        return Promise.resolve({ data: true, error: null });
      }),
    } as unknown as TranscriptionJobSupabase;

    const transcribeAudio = vi.fn();
    const job: AiJobRecord = {
      id: "job-cached",
      ownerId: "owner-1",
      organizationId: null,
      walkthroughId: "walk-1",
      parentJobId: null,
      supersedesJobId: null,
      supersededByJobId: null,
      surface: "transcription",
      status: "running",
      idempotencyKey: "key-1",
      source: { table: "audio_recordings", id: "rec-1", hash: "hash-1", revision: null, updatedAt: null },
      target: { table: "transcripts", id: null, kind: "raw_and_cleaned" },
      provider: { name: "deepgram", model: "nova-3", profile: "offline", requestId: "req-1" },
      attempts: 2,
      maxAttempts: 3,
      runAfter: "2026-12-02T12:00:00Z",
      lockedAt: "2026-12-02T12:10:00Z",
      lockedBy: "worker-1",
      startedAt: "2026-12-02T12:00:00Z",
      completedAt: null,
      canceledAt: null,
      errorCode: null,
      errorMessage: null,
      metadata: {},
      result: {
        cachedTranscription: {
          text: "Cached line from earlier attempt.",
          provider: "offline",
          model: "whisper-local",
          segments: [{ startMs: 1000, endMs: 2500, text: "Cached line from earlier attempt." }],
        },
      },
      createdAt: "2026-12-02T12:00:00Z",
      updatedAt: "2026-12-02T12:10:00Z",
    };

    const result = await executeTranscriptionJob(
      {
        supabase,
        job,
        attemptId: "attempt-2",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 5000 },
        effectiveMode: "offline",
        estimatedSeconds: 5,
      },
      {
        transcribeAudio,
        generateMeetingIntelligence: vi.fn(async () => ({
          provider: "fallback" as const,
          model: null,
          rawOutput: null,
          insight: {
            summary: "",
            talkingPoints: [],
            sections: [],
            actionItems: [],
            nextSteps: [],
            documentJson: { type: "doc" as const, content: [] },
          },
        })),
      },
    );

    expect(result).toMatchObject({ ok: true, rawText: "Cached line from earlier attempt." });
    expect(transcribeAudio).not.toHaveBeenCalled();
  });
});

describe("#628 shared walkthrough idempotency key", () => {
  it("matches across different editors for the same recording version and output type", () => {
    const shared = {
      organizationId: "org-1",
      walkthroughId: "walk-shared",
      surface: "transcription" as const,
      source: { table: "audio_recordings", id: "take-1", hash: "v1" },
      target: { table: "transcripts", kind: "raw_and_cleaned" },
      provider: { profile: "cloud" },
    };
    expect(buildAiJobIdempotencyKey({ ...shared, ownerId: "editor-a" })).toBe(
      buildAiJobIdempotencyKey({ ...shared, ownerId: "editor-b" }),
    );
  });
});

describe("#630 transactional cloud minute reservation", () => {
  it("uses DB reservation RPC to reserve, settle, and release minutes", async () => {
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const adminSupabase = {
      rpc: vi.fn((fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        if (fn === "reserve_cloud_transcription_minutes") {
          return {
            maybeSingle: async () => ({
              data: { ok: true, reservation_id: "res-1", reason: null },
              error: null,
            }),
          };
        }
        return Promise.resolve({ data: null, error: null });
      }),
    };
    const userSupabase = {
      from: vi.fn(() => {
        throw new Error("Should not fall back when RPC handles reservation");
      }),
    };

    const reserved = await reserveCloudTranscriptionMinutes({
      userId: "user-rpc",
      billingPlanId: "free",
      requestedSeconds: 60,
      userSupabase,
      adminSupabase,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok || !reserved.reservation) throw new Error("Expected reservation");
    await reserved.reservation.release();

    expect(rpcCalls.map((c) => c.fn)).toEqual([
      "reserve_cloud_transcription_minutes",
      "release_cloud_transcription_minutes",
    ]);
    expect(rpcCalls[1]?.args).toEqual({ p_reservation_id: "res-1" });
  });
});

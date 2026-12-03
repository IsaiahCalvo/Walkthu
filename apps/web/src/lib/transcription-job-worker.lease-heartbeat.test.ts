import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiJobRecord } from "./ai-job-repository";
import {
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "./transcription-job-worker";

// Claude review of PR 640 at 4b0a72da, finding 3: a cloud call can outlast
// the 300 s lease, so the worker renews the lease while the provider works.

function makeSupabase(renewCalls: string[]) {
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
    limit: () => Promise.resolve({ data: [], error: null }),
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
      if (fn === "renew_ai_job_lease") {
        renewCalls.push(new Date().toISOString());
        // Stop right after the provider step: this test only counts renewals.
        return { data: renewCalls.length < 3, error: null };
      }
      return { data: true, error: null };
    }),
  } as unknown as TranscriptionJobSupabase;
}

describe("PR 640 review: lease heartbeat during the provider call", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renews the job lease every minute while a long cloud call runs, then stops", async () => {
    vi.useFakeTimers();
    const renewCalls: string[] = [];
    let finishCall!: () => void;
    const transcribeAudio = vi.fn(
      () =>
        new Promise<{ ok: true; text: string; provider: "cloud"; model: string }>((resolve) => {
          finishCall = () => resolve({ ok: true, text: "Words.", provider: "cloud", model: "nova-3" });
        }),
    );

    const run = executeTranscriptionJob(
      {
        supabase: makeSupabase(renewCalls),
        job: makeJob(),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 600_000 },
        effectiveMode: "cloud",
        estimatedSeconds: 600,
      },
      { transcribeAudio },
    );

    // Seven minutes of provider work: past the 300 s lease.
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    expect(renewCalls.length).toBeGreaterThanOrEqual(6);

    finishCall();
    await vi.advanceTimersByTimeAsync(0);
    await run;
    const afterRun = renewCalls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(renewCalls.length).toBe(afterRun);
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

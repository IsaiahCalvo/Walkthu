import { describe, expect, it, vi } from "vitest";
import {
  completeAiJobAttempt,
  enqueueAiJob,
  failAiJobAttempt,
  type AiJobRecord,
} from "./ai-job-repository";
import { loadAiJobsForWalkthrough, type AiJobStatusRow } from "./ai-job-read-model";
import { reserveCloudTranscriptionMinutes } from "./cloud-transcription-quota";
import {
  buildTranscriptionJobOutputIdentity,
  executeTranscriptionJob,
  type TranscriptionJobSupabase,
} from "./transcription-job-worker";

describe("Finding 4: fence reclaimed attempts across storage and job/attempt updates", () => {
  it("scopes output storage paths by attemptId so a stale attempt cannot overwrite or remove a newer attempt's blobs", () => {
    const base = {
      ownerId: "owner-1",
      walkthroughId: "walk-1",
      recordingId: "rec-1",
      jobId: "job-1",
    };
    const attempt1 = buildTranscriptionJobOutputIdentity({
      ...base,
      attemptId: "attempt-1",
    } as Parameters<typeof buildTranscriptionJobOutputIdentity>[0]);
    const attempt2 = buildTranscriptionJobOutputIdentity({
      ...base,
      attemptId: "attempt-2",
    } as Parameters<typeof buildTranscriptionJobOutputIdentity>[0]);

    expect(attempt1.rawPath).not.toBe(attempt2.rawPath);
    expect(attempt1.cleanedPath).not.toBe(attempt2.cleanedPath);
    expect(attempt1.comparisonBasePath).not.toBe(attempt2.comparisonBasePath);
  });

  it("aborts a reclaimed worker before uploading blobs or mutating job rows when lease renewal fails", async () => {
    const uploads: string[] = [];
    const removals: string[][] = [];
    const updates: Array<{ table: string; patch: Record<string, unknown> }> = [];

    const supabase = {
      from(table: string) {
        const builder = {
          select: () => builder,
          insert: () => Promise.resolve({ error: null }),
          upsert: () => builder,
          update: (patch: Record<string, unknown>) => {
            updates.push({ table, patch });
            return builder;
          },
          eq: () => builder,
          neq: () => builder,
          in: () => builder,
          is: () => builder,
          order: () => builder,
          limit: () => Promise.resolve({ data: [], error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
          then: (resolve: (value: unknown) => unknown) =>
            Promise.resolve({ data: [], error: null }).then(resolve),
        };
        return builder;
      },
      storage: {
        from: () => ({
          download: vi.fn(),
          upload: vi.fn(async (path: string) => {
            uploads.push(path);
            return { error: null };
          }),
          remove: vi.fn(async (paths: string[]) => {
            removals.push(paths);
            return { error: null };
          }),
        }),
      },
      rpc: vi.fn(async (fn: string) => {
        if (fn === "effective_transcript_cleanup_rules") {
          return { data: [], error: null };
        }
        if (fn === "renew_ai_job_lease") {
          return { data: false, error: null };
        }
        return { data: true, error: null };
      }),
    } as unknown as TranscriptionJobSupabase;

    const result = await executeTranscriptionJob(
      {
        supabase,
        job: makeJob({ attempts: 1, lockedBy: "worker-a" }),
        attemptId: "attempt-1",
        ownerId: "owner-1",
        walkthroughId: "walk-1",
        recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 5_000 },
        effectiveMode: "offline",
        estimatedSeconds: 5,
      },
      {
        transcribeAudio: vi.fn(async () => ({
          ok: true as const,
          text: "Stale worker output.",
          provider: "offline" as const,
          model: "whisper-local",
        })),
      },
    );

    expect(result.ok).toBe(false);
    expect(uploads).toEqual([]);
    expect(removals).toEqual([]);
    expect(updates).toEqual([]);
  });

  it("fences completeAiJobAttempt and failAiJobAttempt when the attempt is already closed or job was reclaimed", async () => {
    const attemptEqCalls: Array<[string, unknown]> = [];
    const jobUpdateCalled = vi.fn();

    const makeStatefulMock = () => ({
      from(table: string) {
        if (table === "ai_job_attempts") {
          const filters = new Map<string, unknown>();
          const builder = {
            insert: () => builder,
            update: () => builder,
            eq: (col: string, val: unknown) => {
              attemptEqCalls.push([col, val]);
              filters.set(col, val);
              return builder;
            },
            select: () => builder,
            maybeSingle: async () => {
              // Attempt 1 is already status = 'failed' after worker B reclaimed.
              if (filters.get("status") === "running") {
                return { data: null, error: null };
              }
              return {
                data: {
                  id: "attempt-1",
                  job_id: "job-1",
                  owner_id: "owner-1",
                  organization_id: null,
                  walkthrough_id: "walk-1",
                  surface: "transcription",
                  attempt_number: 1,
                  worker_id: "worker-a",
                  provider_name: null,
                  provider_model: null,
                  provider_request_id: null,
                  status: "failed",
                  error_code: null,
                  error_message: null,
                  started_at: "2026-12-02T12:00:00Z",
                  completed_at: "2026-12-02T12:05:00Z",
                  metadata: {},
                  created_at: "2026-12-02T12:00:00Z",
                  updated_at: "2026-12-02T12:05:00Z",
                },
                error: null,
              };
            },
          };
          return builder;
        }
        return {
          update: () => {
            jobUpdateCalled();
            return {
              eq: function () {
                return this;
              },
              select: function () {
                return this;
              },
              maybeSingle: async () => ({ data: null, error: null }),
            };
          },
          select: () => ({}),
          insert: () => ({}),
        };
      },
    });

    const failRes = await failAiJobAttempt({
      supabase: makeStatefulMock(),
      job: makeJob({ attempts: 1, lockedBy: "worker-a" }),
      attemptId: "attempt-1",
      ownerId: "owner-1",
      errorCode: "unknown",
      errorMessage: "stale failure",
    });
    const completeRes = await completeAiJobAttempt({
      supabase: makeStatefulMock(),
      job: makeJob({ attempts: 1, lockedBy: "worker-a" }),
      attemptId: "attempt-1",
      ownerId: "owner-1",
    });

    expect(failRes.ok).toBe(false);
    expect(completeRes.ok).toBe(false);
    expect(attemptEqCalls).toContainEqual(["status", "running"]);
    expect(jobUpdateCalled).not.toHaveBeenCalled();
  });
});

describe("Finding 5: settle errors are returned and retryable (never silently ignored)", () => {
  it("returns an error when settle RPC fails and allows a subsequent retry to succeed", async () => {
    let settleCalls = 0;
    const adminSupabase = {
      rpc: vi.fn(async (fn: string) => {
        if (fn === "reserve_cloud_transcription_minutes") {
          return {
            data: { ok: true, reservation_id: "res-err-1", reason: null },
            error: null,
          };
        }
        if (fn === "settle_cloud_transcription_minutes") {
          settleCalls += 1;
          if (settleCalls === 1) {
            return {
              data: null,
              error: { code: "57014", message: "statement timeout during settle" },
            };
          }
          return { data: { ok: true, settled: true }, error: null };
        }
        return { data: null, error: null };
      }),
    };
    const userSupabase = {
      from: vi.fn(() => {
        throw new Error("Should not fall back when RPC handles reservation");
      }),
    };

    const reserved = await reserveCloudTranscriptionMinutes({
      userId: "user-settle-err",
      billingPlanId: "free",
      requestedSeconds: 60,
      userSupabase,
      adminSupabase,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok || !reserved.reservation) throw new Error("Expected reservation");

    const firstSettle = await reserved.reservation.settle(60, "job-1");
    expect(firstSettle).toMatchObject({ ok: false });

    // Because the first settle failed, retrying settle MUST actually call the RPC again and succeed.
    const secondSettle = await reserved.reservation.settle(60, "job-1");
    expect(secondSettle).toMatchObject({ ok: true });
    expect(settleCalls).toBe(2);
  });
});

describe("Finding 7: legacy keys and mode changes reuse existing transcription jobs by source+target identity", () => {
  it("reuses a legacy master-era queued job and a completed job from another provider mode", async () => {
    const legacyQueued = makeJobRow({
      id: "job-legacy-queued",
      owner_id: "editor-a",
      status: "queued",
      idempotency_key: "ai:transcription:master-era-owner-scoped-hash",
      source_table: "audio_recordings",
      source_id: "rec-legacy",
      source_hash: "audio.webm:60000:ended:t1",
      target_kind: "raw_and_cleaned",
      provider_profile: "cloud",
    });
    const completedOffline = makeJobRow({
      id: "job-completed-offline",
      owner_id: "editor-a",
      status: "succeeded",
      idempotency_key: "ai:transcription:offline-mode-hash",
      source_table: "audio_recordings",
      source_id: "rec-mode-change",
      source_hash: "audio2.webm:60000:ended:t2",
      target_kind: "raw_and_cleaned",
      provider_profile: "offline",
      completed_at: "2026-12-02T11:00:00Z",
    });
    const rows = [legacyQueued, completedOffline];

    const supabase = {
      from() {
        const filters = new Map<string, unknown>();
        let inFilter: { col: string; vals: unknown[] } | null = null;
        const builder = {
          select: () => builder,
          eq: (col: string, val: unknown) => {
            filters.set(col, val);
            return builder;
          },
          is: (col: string, val: unknown) => {
            filters.set(col, val);
            return builder;
          },
          in: (col: string, vals: unknown[]) => {
            inFilter = { col, vals };
            return builder;
          },
          order: () => builder,
          limit: () => builder,
          maybeSingle: async () => {
            const found = rows.find((row) => {
              const r = row as Record<string, unknown>;
              if (inFilter && !inFilter.vals.includes(r[inFilter.col])) return false;
              return [...filters].every(([k, v]) => r[k] === v);
            });
            return { data: found ?? null, error: null };
          },
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: "23505", message: "duplicate key violates source/target unique index" },
              }),
            }),
          }),
          update: () => builder,
        };
        return builder;
      },
    };

    // 1) Retry legacy queued job with new key shape (no ownerId in key)
    const legacyResult = await enqueueAiJob({
      supabase,
      ownerId: "editor-b",
      walkthroughId: "walk-1",
      surface: "transcription",
      source: {
        table: "audio_recordings",
        id: "rec-legacy",
        hash: "audio.webm:60000:ended:t1",
      },
      target: { table: "transcripts", kind: "raw_and_cleaned" },
      provider: { profile: "cloud" },
    });
    expect(legacyResult).toMatchObject({
      ok: true,
      reused: true,
      job: { id: "job-legacy-queued" },
    });

    // 2) Request completed take under a different provider mode ('cloud' vs 'offline')
    const modeChangeResult = await enqueueAiJob({
      supabase,
      ownerId: "editor-b",
      walkthroughId: "walk-1",
      surface: "transcription",
      source: {
        table: "audio_recordings",
        id: "rec-mode-change",
        hash: "audio2.webm:60000:ended:t2",
      },
      target: { table: "transcripts", kind: "raw_and_cleaned" },
      provider: { profile: "cloud" },
    });
    expect(modeChangeResult).toMatchObject({
      ok: true,
      reused: true,
      job: { id: "job-completed-offline", status: "succeeded" },
    });
  });
});

describe("Finding 8 (read model): exposes recoverability for stuck queued, due retrying, and expired-lease running jobs", () => {
  it("marks stuck queued, due retrying, and expired running jobs as recoverable while keeping active leases non-recoverable", async () => {
    const now = new Date("2026-12-02T12:10:00Z");
    const rows: Array<AiJobStatusRow & { locked_at?: string | null }> = [
      makeStatusRow({
        id: "stuck-queued",
        status: "queued",
        run_after: "2026-12-02T12:00:00Z",
        locked_at: null,
      }),
      makeStatusRow({
        id: "due-retrying",
        status: "retrying",
        attempts: 1,
        run_after: "2026-12-02T12:05:00Z",
        locked_at: null,
      }),
      makeStatusRow({
        id: "expired-running",
        status: "running",
        attempts: 1,
        run_after: "2026-12-02T12:00:00Z",
        locked_at: "2026-12-02T12:00:00Z",
      }),
      makeStatusRow({
        id: "active-running",
        status: "running",
        attempts: 1,
        run_after: "2026-12-02T12:00:00Z",
        locked_at: "2026-12-02T12:09:00Z",
      }),
      makeStatusRow({
        id: "future-retrying",
        status: "retrying",
        attempts: 1,
        run_after: "2026-12-02T12:15:00Z",
        locked_at: null,
      }),
    ];

    const supabase = {
      from: () => ({
        select: () => ({
          eq: function () { return this; },
          order: function () { return this; },
          limit: async () => ({ data: rows, error: null }),
        }),
      }),
    };

    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const loaded = await loadAiJobsForWalkthrough({
        supabase,
        walkthroughId: "walk-1",
        surface: "transcription",
        limit: 5,
      });
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;

      const byId = Object.fromEntries(
        loaded.jobs.map((j) => [j.id, (j as { isRecoverable?: boolean }).isRecoverable]),
      );
      expect(byId).toEqual({
        "stuck-queued": true,
        "due-retrying": true,
        "expired-running": true,
        "active-running": false,
        "future-retrying": false,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Finding 9: preserves cached provider text across terminal post-provider failures and reuses it on retry", () => {
  const cases: Array<
    [string, { cleanupRuleError?: string; publicationError?: string }]
  > = [
    ["correction_load_failed", { cleanupRuleError: "DB error loading corrections" }],
    ["publication_refused", { publicationError: "publication rejected" }],
  ];
  it.each(cases)(
    "saves cached provider text on terminal %s failure and reuses it without calling the provider again",
    async (_label, failureMode) => {
      const savedJobs: Array<Record<string, unknown>> = [];
      let failAttempt = true;

      const supabase = {
        from(table: string) {
          const filters = new Map<string, unknown>();
          let updatePatch: Record<string, unknown> | null = null;
          const builder = {
            select: () => builder,
            insert: () => Promise.resolve({ error: null }),
            upsert: () => builder,
            update: (patch: Record<string, unknown>) => {
              updatePatch = patch;
              return builder;
            },
            eq: (col: string, val: unknown) => {
              filters.set(col, val);
              return builder;
            },
            neq: () => builder,
            in: () => builder,
            is: () => builder,
            order: () => builder,
            limit: () => {
              if (table === "ai_jobs" && filters.get("status") === "failed") {
                return Promise.resolve({ data: savedJobs, error: null });
              }
              return builder;
            },
            maybeSingle: async () => {
              if (table === "ai_jobs" && updatePatch) {
                const updated = {
                  ...makeJobRow({
                    id: String(filters.get("id") ?? "job-1"),
                    source_hash: "hash-post-provider",
                  }),
                  ...updatePatch,
                };
                if (updated.status === "failed") {
                  savedJobs.unshift(updated);
                }
                return { data: updated, error: null };
              }
              if (table === "ai_job_attempts" && updatePatch) {
                return {
                  data: {
                    id: String(filters.get("id") ?? "attempt-1"),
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
                    status: updatePatch.status ?? "failed",
                    error_code: updatePatch.error_code ?? null,
                    error_message: updatePatch.error_message ?? null,
                    started_at: "2026-12-02T12:00:00Z",
                    completed_at: "2026-12-02T12:01:00Z",
                    metadata: {},
                    created_at: "2026-12-02T12:00:00Z",
                    updated_at: "2026-12-02T12:01:00Z",
                  },
                  error: null,
                };
              }
              return { data: null, error: null };
            },
            single: async () => ({
              data: makeJobRow({ id: "meeting-job", surface: "meeting_notes" }),
              error: null,
            }),
            then: (resolve: (value: unknown) => unknown) =>
              Promise.resolve({
                data: table === "ai_jobs" && filters.get("status") === "failed" ? savedJobs : [],
                error: null,
              }).then(resolve),
          };
          return builder;
        },
        storage: {
          from: () => ({
            download: vi.fn(),
            upload: vi.fn(async () => ({ error: null })),
            remove: vi.fn(async () => ({ error: null })),
          }),
        },
        rpc: vi.fn(async (fn: string) => {
          if (fn === "effective_transcript_cleanup_rules") {
            if (failAttempt && failureMode.cleanupRuleError) {
              return { data: null, error: { message: failureMode.cleanupRuleError } };
            }
            return { data: [], error: null };
          }
          if (fn === "publish_transcription_job_outputs_with_cleanup") {
            if (failAttempt && failureMode.publicationError) {
              return { data: null, error: { message: failureMode.publicationError } };
            }
            return { data: true, error: null };
          }
          if (fn === "renew_ai_job_lease") {
            return { data: true, error: null };
          }
          return { data: true, error: null };
        }),
      } as unknown as TranscriptionJobSupabase;

      const transcribeAudio = vi.fn(async () => ({
        ok: true as const,
        text: "Expensive provider output.",
        provider: "cloud" as const,
        providerName: "deepgram",
        model: "nova-3",
        requestId: "req-cached-9",
      }));

      // Attempt 1: provider succeeds, post-provider step fails terminally (status = 'failed').
      const first = await executeTranscriptionJob(
        {
          supabase,
          job: makeJob({
            id: "job-1",
            source: {
              table: "audio_recordings",
              id: "rec-1",
              hash: "hash-post-provider",
              revision: null,
              updatedAt: null,
            },
          }),
          attemptId: "attempt-1",
          ownerId: "owner-1",
          walkthroughId: "walk-1",
          recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 10_000 },
          effectiveMode: "cloud",
          estimatedSeconds: 10,
        },
        { transcribeAudio },
      );

      expect(first.ok).toBe(false);
      expect(transcribeAudio).toHaveBeenCalledTimes(1);
      expect(savedJobs[0]?.result).toMatchObject({
        cachedTranscription: {
          text: "Expensive provider output.",
          provider: "cloud",
          model: "nova-3",
        },
      });

      // Attempt 2: new job row (result: null) retries the same recording version — must reuse cached text!
      failAttempt = false;
      const second = await executeTranscriptionJob(
        {
          supabase,
          job: makeJob({
            id: "job-2",
            result: null,
            source: {
              table: "audio_recordings",
              id: "rec-1",
              hash: "hash-post-provider",
              revision: null,
              updatedAt: null,
            },
          }),
          attemptId: "attempt-2",
          ownerId: "owner-1",
          walkthroughId: "walk-1",
          recording: { id: "rec-1", storage_path: "audio.webm", duration_ms: 10_000 },
          effectiveMode: "cloud",
          estimatedSeconds: 10,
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

      expect(second).toMatchObject({ ok: true, rawText: "Expensive provider output." });
      expect(transcribeAudio).toHaveBeenCalledTimes(1);
    },
  );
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
    provider: { name: null, model: null, profile: "cloud", requestId: null },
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

function makeJobRow(overrides: Record<string, unknown> = {}) {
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
    source_id: "rec-1",
    source_hash: "hash-1",
    source_revision: null,
    source_updated_at: null,
    target_table: "transcripts",
    target_id: null,
    target_kind: "raw_and_cleaned",
    provider_name: null,
    provider_model: null,
    provider_profile: "cloud",
    provider_request_id: null,
    attempts: 0,
    max_attempts: 3,
    run_after: "2026-12-02T12:00:00Z",
    locked_at: null,
    locked_by: null,
    started_at: null,
    completed_at: null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    metadata: {},
    result: null,
    created_at: "2026-12-02T12:00:00Z",
    updated_at: "2026-12-02T12:00:00Z",
    ...overrides,
  };
}

function makeStatusRow(
  overrides: Partial<AiJobStatusRow> & { locked_at?: string | null } = {},
): AiJobStatusRow & { locked_at?: string | null } {
  return {
    id: "job-1",
    walkthrough_id: "walk-1",
    surface: "transcription",
    status: "queued",
    source_table: "audio_recordings",
    source_id: "rec-1",
    target_table: "transcripts",
    target_id: null,
    target_kind: "raw_and_cleaned",
    provider_name: null,
    provider_model: null,
    provider_profile: "cloud",
    attempts: 0,
    max_attempts: 3,
    run_after: "2026-12-02T12:00:00Z",
    locked_at: null,
    started_at: null,
    completed_at: null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    result: null,
    created_at: "2026-12-02T12:00:00Z",
    updated_at: "2026-12-02T12:00:00Z",
    ...overrides,
  };
}

import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdmin: vi.fn(),
  requireUser: vi.fn(),
  run: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({
    walkthroughId: "shared-walk",
    organizationId: "org-1",
  }),
}));
vi.mock("@/lib/transcription-job-worker", () => ({ executeTranscriptionJob: mocks.run }));

import { transcribeWalkthroughAudioAction } from "./transcript-actions";

describe("Finding 6: shared-job retry checks, reserves, and charges the job owner's plan consistently", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("releases editor B's provisional hold and reserves/settles against editor A's account and plan", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");

    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const existingJobRow = {
      id: "job-owned-by-a",
      owner_id: "editor-a",
      organization_id: "org-1",
      walkthrough_id: "shared-walk",
      parent_job_id: null,
      supersedes_job_id: null,
      superseded_by_job_id: null,
      surface: "transcription",
      status: "queued",
      idempotency_key: "legacy-a-key",
      source_table: "audio_recordings",
      source_id: "rec-shared",
      source_hash: "shared.webm:60000:2026-12-02T11:00:00Z:2026-12-02T11:00:01Z",
      source_revision: null,
      source_updated_at: "2026-12-02T11:00:01Z",
      target_table: "transcripts",
      target_id: null,
      target_kind: "raw_and_cleaned",
      provider_name: null,
      provider_model: null,
      provider_profile: "cloud",
      provider_request_id: null,
      attempts: 0,
      max_attempts: 3,
      run_after: "2026-12-02T11:00:00Z",
      locked_at: null,
      locked_by: null,
      started_at: null,
      completed_at: null,
      canceled_at: null,
      error_code: null,
      error_message: null,
      metadata: { billingPlanId: "free" },
      result: null,
      created_at: "2026-12-02T11:00:00Z",
      updated_at: "2026-12-02T11:00:00Z",
    };

    mocks.requireUser.mockResolvedValue({
      id: "editor-b",
      accountPlan: "pro",
      billingPlanId: "pro_50",
    });

    mocks.createClient.mockResolvedValue({
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          gte() { return this; },
          async maybeSingle() {
            if (table === "audio_recordings") {
              return {
                data: {
                  id: "rec-shared",
                  walkthrough_id: "shared-walk",
                  storage_path: "shared.webm",
                  ended_at: "2026-12-02T11:00:00Z",
                  duration_ms: 60_000,
                  updated_at: "2026-12-02T11:00:01Z",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          then(resolve: (value: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
      },
    });

    let resCounter = 0;
    mocks.createAdmin.mockReturnValue({
      auth: {
        admin: {
          getUserById: vi.fn(async (id: string) => ({
            data: {
              user: {
                id,
                email: `${id}@example.com`,
                user_metadata: {},
                app_metadata: { account_plan: "free", billing_plan_id: "free" },
              },
            },
            error: null,
          })),
        },
      },
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          gte() { return this; },
          order() { return this; },
          limit() { return this; },
          async maybeSingle() {
            if (table === "ai_jobs") return { data: existingJobRow, error: null };
            return { data: null, error: null };
          },
          then(resolve: (value: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
      },
      rpc(fn: string, args: Record<string, unknown>) {
        rpcCalls.push({ fn, args });
        if (fn === "reserve_cloud_transcription_minutes") {
          resCounter += 1;
          // Editor A (free plan, 3600s cap) is already at limit -> deny Editor A!
          if (args.p_owner_id === "editor-a") {
            return {
              maybeSingle: async () => ({
                data: {
                  ok: false,
                  reservation_id: null,
                  reason: "Monthly cloud transcription limit reached for this plan.",
                },
                error: null,
              }),
            };
          }
          return {
            maybeSingle: async () => ({
              data: { ok: true, reservation_id: `res-${resCounter}`, reason: null },
              error: null,
            }),
          };
        }
        if (fn === "claim_ai_job") {
          return {
            maybeSingle: async () => ({
              data: {
                job: { ...existingJobRow, status: "running", attempts: 1 },
                attempt: { id: "attempt-1" },
              },
              error: null,
            }),
          };
        }
        return Promise.resolve({ data: { ok: true }, error: null });
      },
    });

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "shared-walk",
      recordingId: "rec-shared",
      mode: "cloud",
    });

    // Editor B must NOT be able to bypass Editor A's exhausted free-plan cap!
    expect(result).toEqual({
      ok: false,
      reason: "Monthly cloud transcription limit reached for this plan.",
    });
    expect(mocks.run).not.toHaveBeenCalled();

    // Editor B's provisional reservation was released, and Editor A was checked under free cap (3600s).
    const reserveForA = rpcCalls.find(
      (c) =>
        c.fn === "reserve_cloud_transcription_minutes" &&
        c.args.p_owner_id === "editor-a",
    );
    expect(reserveForA?.args).toMatchObject({
      p_owner_id: "editor-a",
      p_monthly_limit_seconds: 3600,
    });
    // Codex recheck 3: editor B's own plan is never checked or reserved for
    // editor A's job.
    expect(
      rpcCalls.some(
        (c) =>
          c.fn === "reserve_cloud_transcription_minutes" &&
          c.args.p_owner_id === "editor-b",
      ),
    ).toBe(false);
  });

  it("reserves and settles under editor A when editor B recovers editor A's cloud job and editor A has room", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");

    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const existingJobRow = {
      id: "job-owned-by-a-ok",
      owner_id: "editor-a",
      organization_id: "org-1",
      walkthrough_id: "shared-walk",
      parent_job_id: null,
      supersedes_job_id: null,
      superseded_by_job_id: null,
      surface: "transcription",
      status: "queued",
      idempotency_key: "legacy-a-key-ok",
      source_table: "audio_recordings",
      source_id: "rec-shared-ok",
      source_hash: "shared-ok.webm:60000:2026-12-02T11:00:00Z:2026-12-02T11:00:01Z",
      source_revision: null,
      source_updated_at: "2026-12-02T11:00:01Z",
      target_table: "transcripts",
      target_id: null,
      target_kind: "raw_and_cleaned",
      provider_name: null,
      provider_model: null,
      provider_profile: "cloud",
      provider_request_id: null,
      attempts: 0,
      max_attempts: 3,
      run_after: "2026-12-02T11:00:00Z",
      locked_at: null,
      locked_by: null,
      started_at: null,
      completed_at: null,
      canceled_at: null,
      error_code: null,
      error_message: null,
      metadata: { billingPlanId: "free" },
      result: null,
      created_at: "2026-12-02T11:00:00Z",
      updated_at: "2026-12-02T11:00:00Z",
    };

    mocks.requireUser.mockResolvedValue({
      id: "editor-b",
      accountPlan: "pro",
      billingPlanId: "pro_50",
    });

    mocks.createClient.mockResolvedValue({
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          gte() { return this; },
          async maybeSingle() {
            if (table === "audio_recordings") {
              return {
                data: {
                  id: "rec-shared-ok",
                  walkthrough_id: "shared-walk",
                  storage_path: "shared-ok.webm",
                  ended_at: "2026-12-02T11:00:00Z",
                  duration_ms: 60_000,
                  updated_at: "2026-12-02T11:00:01Z",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          then(resolve: (value: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
      },
    });

    mocks.createAdmin.mockReturnValue({
      auth: {
        admin: {
          getUserById: vi.fn(async (id: string) => ({
            data: {
              user: {
                id,
                email: `${id}@example.com`,
                user_metadata: {},
                app_metadata: { account_plan: "free", billing_plan_id: "free" },
              },
            },
            error: null,
          })),
        },
      },
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          gte() { return this; },
          order() { return this; },
          limit() { return this; },
          async maybeSingle() {
            if (table === "ai_jobs") return { data: existingJobRow, error: null };
            return { data: null, error: null };
          },
          then(resolve: (value: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
      },
      rpc(fn: string, args: Record<string, unknown>) {
        rpcCalls.push({ fn, args });
        if (fn === "reserve_cloud_transcription_minutes") {
          return {
            maybeSingle: async () => ({
              data: {
                ok: true,
                reservation_id: `res-${String(args.p_owner_id)}`,
                reason: null,
              },
              error: null,
            }),
          };
        }
        if (fn === "claim_ai_job") {
          return {
            maybeSingle: async () => ({
              data: {
                job: { ...existingJobRow, status: "running", attempts: 1 },
                attempt: { id: "attempt-1" },
              },
              error: null,
            }),
          };
        }
        return Promise.resolve({ data: { ok: true, settled: true }, error: null });
      },
    });

    mocks.run.mockResolvedValue({
      ok: true,
      rawTranscriptId: "raw-1",
      cleanedTranscriptId: "clean-1",
      rawText: "Recovered",
      cleanedText: "Recovered",
      actionItems: [],
      actionItemCount: 0,
      transcriptionProvider: "cloud",
      transcriptionModel: "nova-3",
      aiJobId: "job-owned-by-a-ok",
      aiJobStatus: "succeeded",
      meetingNotesJobId: null,
      meetingNotesStatus: null,
    });

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "shared-walk",
      recordingId: "rec-shared-ok",
      mode: "cloud",
    });

    expect(result).toMatchObject({ ok: true, aiJobId: "job-owned-by-a-ok" });
    expect(mocks.run).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "editor-a",
      }),
    );
    // Codex recheck 3: editor B's own plan is never reserved for editor A's job.
    expect(
      rpcCalls.some(
        (c) =>
          c.fn === "reserve_cloud_transcription_minutes" &&
          c.args.p_owner_id === "editor-b",
      ),
    ).toBe(false);
    expect(rpcCalls).toContainEqual(
      expect.objectContaining({
        fn: "settle_cloud_transcription_minutes",
        args: expect.objectContaining({
          p_reservation_id: "res-editor-a",
          p_ai_job_id: "job-owned-by-a-ok",
        }),
      }),
    );
  });

  it("Finding 5 (action): retries settle on error and does not release the hold if settlement keeps failing", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");

    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const jobRow = {
      id: "job-settle-fail",
      owner_id: "owner-1",
      organization_id: "org-1",
      walkthrough_id: "shared-walk",
      parent_job_id: null,
      supersedes_job_id: null,
      superseded_by_job_id: null,
      surface: "transcription",
      status: "queued",
      idempotency_key: "key-settle-fail",
      source_table: "audio_recordings",
      source_id: "rec-settle-fail",
      source_hash: "settle.webm:60000:2026-12-02T11:00:00Z:2026-12-02T11:00:01Z",
      source_revision: null,
      source_updated_at: "2026-12-02T11:00:01Z",
      target_table: "transcripts",
      target_id: null,
      target_kind: "raw_and_cleaned",
      provider_name: null,
      provider_model: null,
      provider_profile: "cloud",
      provider_request_id: null,
      attempts: 0,
      max_attempts: 3,
      run_after: "2026-12-02T11:00:00Z",
      locked_at: null,
      locked_by: null,
      started_at: null,
      completed_at: null,
      canceled_at: null,
      error_code: null,
      error_message: null,
      metadata: {},
      result: null,
      created_at: "2026-12-02T11:00:00Z",
      updated_at: "2026-12-02T11:00:00Z",
    };

    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      accountPlan: "free",
      billingPlanId: "free",
    });
    mocks.createClient.mockResolvedValue({
      from(table: string) {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          gte() { return this; },
          async maybeSingle() {
            if (table === "audio_recordings") {
              return {
                data: {
                  id: "rec-settle-fail",
                  walkthrough_id: "shared-walk",
                  storage_path: "settle.webm",
                  ended_at: "2026-12-02T11:00:00Z",
                  duration_ms: 60_000,
                  updated_at: "2026-12-02T11:00:01Z",
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          then(resolve: (value: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
      },
    });
    mocks.createAdmin.mockReturnValue({
      from() {
        return {
          select() { return this; },
          eq() { return this; },
          in() { return this; },
          is() { return this; },
          order() { return this; },
          limit() { return this; },
          insert() { return this; },
          async maybeSingle() { return { data: null, error: null }; },
          async single() { return { data: jobRow, error: null }; },
        };
      },
      rpc(fn: string, args: Record<string, unknown>) {
        rpcCalls.push({ fn, args });
        if (fn === "reserve_cloud_transcription_minutes") {
          return {
            maybeSingle: async () => ({
              data: { ok: true, reservation_id: "res-sticky", reason: null },
              error: null,
            }),
          };
        }
        if (fn === "claim_ai_job") {
          return {
            maybeSingle: async () => ({
              data: {
                job: { ...jobRow, status: "running", attempts: 1 },
                attempt: { id: "attempt-1" },
              },
              error: null,
            }),
          };
        }
        if (fn === "settle_cloud_transcription_minutes") {
          return Promise.resolve({
            data: null,
            error: { code: "57014", message: "settle failed" },
          });
        }
        return Promise.resolve({ data: null, error: null });
      },
    });
    mocks.run.mockResolvedValue({
      ok: true,
      rawTranscriptId: "raw-1",
      cleanedTranscriptId: "clean-1",
      rawText: "Done",
      cleanedText: "Done",
      actionItems: [],
      actionItemCount: 0,
      transcriptionProvider: "cloud",
      transcriptionModel: "nova-3",
      aiJobId: "job-settle-fail",
      aiJobStatus: "succeeded",
      meetingNotesJobId: null,
      meetingNotesStatus: null,
    });

    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await transcribeWalkthroughAudioAction({
        walkthroughId: "shared-walk",
        recordingId: "rec-settle-fail",
        mode: "cloud",
      });
    } finally {
      warn.mockRestore();
    }

    const settleCalls = rpcCalls.filter(
      (c) => c.fn === "settle_cloud_transcription_minutes",
    );
    const releaseCalls = rpcCalls.filter(
      (c) => c.fn === "release_cloud_transcription_minutes",
    );
    expect(settleCalls.length).toBeGreaterThanOrEqual(2);
    expect(releaseCalls).toHaveLength(0);
  });
});

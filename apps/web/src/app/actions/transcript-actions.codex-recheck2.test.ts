import { afterEach, describe, expect, it, vi } from "vitest";

// Codex recheck of PR 637 at b47c7659, findings 1 to 3 (action side).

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

function jobRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "job-a",
    owner_id: "editor-a",
    organization_id: "org-1",
    walkthrough_id: "shared-walk",
    parent_job_id: null,
    supersedes_job_id: null,
    superseded_by_job_id: null,
    surface: "transcription",
    status: "queued",
    idempotency_key: "key-a",
    source_table: "audio_recordings",
    source_id: "rec-1",
    source_hash: "take.webm:60000:2026-12-02T11:00:00Z:2026-12-02T11:00:01Z",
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
    ...overrides,
  };
}

function userClient() {
  return {
    from(table: string) {
      const query = {
        select() { return query; },
        eq() { return query; },
        in() { return query; },
        is() { return query; },
        gte() { return query; },
        async maybeSingle() {
          if (table === "audio_recordings") {
            return {
              data: {
                id: "rec-1",
                walkthrough_id: "shared-walk",
                storage_path: "take.webm",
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
      return query;
    },
  };
}

// Mirrors supabase-js GoTrueAdminApi: the method reads this.fetch.
class FakeAdminAuth {
  fetch = vi.fn(async (id: string) => ({
    user: {
      id,
      email: `${id}@example.com`,
      user_metadata: {},
      app_metadata: { account_plan: "pro", billing_plan_id: "pro_50" },
    },
  }));
  async getUserById(id: string) {
    const body = await this.fetch(id);
    return { data: body, error: null };
  }
}

type RpcCall = { fn: string; args: Record<string, unknown> };

function adminClient(options: {
  row: Record<string, unknown>;
  rpcCalls: RpcCall[];
  claimOk?: boolean;
  refuseOwner?: string;
}) {
  return {
    auth: { admin: new FakeAdminAuth() },
    from() {
      const query = {
        select() { return query; },
        eq() { return query; },
        neq() { return query; },
        in() { return query; },
        is() { return query; },
        gte() { return query; },
        order() { return query; },
        limit() { return query; },
        async maybeSingle() {
          return { data: options.row, error: null };
        },
        then(resolve: (value: unknown) => void) {
          resolve({ data: [], count: 0, error: null });
        },
      };
      return query;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      options.rpcCalls.push({ fn, args });
      let data: unknown = { ok: true };
      if (fn === "reserve_cloud_transcription_minutes") {
        data =
          args.p_owner_id === options.refuseOwner
            ? { ok: false, reservation_id: null, reason: "Monthly cloud transcription limit reached for this plan." }
            : { ok: true, reservation_id: `hold-${String(args.p_owner_id)}`, reason: null };
      } else if (fn === "claim_ai_job") {
        data =
          options.claimOk === false
            ? null
            : {
                job: { ...options.row, status: "running", attempts: 1, locked_at: "2026-12-02T12:00:00Z" },
                attempt: { id: "attempt-1" },
              };
      } else if (fn === "settle_cloud_transcription_minutes") {
        data = { ok: true, settled: true, usage_recorded: true, reason: null };
      }
      const response = { data, error: null };
      return {
        maybeSingle: async () => response,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(response).then(resolve),
      };
    },
  };
}

const cloudSuccess = {
  ok: true,
  rawTranscriptId: "raw-1",
  cleanedTranscriptId: "clean-1",
  rawText: "Words",
  cleanedText: "Words",
  actionItems: [],
  actionItemCount: 0,
  transcriptionProvider: "cloud",
  transcriptionProviderName: "deepgram",
  transcriptionModel: "nova-3",
  transcriptionRequestId: "req-1",
  aiJobId: "job-a",
  aiJobStatus: "succeeded",
  meetingNotesJobId: null,
  meetingNotesStatus: null,
};

describe("PR 637 Codex recheck 2: action", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  function stubCloud() {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");
  }

  it("3: a shared cloud retry loads the owner's plan through the real SDK shape and ignores the editor's full plan", async () => {
    stubCloud();
    const rpcCalls: RpcCall[] = [];
    mocks.requireUser.mockResolvedValue({ id: "editor-b", accountPlan: "free", billingPlanId: "free" });
    mocks.createClient.mockResolvedValue(userClient());
    mocks.createAdmin.mockReturnValue(
      adminClient({ row: jobRow(), rpcCalls, refuseOwner: "editor-b" }),
    );
    mocks.run.mockResolvedValue(cloudSuccess);

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "shared-walk",
      recordingId: "rec-1",
      mode: "cloud",
    });

    expect(result).toMatchObject({ ok: true, aiJobId: "job-a" });
    const reserves = rpcCalls.filter((c) => c.fn === "reserve_cloud_transcription_minutes");
    expect(reserves.map((c) => c.args.p_owner_id)).toEqual(["editor-a"]);
    expect(rpcCalls.some((c) => c.fn === "claim_ai_job")).toBe(true);
    expect(mocks.run).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "editor-a" }));
  });

  it("1: links the hold to the job only after winning the claim, with the claimed attempt", async () => {
    stubCloud();
    const rpcCalls: RpcCall[] = [];
    mocks.requireUser.mockResolvedValue({ id: "editor-a", accountPlan: "pro", billingPlanId: "pro_50" });
    mocks.createClient.mockResolvedValue(userClient());
    mocks.createAdmin.mockReturnValue(adminClient({ row: jobRow(), rpcCalls }));
    mocks.run.mockResolvedValue(cloudSuccess);

    await transcribeWalkthroughAudioAction({ walkthroughId: "shared-walk", recordingId: "rec-1", mode: "cloud" });

    const names = rpcCalls.map((c) => c.fn);
    const claimAt = names.indexOf("claim_ai_job");
    const attachAt = names.indexOf("attach_cloud_transcription_reservation_job");
    expect(claimAt).toBeGreaterThanOrEqual(0);
    expect(attachAt).toBeGreaterThan(claimAt);
    expect(rpcCalls[attachAt]?.args).toMatchObject({
      p_reservation_id: "hold-editor-a",
      p_ai_job_id: "job-a",
      p_attempt_id: "attempt-1",
    });
  });

  it("1: a request that loses the claim never links its hold and releases only its own", async () => {
    stubCloud();
    const rpcCalls: RpcCall[] = [];
    mocks.requireUser.mockResolvedValue({ id: "editor-a", accountPlan: "pro", billingPlanId: "pro_50" });
    mocks.createClient.mockResolvedValue(userClient());
    mocks.createAdmin.mockReturnValue(adminClient({ row: jobRow(), rpcCalls, claimOk: false }));

    const result = await transcribeWalkthroughAudioAction({ walkthroughId: "shared-walk", recordingId: "rec-1", mode: "cloud" });

    expect(result.ok).toBe(false);
    expect(rpcCalls.some((c) => c.fn === "attach_cloud_transcription_reservation_job")).toBe(false);
    const releases = rpcCalls.filter((c) => c.fn === "release_cloud_transcription_minutes");
    expect(releases.map((c) => c.args.p_reservation_id)).toEqual(["hold-editor-a"]);
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it("2: the action's settlement carries the usage row, never a bare settle", async () => {
    stubCloud();
    const rpcCalls: RpcCall[] = [];
    mocks.requireUser.mockResolvedValue({ id: "editor-a", accountPlan: "pro", billingPlanId: "pro_50" });
    mocks.createClient.mockResolvedValue(userClient());
    mocks.createAdmin.mockReturnValue(adminClient({ row: jobRow(), rpcCalls }));
    // The worker's own settlement and fallback insert both failed.
    mocks.run.mockResolvedValue(cloudSuccess);

    await transcribeWalkthroughAudioAction({ walkthroughId: "shared-walk", recordingId: "rec-1", mode: "cloud" });

    const settles = rpcCalls.filter((c) => c.fn === "settle_cloud_transcription_minutes");
    expect(settles.length).toBeGreaterThan(0);
    for (const call of settles) {
      expect(call.args).toMatchObject({
        p_reservation_id: "hold-editor-a",
        p_ai_job_id: "job-a",
        p_source_table: "audio_recordings",
        p_source_id: "rec-1",
      });
    }
  });
});

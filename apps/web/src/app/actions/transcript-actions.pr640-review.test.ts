import { afterEach, describe, expect, it, vi } from "vitest";

// Claude review of PR 640 at 4b0a72da, finding 2 (action side): the job that
// runs must be billed to its own owner even when it is not the one the
// lookup found.

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdmin: vi.fn(),
  requireUser: vi.fn(),
  run: vi.fn(),
  lookup: vi.fn(),
  enqueue: vi.fn(),
  claim: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "shared-walk", organizationId: "org-1" }),
}));
vi.mock("@/lib/transcription-job-worker", () => ({ executeTranscriptionJob: mocks.run }));
vi.mock("@/lib/ai-job-reuse-lookup", () => ({ findReusableTranscriptionJob: mocks.lookup }));
vi.mock("@/lib/ai-job-repository", () => ({ enqueueAiJob: mocks.enqueue, claimAiJob: mocks.claim }));

import { transcribeWalkthroughAudioAction } from "./transcript-actions";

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

function adminClient(rpcCalls: RpcCall[]) {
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
        async maybeSingle() { return { data: null, error: null }; },
        then(resolve: (value: unknown) => void) {
          resolve({ data: [], count: 0, error: null });
        },
      };
      return query;
    },
    rpc(fn: string, args: Record<string, unknown>) {
      rpcCalls.push({ fn, args });
      let data: unknown = { ok: true };
      if (fn === "reserve_cloud_transcription_minutes") {
        data = { ok: true, reservation_id: `hold-${String(args.p_owner_id)}`, reason: null };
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

function job(id: string, ownerId: string, status = "queued") {
  return {
    id,
    ownerId,
    organizationId: "org-1",
    walkthroughId: "shared-walk",
    status,
    attempts: status === "running" ? 1 : 0,
    maxAttempts: 3,
    runAfter: "2026-12-02T11:00:00Z",
    lockedAt: status === "running" ? "2026-12-02T12:00:00Z" : null,
    metadata: {},
    result: null,
    provider: { name: null, model: null, profile: "cloud", requestId: null },
  };
}

describe("PR 640 review: action bills the owner of the job that runs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("moves billing to the editor when the looked-up job ended and the enqueue made a new one", async () => {
    vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
    vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");
    const rpcCalls: RpcCall[] = [];
    mocks.requireUser.mockResolvedValue({ id: "editor-b", accountPlan: "pro", billingPlanId: "pro_50" });
    mocks.createClient.mockResolvedValue(userClient());
    mocks.createAdmin.mockReturnValue(adminClient(rpcCalls));
    // The lookup saw editor A's job; by the enqueue it had failed for good.
    mocks.lookup.mockResolvedValue({ id: "job-a", ownerId: "editor-a", metadata: {} });
    mocks.enqueue.mockResolvedValue({ ok: true, job: job("job-b", "editor-b"), reused: false });
    mocks.claim.mockResolvedValue({
      ok: true,
      job: job("job-b", "editor-b", "running"),
      attempt: { id: "attempt-b" },
    });
    mocks.run.mockResolvedValue({
      ok: true,
      transcriptionProvider: "cloud",
      transcriptionProviderName: "deepgram",
      transcriptionModel: "nova-3",
      transcriptionRequestId: "req-b",
      aiJobId: "job-b",
    });

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "shared-walk",
      recordingId: "rec-1",
      mode: "cloud",
    });

    expect(result).toMatchObject({ ok: true });
    const attach = rpcCalls.find((c) => c.fn === "attach_cloud_transcription_reservation_job");
    expect(attach?.args).toMatchObject({ p_reservation_id: "hold-editor-b", p_ai_job_id: "job-b" });
    const releases = rpcCalls.filter((c) => c.fn === "release_cloud_transcription_minutes");
    expect(releases.map((c) => c.args.p_reservation_id)).toContain("hold-editor-a");
    for (const settle of rpcCalls.filter((c) => c.fn === "settle_cloud_transcription_minutes")) {
      expect(settle.args.p_reservation_id).toBe("hold-editor-b");
    }
    expect(mocks.run).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "editor-b" }));
  });
});

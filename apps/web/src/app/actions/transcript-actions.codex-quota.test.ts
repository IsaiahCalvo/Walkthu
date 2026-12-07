import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  enqueue: vi.fn(),
  claim: vi.fn(),
  run: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "owner-test", accountPlan: "free", billingPlanId: "free" }),
}));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "walk-test" }),
}));
vi.mock("@/lib/ai-job-repository", () => ({
  enqueueAiJob: mocks.enqueue,
  claimAiJob: mocks.claim,
}));
vi.mock("@/lib/transcription-job-worker", () => ({ executeTranscriptionJob: mocks.run }));

import { transcribeWalkthroughAudioAction } from "./transcript-actions";

afterEach(() => vi.unstubAllEnvs());

it("does not admit a second cloud job against minutes already needed by the first", async () => {
  vi.stubEnv("WALKTHROUGH_CLOUD_AI_ENABLED", "true");
  vi.stubEnv("WALKTHROUGH_DISABLE_CLOUD_AI", "false");
  vi.stubEnv("WALKTHROUGH_AI_MAX_ACTIVE_JOBS_PER_USER", "2");
  vi.stubEnv("WALKTHROUGH_AI_MAX_JOBS_PER_HOUR_PER_USER", "8");
  vi.stubEnv("WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY", "10800");

  let secondsUsedThisMonth = 3500;
  mocks.createClient.mockResolvedValue({
    from(table: string) {
      if (table === "audio_recordings") {
        let id: string;
        return {
          select() { return this; },
          eq(column: string, value: string) {
            if (column === "id") id = value;
            return this;
          },
          is() { return this; },
          async maybeSingle() {
            return { data: {
              id,
              storage_path: id + ".webm",
              ended_at: "2026-12-02T10:00:00Z",
              duration_ms: 60_000,
              updated_at: "2026-12-02T10:00:00Z",
            }, error: null };
          },
        };
      }
      if (table !== "billing_usage_events" && table !== "ai_jobs") {
        throw new Error("Unexpected table " + table);
      }
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        gte() { return this; },
        then(resolve: (value: unknown) => void) {
          resolve(table === "billing_usage_events"
            ? { data: [{ quantity: secondsUsedThisMonth }], error: null }
            : { count: mocks.run.mock.calls.length, error: null });
        },
      };
    },
  });
  mocks.enqueue.mockImplementation(async ({ source }) => ({
    ok: true, reused: false, job: { id: source.id },
  }));
  mocks.claim.mockImplementation(async ({ jobId }) => ({
    ok: true, job: { id: jobId }, attempt: { id: jobId + "-attempt" },
  }));

  let firstEntered!: () => void;
  const providerStarted = new Promise<void>((resolve) => { firstEntered = resolve; });
  let finishFirst!: () => void;
  const finishGate = new Promise<void>((resolve) => { finishFirst = resolve; });
  mocks.run.mockImplementation(async ({ recording, estimatedSeconds }) => {
    if (recording.id === "take-a") {
      firstEntered();
      await finishGate;
    }
    secondsUsedThisMonth += estimatedSeconds;
    return { ok: true };
  });

  const request = { walkthroughId: "walk-test", mode: "cloud" } as const;
  const first = transcribeWalkthroughAudioAction({ ...request, recordingId: "take-a" });
  await providerStarted;
  const second = await transcribeWalkthroughAudioAction({ ...request, recordingId: "take-b" })
    .finally(finishFirst);
  expect(await first).toMatchObject({ ok: true });

  expect({ secondAccepted: second.ok, secondsUsedThisMonth }).toEqual({
    secondAccepted: false,
    secondsUsedThisMonth: 3560,
  });
});

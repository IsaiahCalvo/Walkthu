import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdmin: vi.fn(),
  run: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "owner-test", accountPlan: "free", billingPlanId: "free" }),
}));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: async () => ({ walkthroughId: "walk-test" }),
}));
vi.mock("@/lib/transcription-job-worker", () => ({ executeTranscriptionJob: mocks.run }));

import { transcribeWalkthroughAudioAction } from "./transcript-actions";

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("can retry an already queued transcription when the first claim failed", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T12:00:00Z"));
  const request = { walkthroughId: "walk-test", recordingId: "take-test", mode: "offline" } as const;
  const recording = {
    id: request.recordingId,
    storage_path: "audio.webm",
    ended_at: "2026-12-02T11:00:00Z",
    duration_ms: 1000,
    updated_at: "2026-12-02T11:00:00Z",
  };

  const recordingQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(async () => ({ data: recording, error: null })),
  };
  mocks.createClient.mockResolvedValue({ from: () => recordingQuery });

  let row: Record<string, unknown> | null = null;
  const aiJobs = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    insert: vi.fn((input: Record<string, unknown>) => {
      row = { ...input, id: "job-test", attempts: 0, created_at: new Date().toISOString() };
      return aiJobs;
    }),
    maybeSingle: vi.fn(async () => ({ data: row, error: null })),
    single: vi.fn(async () => ({ data: row, error: null })),
  };
  const claim = vi.fn()
    .mockResolvedValueOnce({ data: null, error: { message: "Temporary database timeout" } })
    .mockImplementation(async () => ({
      data: { job: { ...row, status: "running", attempts: 1 }, attempt: { id: "attempt-test" } },
      error: null,
    }));
  mocks.createAdmin.mockReturnValue({ from: () => aiJobs, rpc: () => ({ maybeSingle: claim }) });
  mocks.run.mockResolvedValue({ ok: true, aiJobId: "job-test" });

  const first = await transcribeWalkthroughAudioAction(request);
  expect(first).toMatchObject({ ok: false });
  expect(row).toMatchObject({ status: "queued" });
  expect(aiJobs.insert).toHaveBeenCalledTimes(1);
  expect(claim).toHaveBeenCalledTimes(1);
  expect(mocks.run).not.toHaveBeenCalled();

  vi.setSystemTime(new Date("2026-12-02T12:10:00Z"));
  const retry = await transcribeWalkthroughAudioAction(request);
  expect({ reply: retry, attemptsRun: mocks.run.mock.calls.length }).toMatchObject({
    reply: { ok: true, aiJobId: "job-test" },
    attemptsRun: 1,
  });
});

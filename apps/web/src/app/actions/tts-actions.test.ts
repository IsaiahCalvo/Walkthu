import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  assertPaidAiTextUsageAllowed: vi.fn(),
  enqueueTtsJob: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createSupabaseAdminClient,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/paid-ai-guard", () => ({
  assertPaidAiTextUsageAllowed: mocks.assertPaidAiTextUsageAllowed,
}));

vi.mock("@/lib/tts-job-repository", () => ({
  enqueueTtsJob: mocks.enqueueTtsJob,
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import { enqueueTtsAction } from "./tts-actions";

describe("enqueueTtsAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uses the server admin client for TTS job writes after walkthrough access resolves", async () => {
    const supabase = createTtsActionSupabaseMock();
    const adminSupabase = createTtsActionSupabaseMock();
    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      displayName: null,
      accountPlan: "developer",
      billingPlanId: "developer",
      preferences: {},
    });
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);
    mocks.authorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "owner-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
    mocks.assertPaidAiTextUsageAllowed.mockResolvedValue({ ok: true });
    mocks.enqueueTtsJob.mockResolvedValue({
      ok: true,
      reused: false,
      job: { id: "tts-job-1", status: "queued" },
      identity: {
        idempotencyKey: "tts-key-1",
        anchorHash: "anchor-hash",
        sourceTextHash: "source-text-hash",
        voiceId: "voice-1",
      },
    });

    const result = await enqueueTtsAction({
      walkthroughId: "walk-1",
      anchor: { kind: "document", walkthroughId: "walk-1" },
      sourceText: "Read this aloud.",
      source: { table: "transcripts", id: "transcript-1" },
      provider: { name: "openai", model: "tts-1", profile: "fast" },
      voiceId: "voice-1",
    });

    expect(result).toEqual({
      ok: true,
      aiJobId: "tts-job-1",
      aiJobStatus: "queued",
      reused: false,
      idempotencyKey: "tts-key-1",
      anchorHash: "anchor-hash",
      sourceTextHash: "source-text-hash",
    });
    expect(mocks.enqueueTtsJob).toHaveBeenCalledWith(
      expect.objectContaining({
        supabase: adminSupabase,
        ownerId: "owner-1",
        walkthroughId: "walk-1",
      }),
    );
  });

  it("blocks TTS before enqueueing when the paid AI guard denies it", async () => {
    const supabase = createTtsActionSupabaseMock();
    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      displayName: null,
      accountPlan: "developer",
      billingPlanId: "developer",
      preferences: {},
    });
    mocks.createClient.mockResolvedValue(supabase);
    mocks.authorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "owner-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
    mocks.assertPaidAiTextUsageAllowed.mockResolvedValue({
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    });

    const result = await enqueueTtsAction({
      walkthroughId: "walk-1",
      anchor: { kind: "document", walkthroughId: "walk-1" },
      sourceText: "Read this aloud.",
      source: { table: "transcripts", id: "transcript-1" },
      provider: { name: "openai", model: "tts-1", profile: "fast" },
      voiceId: "voice-1",
    });

    expect(result).toEqual({
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    });
    expect(mocks.assertPaidAiTextUsageAllowed).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "owner-1",
        feature: "tts",
        mode: "cloud",
        requestedCharacters: "Read this aloud.".length,
      }),
    );
    expect(mocks.createSupabaseAdminClient).not.toHaveBeenCalled();
    expect(mocks.enqueueTtsJob).not.toHaveBeenCalled();
  });
});

function createTtsActionSupabaseMock() {
  const inserts: Record<string, unknown[]> = {};
  return {
    inserts,
    from(table: string) {
      const maybeSingle = vi.fn(async () => ({
        data:
          table === "walkthroughs"
            ? { id: "walk-1", organization_id: null }
            : null,
        error: null,
      }));
      const builder = {
        eq: vi.fn(() => builder),
        is: vi.fn(() => builder),
        maybeSingle,
      };
      return {
        insert: vi.fn(async (row: unknown) => {
          inserts[table] = [...(inserts[table] ?? []), row];
          return { error: null };
        }),
        select: vi.fn(() => builder),
      };
    },
  };
}

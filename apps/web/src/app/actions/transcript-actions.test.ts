import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  assertPaidAiUsageAllowed: vi.fn(),
  enqueueAiJob: vi.fn(),
  claimAiJob: vi.fn(),
  executeTranscriptionJob: vi.fn(),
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
  assertPaidAiUsageAllowed: mocks.assertPaidAiUsageAllowed,
}));

vi.mock("@/lib/ai-job-repository", () => ({
  enqueueAiJob: mocks.enqueueAiJob,
  claimAiJob: mocks.claimAiJob,
}));

vi.mock("@/lib/transcription-job-worker", () => ({
  executeTranscriptionJob: mocks.executeTranscriptionJob,
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import {
  transcribeWalkthroughAudioAction,
  updateTranscriptCuesAction,
} from "./transcript-actions";

describe("updateTranscriptCuesAction", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("increments transcript revision and marks downstream meeting notes stale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-30T00:00:00Z"));
    const supabase = createTranscriptActionSupabaseMock();
    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      displayName: null,
      accountPlan: "free",
      billingPlanId: "free",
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      cues: [{ startMs: 0, endMs: 1500, text: "Updated transcript text." }],
    });

    expect(result).toEqual({
      ok: true,
      text: "Updated transcript text.",
      updatedAt: "2026-05-30T00:00:00.000Z",
    });
    expect(supabase.storageUploads).toEqual([
      {
        path: "transcripts/transcript-1.txt",
        body: expect.any(Blob),
      },
    ]);
    expect(supabase.inserts.transcript_cues?.[0]?.[0]).toMatchObject({
      owner_id: "owner-1",
      walkthrough_id: "walk-1",
      recording_id: "recording-1",
      transcript_id: "transcript-1",
      cue_index: 0,
      text: "Updated transcript text.",
    });
    expect(supabase.updates.transcripts?.[0]).toMatchObject({
      updated_at: "2026-05-30T00:00:00.000Z",
      revision: 4,
      edited_at: "2026-05-30T00:00:00.000Z",
      edit_source: "user",
    });
    expect(supabase.updates.transcript_insights).toEqual([
      {
        is_current: false,
        stale_at: "2026-05-30T00:00:00.000Z",
      },
      {
        is_current: false,
        stale_at: "2026-05-30T00:00:00.000Z",
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/walkthroughs/walk-1");
  });
});

describe("transcribeWalkthroughAudioAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("blocks cloud-capable transcription before enqueueing provider work when the paid AI guard denies it", async () => {
    const supabase = createTranscriptActionSupabaseMock();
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
    mocks.assertPaidAiUsageAllowed.mockResolvedValue({
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    });

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      mode: "auto",
    });

    expect(result).toEqual({
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    });
    expect(mocks.assertPaidAiUsageAllowed).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: "owner-1",
        feature: "cloud_transcription",
        mode: "auto",
        requestedSeconds: 30,
      }),
    );
    expect(mocks.enqueueAiJob).not.toHaveBeenCalled();
    expect(mocks.executeTranscriptionJob).not.toHaveBeenCalled();
  });

  it("uses the server admin client for AI job and generated transcript writes", async () => {
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock();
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
    mocks.assertPaidAiUsageAllowed.mockResolvedValue({ ok: true });
    mocks.enqueueAiJob.mockResolvedValue({
      ok: true,
      reused: false,
      job: { id: "job-1", status: "queued" },
    });
    mocks.claimAiJob.mockResolvedValue({
      ok: true,
      job: { id: "job-1", status: "running" },
      attempt: { id: "attempt-1" },
    });
    mocks.executeTranscriptionJob.mockResolvedValue({
      ok: true,
      rawTranscriptId: "raw-1",
      cleanedTranscriptId: "cleaned-1",
      rawText: "Raw text",
      cleanedText: "Cleaned text",
      actionItems: [],
      actionItemCount: 0,
      transcriptionProvider: "cloud",
      transcriptionProviderName: "deepgram",
      transcriptionModel: "nova-3",
      aiJobId: "job-1",
      aiJobStatus: "succeeded",
      meetingNotesJobId: null,
      meetingNotesStatus: null,
    });

    const result = await transcribeWalkthroughAudioAction({
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      mode: "cloud",
    });

    expect(result).toMatchObject({ ok: true, aiJobId: "job-1" });
    expect(mocks.createSupabaseAdminClient).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueAiJob).toHaveBeenCalledWith(
      expect.objectContaining({ supabase: adminSupabase }),
    );
    expect(mocks.claimAiJob).toHaveBeenCalledWith(
      expect.objectContaining({ supabase: adminSupabase }),
    );
    expect(mocks.executeTranscriptionJob).toHaveBeenCalledWith(
      expect.objectContaining({ supabase: adminSupabase }),
    );
  });
});

function createTranscriptActionSupabaseMock() {
  const inserts: Record<string, unknown[][]> = {};
  const updates: Record<string, Array<Record<string, unknown>>> = {};
  const storageUploads: Array<{ path: string; body: Blob }> = [];

  const supabase = {
    inserts,
    updates,
    storageUploads,
    from(table: string) {
      return makeTranscriptActionQueryBuilder({
        table,
        inserts,
        updates,
      });
    },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(async (path: string, body: Blob) => {
          storageUploads.push({ path, body });
          return { error: null };
        }),
      })),
    },
  };

  return supabase;
}

function makeTranscriptActionQueryBuilder(input: {
  table: string;
  inserts: Record<string, unknown[][]>;
  updates: Record<string, Array<Record<string, unknown>>>;
}) {
  const builder = {
    select: vi.fn(() => builder),
    insert: vi.fn((row: unknown) => {
      input.inserts[input.table] ??= [];
      input.inserts[input.table]?.push(Array.isArray(row) ? row : [row]);
      return builder;
    }),
    update: vi.fn((row: Record<string, unknown>) => {
      input.updates[input.table] ??= [];
      input.updates[input.table]?.push(row);
      return builder;
    }),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    maybeSingle: vi.fn(async () => ({
      data:
        input.table === "transcripts"
          ? {
              id: "transcript-1",
              walkthrough_id: "walk-1",
              recording_id: "recording-1",
              storage_path: "transcripts/transcript-1.txt",
              revision: 3,
            }
          : input.table === "audio_recordings"
            ? {
                id: "recording-1",
                walkthrough_id: "walk-1",
                storage_path: "audio/source.webm",
                ended_at: "2026-05-30T00:00:00Z",
                duration_ms: 30_000,
                updated_at: "2026-05-30T00:00:00Z",
              }
            : null,
      error: null,
    })),
    then: (
      resolve: (value: { data: unknown; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data: null, error: null }).then(resolve, reject),
  };
  return builder;
}

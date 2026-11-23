import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  assertPaidAiUsageAllowed: vi.fn(),
  isCloudAiEnabled: vi.fn(() => true),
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

vi.mock("node:crypto", () => ({
  randomUUID: () => "edit-uuid",
}));

vi.mock("@/lib/paid-ai-guard", () => ({
  assertPaidAiUsageAllowed: mocks.assertPaidAiUsageAllowed,
  isCloudAiEnabled: mocks.isCloudAiEnabled,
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
  saveTranscriptCorrectionsForFutureAction,
  transcribeWalkthroughAudioAction,
  updateTranscriptCuesAction,
} from "./transcript-actions";

describe("updateTranscriptCuesAction", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("publishes a unique transcript revision through the transactional RPC", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-30T00:00:00Z"));
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock({
      rpcResult: {
        data: [
          {
            revision: 4,
            storage_path:
              "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
            updated_at: "2026-05-30T00:00:00.000Z",
          },
        ],
        error: null,
      },
    });
    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      displayName: null,
      accountPlan: "free",
      billingPlanId: "free",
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [{ startMs: 0, endMs: 1500, text: "Updated transcript text." }],
    });

    expect(result).toEqual({
      ok: true,
      text: "Updated transcript text.",
      revision: 4,
      storagePath:
        "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
      updatedAt: "2026-05-30T00:00:00.000Z",
    });
    expect(adminSupabase.storageUploads).toEqual([
      {
        path:
          "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
        body: expect.any(Blob),
        options: {
          contentType: "text/plain;charset=utf-8",
          upsert: false,
        },
      },
    ]);
    expect(adminSupabase.rpcCalls).toEqual([
      {
        name: "commit_transcript_cue_edit",
        args: {
          p_actor_id: "owner-1",
          p_walkthrough_id: "walk-1",
          p_transcript_id: "transcript-1",
          p_expected_revision: 3,
          p_storage_path:
            "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
          p_cues: [
            {
              cueIndex: 0,
              startMs: 0,
              endMs: 1500,
              text: "Updated transcript text.",
            },
          ],
        },
      },
    ]);
    expect(supabase.inserts).toEqual({});
    expect(supabase.updates).toEqual({});
    expect(adminSupabase.storageRemoves).toEqual([
      ["transcripts/transcript-1.txt"],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/walkthroughs/walk-1");
  });

  it("removes an unpublished revision and returns a safe conflict on CAS loss", async () => {
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock({
      rpcResult: {
        data: null,
        error: { code: "40001", message: "transcript revision conflict" },
      },
    });
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [{ startMs: 0, endMs: 1500, text: "Losing edit." }],
    });

    expect(result).toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });
    expect(adminSupabase.storageRemoves).toEqual([
      [
        "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
      ],
    ]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not call the commit RPC when revision upload fails", async () => {
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock({
      uploadError: { message: "provider details" },
    });
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [{ startMs: 0, endMs: 1500, text: "Updated transcript text." }],
    });

    expect(result).toEqual({ ok: false, reason: "Could not save transcript." });
    expect(adminSupabase.rpcCalls).toEqual([]);
    expect(adminSupabase.storageRemoves).toEqual([]);
  });

  it("does not delete a possibly committed revision after a network failure", async () => {
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock({
      rpcResult: {
        data: null,
        error: { code: "", message: "FetchError: response was lost" },
      },
    });
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [{ startMs: 0, endMs: 1500, text: "Uncertain edit." }],
    });

    expect(result).toEqual({ ok: false, reason: "Could not save transcript." });
    expect(adminSupabase.storageRemoves).toEqual([]);
  });

  it("reconciles a committed revision when the RPC response is lost", async () => {
    const supabase = createTranscriptActionSupabaseMock();
    const adminSupabase = createTranscriptActionSupabaseMock({
      rpcResult: {
        data: null,
        error: { code: "", message: "FetchError: response was lost" },
      },
      transcriptRow: {
        id: "transcript-1",
        walkthrough_id: "walk-1",
        recording_id: "recording-1",
        storage_path:
          "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
        revision: 4,
        updated_at: "2026-05-30T00:00:00.000Z",
      },
    });
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [{ startMs: 0, endMs: 1500, text: "Committed edit." }],
    });

    expect(result).toEqual({
      ok: true,
      text: "Committed edit.",
      revision: 4,
      storagePath:
        "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
      updatedAt: "2026-05-30T00:00:00.000Z",
    });
    expect(adminSupabase.storageRemoves).toEqual([
      ["transcripts/transcript-1.txt"],
    ]);
  });
});

describe("saveTranscriptCorrectionsForFutureAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("atomically commits a cleaned edit and personal correction rules", async () => {
    const supabase = createTranscriptActionSupabaseMock({
      transcriptCueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 1_500,
          text: "We use vercada cameras.",
        },
        {
          cue_index: 1,
          start_ms: 1_500,
          end_ms: 3_000,
          text: "Open the server box today.",
        },
      ],
    });
    const adminSupabase = createTranscriptActionSupabaseMock({
      rpcResult: {
        data: [
          {
            revision: 4,
            storage_path:
              "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r4-edit-uuid.txt",
            updated_at: "2026-05-30T00:00:00.000Z",
            saved_correction_count: 2,
          },
        ],
        error: null,
      },
    });
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await saveTranscriptCorrectionsForFutureAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 3,
      cues: [
        { startMs: 0, endMs: 1_500, text: "We use Verkada cameras." },
        {
          startMs: 1_500,
          endMs: 3_000,
          text: "Open the Command Connector today.",
        },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      revision: 4,
      savedCorrectionCount: 2,
    });
    expect(adminSupabase.rpcCalls).toEqual([
      {
        name: "commit_transcript_cue_edit_with_cleanup_rules",
        args: expect.objectContaining({
          p_actor_id: "owner-1",
          p_walkthrough_id: "walk-1",
          p_transcript_id: "transcript-1",
          p_expected_revision: 3,
          p_corrections: [
            { sourceText: "vercada", replacementText: "Verkada" },
            {
              sourceText: "server box",
              replacementText: "Command Connector",
            },
          ],
        }),
      },
    ]);
  });

  it("rejects non-cleaned transcripts before uploading or persisting rules", async () => {
    const supabase = createTranscriptActionSupabaseMock({
      transcriptRow: {
        id: "raw-1",
        walkthrough_id: "walk-1",
        recording_id: "recording-1",
        storage_path: "transcripts/raw-1.txt",
        revision: 1,
        kind: "raw",
      },
    });
    const adminSupabase = createTranscriptActionSupabaseMock();
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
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

    const result = await saveTranscriptCorrectionsForFutureAction({
      walkthroughId: "walk-1",
      transcriptId: "raw-1",
      expectedRevision: 1,
      cues: [{ startMs: 0, endMs: 1_000, text: "Changed raw text." }],
    });

    expect(result).toEqual({
      ok: false,
      reason: "Only polished transcripts can save future corrections.",
    });
    expect(adminSupabase.storageUploads).toEqual([]);
    expect(adminSupabase.rpcCalls).toEqual([]);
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

  it("sends Auto to the local model when Cloud AI is off on the server", async () => {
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
    mocks.isCloudAiEnabled.mockReturnValueOnce(false);
    mocks.assertPaidAiUsageAllowed.mockResolvedValue({ ok: false, reason: "stop here" });

    await transcribeWalkthroughAudioAction({
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      mode: "auto",
    });

    expect(mocks.assertPaidAiUsageAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "offline" }),
    );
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

function createTranscriptActionSupabaseMock(options?: {
  uploadError?: { message: string };
  rpcResult?: {
    data: unknown;
    error: { code?: string; message?: string } | null;
  };
  transcriptRow?: Record<string, unknown>;
  transcriptCueRows?: Array<Record<string, unknown>>;
}) {
  const inserts: Record<string, unknown[][]> = {};
  const updates: Record<string, Array<Record<string, unknown>>> = {};
  const storageUploads: Array<{
    path: string;
    body: Blob;
    options: Record<string, unknown> | undefined;
  }> = [];
  const storageRemoves: string[][] = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

  const supabase = {
    inserts,
    updates,
    storageUploads,
    storageRemoves,
    rpcCalls,
    from(table: string) {
      return makeTranscriptActionQueryBuilder({
        table,
        inserts,
        updates,
        transcriptRow: options?.transcriptRow,
        transcriptCueRows: options?.transcriptCueRows,
      });
    },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(
          async (
            path: string,
            body: Blob,
            uploadOptions?: Record<string, unknown>,
          ) => {
            storageUploads.push({ path, body, options: uploadOptions });
            return { error: options?.uploadError ?? null };
          },
        ),
        remove: vi.fn(async (paths: string[]) => {
          storageRemoves.push(paths);
          return { data: null, error: null };
        }),
      })),
    },
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return options?.rpcResult ?? { data: null, error: null };
    }),
  };

  return supabase;
}

function makeTranscriptActionQueryBuilder(input: {
  table: string;
  inserts: Record<string, unknown[][]>;
  updates: Record<string, Array<Record<string, unknown>>>;
  transcriptRow?: Record<string, unknown>;
  transcriptCueRows?: Array<Record<string, unknown>>;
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
    order: vi.fn(() => builder),
    maybeSingle: vi.fn(async () => ({
      data:
        input.table === "transcripts"
          ? (input.transcriptRow ?? {
              id: "transcript-1",
              walkthrough_id: "walk-1",
              recording_id: "recording-1",
              storage_path: "transcripts/transcript-1.txt",
              revision: 3,
              kind: "cleaned",
            })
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
    ) =>
      Promise.resolve({
        data:
          input.table === "transcript_cues"
            ? (input.transcriptCueRows ?? [])
            : null,
        error: null,
      }).then(resolve, reject),
  };
  return builder;
}

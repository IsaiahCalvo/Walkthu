import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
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
  randomUUID: () => "retry-uuid",
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

import {
  saveTranscriptCorrectionsForFutureAction,
  updateTranscriptCuesAction,
} from "./transcript-actions";

const COMMITTED_PATH =
  "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r2-first-uuid.txt";

function createSupabaseMock(options: {
  transcriptRows?: Array<Record<string, unknown> | null>;
  cueRows?: Array<Record<string, unknown>>;
  rpcResult?: {
    data: unknown;
    error: { code?: string; message?: string } | null;
  };
}) {
  const transcriptQueue = [...(options.transcriptRows ?? [])];
  const storageUploads: string[] = [];
  const storageRemoves: string[][] = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

  return {
    storageUploads,
    storageRemoves,
    rpcCalls,
    from(table: string) {
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        is: vi.fn(() => builder),
        order: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => ({
          data:
            table === "transcripts"
              ? (transcriptQueue.length > 1
                  ? transcriptQueue.shift()
                  : (transcriptQueue[0] ?? null))
              : null,
          error: null,
        })),
        then: (
          resolve: (value: { data: unknown; error: null }) => unknown,
          reject?: (reason: unknown) => unknown,
        ) =>
          Promise.resolve({
            data: table === "transcript_cues" ? (options.cueRows ?? []) : null,
            error: null,
          }).then(resolve, reject),
      };
      return builder;
    },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(async (path: string) => {
          storageUploads.push(path);
          return { error: null };
        }),
        remove: vi.fn(async (paths: string[]) => {
          storageRemoves.push(paths);
          return { data: null, error: null };
        }),
      })),
    },
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return options.rpcResult ?? { data: null, error: null };
    }),
  };
}

describe("transcript edit lost-reply retry reconciliation (#572)", () => {
  beforeEach(() => {
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
    mocks.authorizeWalkthroughAction.mockResolvedValue({
      walkthroughId: "walk-1",
      organizationId: null,
      actorId: "owner-1",
      canRead: true,
      canWrite: true,
      canManage: true,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("treats a retry as saved without a second write when the earlier write already committed matching text and speaker", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({});
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "  Door 4.2   remains blocked. ",
          speaker: "Speaker 2",
        },
      ],
      isRetry: true,
    });

    expect(result).toEqual({
      ok: true,
      text: "Door 4.2 remains blocked.",
      revision: 2,
      storagePath: COMMITTED_PATH,
      updatedAt: "2026-12-01T12:02:00.000Z",
    });
    expect(adminSupabase.storageUploads).toEqual([]);
    expect(adminSupabase.rpcCalls).toEqual([]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/walkthroughs/walk-1");
  });

  it("reconciles a lost-reply retry for saveTranscriptCorrectionsForFutureAction without a second write", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "cleaned",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({});
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await saveTranscriptCorrectionsForFutureAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
      isRetry: true,
    });

    expect(result).toEqual({
      ok: true,
      text: "Door 4.2 remains blocked.",
      revision: 2,
      storagePath: COMMITTED_PATH,
      updatedAt: "2026-12-01T12:02:00.000Z",
      savedCorrectionCount: 0,
    });
    expect(adminSupabase.storageUploads).toEqual([]);
    expect(adminSupabase.rpcCalls).toEqual([]);
  });

  it("still returns a conflict on retry when the stored text differs (real concurrent edit)", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Someone else edited this line.",
          speaker: "Speaker 2",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({});
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
      isRetry: true,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });
    expect(adminSupabase.storageUploads).toEqual([]);
    expect(adminSupabase.rpcCalls).toEqual([]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("still returns a conflict on retry when the stored speaker label differs", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 1",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({});
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
      isRetry: true,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });
  });

  it("does not loosen the conflict check for a non-retry concurrent save", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({});
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });

    expect(result).toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });
  });

  it("still conflicts on retry when another user wrote the matching revision or revision jumped more than once", async () => {
    const otherUserSupabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path:
            "other-user/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r2-other.txt",
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    mocks.createClient.mockResolvedValue(otherUserSupabase);
    mocks.createSupabaseAdminClient.mockReturnValue(createSupabaseMock({}));

    await expect(
      updateTranscriptCuesAction({
        walkthroughId: "walk-1",
        transcriptId: "transcript-1",
        expectedRevision: 1,
        cues: [
          {
            startMs: 0,
            endMs: 4_200,
            text: "Door 4.2 remains blocked.",
            speaker: "Speaker 2",
          },
        ],
        isRetry: true,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });

    const skippedRevSupabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path:
            "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r3-later.txt",
          revision: 3,
          kind: "raw",
          updated_at: "2026-12-01T12:03:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    mocks.createClient.mockResolvedValue(skippedRevSupabase);

    await expect(
      updateTranscriptCuesAction({
        walkthroughId: "walk-1",
        transcriptId: "transcript-1",
        expectedRevision: 1,
        cues: [
          {
            startMs: 0,
            endMs: 4_200,
            text: "Door 4.2 remains blocked.",
            speaker: "Speaker 2",
          },
        ],
        isRetry: true,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Transcript changed. Refresh and try again.",
    });
  });

  it("reconciles an in-flight RPC revision conflict during a retry and removes the duplicate upload", async () => {
    const supabase = createSupabaseMock({
      transcriptRows: [
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: "transcripts/r1.txt",
          revision: 1,
          kind: "raw",
          updated_at: "2026-12-01T12:00:00.000Z",
          edit_source: null,
        },
        {
          id: "transcript-1",
          walkthrough_id: "walk-1",
          recording_id: "recording-1",
          storage_path: COMMITTED_PATH,
          revision: 2,
          kind: "raw",
          updated_at: "2026-12-01T12:02:00.000Z",
          edit_source: "user",
        },
      ],
      cueRows: [
        {
          cue_index: 0,
          start_ms: 0,
          end_ms: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
    });
    const adminSupabase = createSupabaseMock({
      rpcResult: {
        data: null,
        error: { code: "40001", message: "transcript revision conflict" },
      },
    });
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);

    const result = await updateTranscriptCuesAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      expectedRevision: 1,
      cues: [
        {
          startMs: 0,
          endMs: 4_200,
          text: "Door 4.2 remains blocked.",
          speaker: "Speaker 2",
        },
      ],
      isRetry: true,
    });

    expect(result).toEqual({
      ok: true,
      text: "Door 4.2 remains blocked.",
      revision: 2,
      storagePath: COMMITTED_PATH,
      updatedAt: "2026-12-01T12:02:00.000Z",
    });
    expect(adminSupabase.storageRemoves).toEqual([
      [
        "owner-1/walkthroughs/walk-1/transcripts/recording-1/transcript-1/r2-retry-uuid.txt",
      ],
    ]);
  });
});

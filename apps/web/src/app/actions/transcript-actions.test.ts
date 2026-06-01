import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { updateTranscriptCuesAction } from "./transcript-actions";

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

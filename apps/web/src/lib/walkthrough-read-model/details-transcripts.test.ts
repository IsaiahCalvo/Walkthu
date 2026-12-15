import { describe, expect, it, vi } from "vitest";
import {
  TRANSCRIPT_INSIGHT_DETAIL_SELECT,
  TRANSCRIPT_METADATA_SELECT,
  loadTranscriptRecordingContext,
  loadTranscriptMetadata,
  loadTranscriptTextForWalkthrough,
  type RawTranscriptRow,
} from "./details-transcripts";

describe("walkthrough detail transcripts", () => {
  it("keeps initial transcript rows as metadata without body text", () => {
    expect(
      loadTranscriptMetadata([
        transcriptRow({ id: "raw-1", text: "eager body" }),
        transcriptRow({ id: "cleaned-1", kind: "cleaned" }),
      ]),
    ).toEqual([
      expect.objectContaining({ id: "raw-1", text: undefined }),
      expect.objectContaining({ id: "cleaned-1", text: undefined }),
    ]);
  });

  it("maps generated output freshness metadata", () => {
    expect(
      loadTranscriptMetadata([
        transcriptRow({
          id: "cleaned-1",
          kind: "cleaned",
          generation_job_id: "job-1",
          provider: "cloud",
          model: "nova",
          provider_profile: "cloud",
          source_table: "audio_recordings",
          source_id: "recording-1",
          source_hash: "recording-hash",
          source_revision: "rev-1",
          source_updated_at: "2026-05-29T12:00:00.000Z",
          revision: 2,
          is_current: false,
          stale_at: "2026-05-29T12:05:00.000Z",
          edited_at: "2026-05-29T12:04:00.000Z",
          edit_source: "user",
        }),
      ]),
    ).toEqual([
      expect.objectContaining({
        id: "cleaned-1",
        text: undefined,
        ai: expect.objectContaining({
          generationJobId: "job-1",
          provider: "cloud",
          model: "nova",
          providerProfile: "cloud",
          revision: 2,
          isCurrent: false,
          freshness: "stale",
          editedAt: "2026-05-29T12:04:00.000Z",
          editSource: "user",
          source: {
            table: "audio_recordings",
            id: "recording-1",
            hash: "recording-hash",
            revision: "rev-1",
            updatedAt: "2026-05-29T12:00:00.000Z",
          },
        }),
      }),
    ]);
  });

  it("loads one transcript body through a walkthrough-scoped query", async () => {
    const { supabase, query, download } = mockSupabase({
      transcript: transcriptRow({
        id: "transcript-1",
        storage_path: "transcripts/transcript-1.txt",
      }),
      blobText: "Loaded transcript body",
    });

    await expect(
      loadTranscriptTextForWalkthrough({
        supabase,
        walkthroughId: "walkthrough-1",
        transcriptId: "transcript-1",
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        id: "transcript-1",
        text: "Loaded transcript body",
      }),
    );

    expect(query.select).toHaveBeenCalledWith(TRANSCRIPT_METADATA_SELECT);
    expect(query.eq).toHaveBeenCalledWith("id", "transcript-1");
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", "walkthrough-1");
    expect(query.is).toHaveBeenCalledWith("deleted_at", null);
    expect(download).toHaveBeenCalledWith("transcripts/transcript-1.txt");
  });

  it("returns null and skips storage when the transcript is inaccessible", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, download } = mockSupabase({
      transcript: null,
      queryError: { code: "PGRST116", message: "not found" },
    });

    await expect(
      loadTranscriptTextForWalkthrough({
        supabase,
        walkthroughId: "walkthrough-1",
        transcriptId: "missing",
      }),
    ).resolves.toBeNull();

    expect(download).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      "[transcriptText:lookup]",
      expect.objectContaining({
        walkthroughId: "walkthrough-1",
        transcriptId: "missing",
        code: "PGRST116",
      }),
    );

    consoleError.mockRestore();
  });

  it("returns null when transcript storage download fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase } = mockSupabase({
      transcript: transcriptRow({ id: "transcript-1" }),
      downloadError: { message: "storage denied" },
    });

    await expect(
      loadTranscriptTextForWalkthrough({
        supabase,
        walkthroughId: "walkthrough-1",
        transcriptId: "transcript-1",
      }),
    ).resolves.toBeNull();

    expect(consoleError).toHaveBeenCalledWith(
      "[transcriptText:download]",
      expect.objectContaining({
        walkthroughId: "walkthrough-1",
        transcriptId: "transcript-1",
        message: "storage denied",
      }),
    );

    consoleError.mockRestore();
  });

  it("loads cues, insights, and action items for one selected recording", async () => {
    const queries = {
      transcripts: listQuery([
        transcriptRow({ id: "raw-1", recording_id: "recording-1" }),
        transcriptRow({
          id: "cleaned-1",
          kind: "cleaned",
          recording_id: "recording-1",
        }),
      ]),
      transcript_cues: listQuery([
        {
          id: "cue-1",
          recording_id: "recording-1",
          transcript_id: "raw-1",
          cue_index: "0",
          start_ms: "0",
          end_ms: "1000",
          text: "Hello",
        },
      ]),
      transcript_insights: listQuery([
        {
          id: "insight-1",
          recording_id: "recording-1",
          transcript_id: "cleaned-1",
          provider: "cloud",
          model: "nova",
          summary: "Summary",
          talking_points: ["Point"],
          sections: [],
          next_steps: [],
          document_json: { type: "doc", content: [] },
          created_at: "2026-05-29T12:08:00.000Z",
        },
      ]),
      action_items: listQuery([
        {
          id: "action-1",
          transcript_id: "cleaned-1",
          title: "Follow up",
          status: "open",
          created_at: "2026-05-29T12:09:00.000Z",
        },
      ]),
    };
    const supabase = {
      from: vi.fn((table: keyof typeof queries) => queries[table]),
      storage: { from: vi.fn() },
    };

    await expect(
      loadTranscriptRecordingContext({
        supabase,
        walkthroughId: "walkthrough-1",
        recordingId: "recording-1",
      }),
    ).resolves.toEqual({
      transcripts: [
        expect.objectContaining({ id: "raw-1", text: undefined }),
        expect.objectContaining({ id: "cleaned-1", text: undefined }),
      ],
      transcriptCues: [
        expect.objectContaining({
          id: "cue-1",
          cue_index: 0,
          start_ms: 0,
          end_ms: 1000,
        }),
      ],
      transcriptInsights: [
        expect.objectContaining({
          id: "insight-1",
          summary: "Summary",
          provider: "cloud",
        }),
      ],
      actionItems: [
        {
          id: "action-1",
          transcript_id: "cleaned-1",
          title: "Follow up",
          status: "open",
          created_at: "2026-05-29T12:09:00.000Z",
        },
      ],
    });

    expect(queries.transcripts.select).toHaveBeenCalledWith(
      TRANSCRIPT_METADATA_SELECT,
    );
    expect(queries.transcripts.eq).toHaveBeenCalledWith(
      "recording_id",
      "recording-1",
    );
    expect(queries.transcript_cues.in).toHaveBeenCalledWith("transcript_id", [
      "raw-1",
      "cleaned-1",
    ]);
    const transcriptCueEqCalls = queries.transcript_cues.eq.mock
      .calls as unknown as Array<[string, unknown]>;
    expect(
      transcriptCueEqCalls.some(([column]) => column === "owner_id"),
    ).toBe(false);
    expect(queries.transcript_insights.select).toHaveBeenCalledWith(
      TRANSCRIPT_INSIGHT_DETAIL_SELECT,
    );
    expect(queries.transcript_insights.eq).toHaveBeenCalledWith(
      "recording_id",
      "recording-1",
    );
    expect(queries.action_items.in).toHaveBeenCalledWith("transcript_id", [
      "raw-1",
      "cleaned-1",
    ]);
  });
});

function transcriptRow(
  overrides: Partial<RawTranscriptRow> = {},
): RawTranscriptRow {
  return {
    id: "transcript-1",
    recording_id: "recording-1",
    kind: "raw",
    storage_path: "transcripts/raw.txt",
    created_at: "2026-05-29T12:00:00.000Z",
    ...overrides,
  };
}

function mockSupabase({
  transcript,
  queryError = null,
  blobText = "transcript",
  downloadError = null,
}: {
  transcript: RawTranscriptRow | null;
  queryError?: unknown;
  blobText?: string;
  downloadError?: unknown;
}) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: transcript, error: queryError })),
  };
  const download = vi.fn(async () => ({
    data: downloadError ? null : new Blob([blobText]),
    error: downloadError,
  }));
  const supabase = {
    from: vi.fn(() => query),
    storage: {
      from: vi.fn(() => ({ download })),
    },
  };

  return { supabase, query, download };
}

function listQuery<T>(data: T, error: unknown = null) {
  const query = {
    data, error,
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    range: vi.fn(async () => ({ data, error })),
  };
  return query;
}

import { describe, expect, it, vi } from "vitest";
import {
  loadAiJobsForWalkthrough,
  parseAiJobSearchParams,
  type AiJobStatusRow,
} from "./ai-job-read-model";

describe("ai job read model", () => {
  it("loads safe walkthrough job status rows with presentation state", async () => {
    const row = aiJobRow({
      status: "retrying",
      error_code: "provider_timeout",
      error_message: "raw provider timeout payload",
      result: {
        rawTranscriptId: "raw-1",
        cleanedTranscriptId: "cleaned-1",
        providerPayload: { shouldNotLeak: true },
      },
    });
    const supabase = mockAiJobsSupabase([row]);

    const result = await loadAiJobsForWalkthrough({
      supabase,
      walkthroughId: "walkthrough-1",
      surface: "transcription",
      sourceTable: "audio_recordings",
      sourceId: "recording-1",
      limit: 1,
    });

    expect(result).toEqual({
      ok: true,
      jobs: [
        expect.objectContaining({
          id: "job-1",
          status: "retrying",
          source: { table: "audio_recordings", id: "recording-1" },
          error: {
            code: "provider_timeout",
            message: "The provider timed out. Retry in a moment.",
          },
          resultIds: {
            rawTranscriptId: "raw-1",
            cleanedTranscriptId: "cleaned-1",
          },
          presentation: expect.objectContaining({
            label: "Retrying transcription",
            isActive: true,
            disablesPrimaryAction: true,
          }),
        }),
      ],
    });
    expect(supabase.calls).toEqual({
      table: "ai_jobs",
      select: expect.stringContaining("error_message"),
      eq: [
        ["walkthrough_id", "walkthrough-1"],
        ["surface", "transcription"],
        ["source_table", "audio_recordings"],
        ["source_id", "recording-1"],
      ],
      order: ["created_at", { ascending: false }],
      limit: 1,
    });
  });

  it("uses safe fallback errors instead of returning stored provider details", async () => {
    const supabase = mockAiJobsSupabase([
      aiJobRow({
        status: "failed",
        error_code: null,
        error_message: "stack trace with provider payload",
      }),
    ]);

    const result = await loadAiJobsForWalkthrough({
      supabase,
      walkthroughId: "walkthrough-1",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.jobs[0]?.error).toEqual({
      code: "unknown",
      message: "The job failed. Retry or contact support if it continues.",
    });
  });

  it("validates route search params", () => {
    expect(parseAiJobSearchParams(new URLSearchParams("surface=tts&limit=25"))).toEqual({
      ok: true,
      surface: "tts",
      sourceTable: null,
      sourceId: null,
      limit: 25,
    });
    expect(parseAiJobSearchParams(new URLSearchParams("surface=bad"))).toEqual({
      ok: false,
      error: "Invalid surface",
      status: 400,
    });
    expect(
      parseAiJobSearchParams(
        new URLSearchParams("surface=transcript_cleaning"),
      ),
    ).toEqual({
      ok: true,
      surface: "transcript_cleaning",
      sourceTable: null,
      sourceId: null,
      limit: 5,
    });
    expect(parseAiJobSearchParams(new URLSearchParams("sourceTable=Bad-Table"))).toEqual({
      ok: false,
      error: "Invalid sourceTable",
      status: 400,
    });
    expect(parseAiJobSearchParams(new URLSearchParams("limit=100"))).toEqual({
      ok: false,
      error: "Invalid limit",
      status: 400,
    });
  });
});

function mockAiJobsSupabase(rows: AiJobStatusRow[]) {
  const calls = {
    table: "",
    select: "",
    eq: [] as [string, unknown][],
    order: [] as unknown[],
    limit: 0,
  };
  const builder = {
    eq: vi.fn((column: string, value: unknown) => {
      calls.eq.push([column, value]);
      return builder;
    }),
    order: vi.fn((column: string, options: { ascending: boolean }) => {
      calls.order = [column, options];
      return builder;
    }),
    limit: vi.fn(async (count: number) => {
      calls.limit = count;
      return { data: rows, error: null };
    }),
  };
  return {
    calls,
    from: vi.fn((table: string) => {
      calls.table = table;
      return {
        select: vi.fn((columns: string) => {
          calls.select = columns;
          return builder;
        }),
      };
    }),
  };
}

function aiJobRow(overrides: Partial<AiJobStatusRow> = {}): AiJobStatusRow {
  return {
    id: "job-1",
    walkthrough_id: "walkthrough-1",
    surface: "transcription",
    status: "queued",
    source_table: "audio_recordings",
    source_id: "recording-1",
    target_table: "transcripts",
    target_id: null,
    target_kind: "raw_and_cleaned",
    provider_name: "deepgram",
    provider_model: "nova",
    provider_profile: "cloud",
    attempts: 1,
    max_attempts: 3,
    run_after: "2026-05-30T04:00:00.000Z",
    started_at: null,
    completed_at: null,
    canceled_at: null,
    error_code: null,
    error_message: null,
    result: null,
    created_at: "2026-05-30T04:00:00.000Z",
    updated_at: "2026-05-30T04:00:00.000Z",
    ...overrides,
  };
}

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TRANSCRIPT_CUE_SELECT,
  TRANSCRIPT_CUE_SELECT_WITHOUT_SPEAKER,
  loadTranscriptCues,
} from "./details-transcripts";

// Walkthru #538: the speaker label stored on a cue comes back on reload.

const cueRow = {
  id: "cue-1",
  recording_id: "recording-1",
  transcript_id: "cleaned-1",
  cue_index: 0,
  start_ms: 0,
  end_ms: 4000,
  text: "Camera at the door.",
};

function cueTable(results: Array<{ data: unknown; error: unknown }>) {
  const selects: string[] = [];
  const supabase = {
    from: vi.fn(() => {
      const result = results[Math.min(selects.length, results.length - 1)];
      const query = {
        select: vi.fn((columns: string) => {
          selects.push(columns);
          return query;
        }),
        in: vi.fn(() => query),
        is: vi.fn(() => query),
        order: vi.fn(() => query),
        range: vi.fn(async () => result),
      };
      return query;
    }),
  };
  return { supabase, selects };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("transcript cue speakers on reload (#538)", () => {
  it("includes later cue times and speakers past the first API response", async () => {
    const { supabase } = cueTable([
      { data: Array.from({ length: 1000 }, (_, i) => ({ ...cueRow, cue_index: i, id: String(i) })), error: null },
      { data: [{ ...cueRow, cue_index: 1000, id: "last", text: "Last room", speaker: "B" }], error: null },
    ]);
    const cues = await loadTranscriptCues({ supabase, walkthroughId: "walk-1", transcriptIds: ["cleaned-1"] });
    expect(cues).toHaveLength(1001);
    expect(cues.at(-1)).toMatchObject({ text: "Last room", speaker: "B" });
  });

  it("reads each cue's speaker and keeps it", async () => {
    const { supabase, selects } = cueTable([
      { data: [{ ...cueRow, speaker: "A" }], error: null },
    ]);
    const cues = await loadTranscriptCues({
      supabase,
      walkthroughId: "walk-1",
      transcriptIds: ["cleaned-1"],
    });
    expect(selects).toEqual([TRANSCRIPT_CUE_SELECT]);
    expect(TRANSCRIPT_CUE_SELECT.split(",")).toContain("speaker");
    expect(cues).toEqual([expect.objectContaining({ text: "Camera at the door.", speaker: "A" })]);
  });

  it("still loads the cues, without labels, before the database has the column", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, selects } = cueTable([
      { data: null, error: { code: "42703", message: "column transcript_cues.speaker does not exist" } },
      { data: [cueRow], error: null },
    ]);
    const cues = await loadTranscriptCues({
      supabase,
      walkthroughId: "walk-1",
      transcriptIds: ["cleaned-1"],
    });
    expect(selects).toEqual([TRANSCRIPT_CUE_SELECT, TRANSCRIPT_CUE_SELECT_WITHOUT_SPEAKER]);
    expect(cues).toEqual([expect.objectContaining({ text: "Camera at the door." })]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("does not retry on other errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { supabase, selects } = cueTable([{ data: null, error: { code: "42501", message: "denied" } }]);
    const cues = await loadTranscriptCues({
      supabase,
      walkthroughId: "walk-1",
      transcriptIds: ["cleaned-1"],
    });
    expect(selects).toEqual([TRANSCRIPT_CUE_SELECT]);
    expect(cues).toEqual([]);
  });
});

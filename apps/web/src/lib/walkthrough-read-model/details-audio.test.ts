import { describe, expect, it, vi } from "vitest";
import { loadAudioRanges } from "./details-audio";

describe("walkthrough detail audio ranges", () => {
  it("loads playback ranges through walkthrough RLS without owner-only filtering", async () => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      is: vi.fn(() => query),
      not: vi.fn(() => query),
      order: vi.fn(async () => ({
        data: [
          {
            id: "range-1",
            recording_id: "recording-1",
            node_id: "node-1",
            start_ms: 10,
            end_ms: 20,
            duration_ms: 10,
          },
        ],
        error: null,
      })),
    };
    const supabase = { from: vi.fn(() => query) };

    await expect(
      loadAudioRanges({
        supabase,
        walkthroughId: "walkthrough-1",
        playbackRecordingId: "recording-1",
      }),
    ).resolves.toEqual([
      {
        id: "range-1",
        recording_id: "recording-1",
        node_id: "node-1",
        start_ms: 10,
        end_ms: 20,
        duration_ms: 10,
      },
    ]);

    expect(query.eq).toHaveBeenCalledWith("recording_id", "recording-1");
    const eqCalls = query.eq.mock.calls as unknown as Array<[string, unknown]>;
    expect(eqCalls.some(([column]) => column === "owner_id")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  buildEvenTranscriptCues,
  normalizeTranscriptCues,
  textFromTranscriptCues,
} from "./transcript-cues";

describe("transcript cues", () => {
  it("splits transcript text into timed sentence blocks", () => {
    const cues = buildEvenTranscriptCues({
      text: "Install the camera. Run wire above the ceiling tile.",
      durationMs: 10000,
    });

    expect(cues).toHaveLength(2);
    expect(cues[0]).toMatchObject({ startMs: 0, text: "Install the camera." });
    expect(cues[1].endMs).toBe(10000);
  });

  it("rebuilds clean text from edited cues", () => {
    expect(
      textFromTranscriptCues([
        { startMs: 0, endMs: 1000, text: "  Install   camera. " },
        { startMs: 1000, endMs: 2000, text: "Run wire." },
      ]),
    ).toBe("Install camera. Run wire.");
  });

  it("normalizes edited cues into ordered non-overlapping blocks", () => {
    const cues = normalizeTranscriptCues([
      { startMs: 1000, endMs: 1200, text: "Second" },
      { startMs: 0, endMs: 1000, text: "First" },
      { startMs: 1200, endMs: 1300, text: " " },
    ]);

    expect(cues).toEqual([
      { startMs: 0, endMs: 1000, text: "First" },
      { startMs: 1000, endMs: 1250, text: "Second" },
    ]);
  });
});

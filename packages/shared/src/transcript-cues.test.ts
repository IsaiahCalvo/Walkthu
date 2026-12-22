import { describe, expect, it } from "vitest";
import {
  buildEvenTranscriptCues,
  normalizeTranscriptCues,
  textFromTranscriptCues,
  transcriptCueTimesAreGuessed,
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

  it("tells guessed line times from the engine's own (#793)", () => {
    const guessed = buildEvenTranscriptCues({
      text: "Door 4.2 is missing a reader. Yes. The lobby camera looks at the wall. Move it. Then call Lisa about the coax run.",
      durationMs: 38_650,
    });
    expect(transcriptCueTimesAreGuessed(guessed)).toBe(true);
    const edited = guessed.map((cue, i) => (i === 2 ? { ...cue, text: `${cue.text} East wall.` } : cue));
    expect(transcriptCueTimesAreGuessed(edited)).toBe(true);
    // Whisper's lines can also run back to back from 0, at the pace of speech.
    expect(
      transcriptCueTimesAreGuessed([
        { startMs: 0, endMs: 2_400, text: "Door 4.2 is missing a reader." },
        { startMs: 2_400, endMs: 6_100, text: "The lobby camera looks at the wall." },
        { startMs: 6_100, endMs: 7_000, text: "Call Lisa." },
      ]),
    ).toBe(false);
    expect(transcriptCueTimesAreGuessed([{ startMs: 400, endMs: 900, text: "Yes." }])).toBe(false);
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

  it("preserves overlapping speech times in start order and retains speaker labels", () => {
    const cues = normalizeTranscriptCues([
      { startMs: 9000, endMs: 17000, text: "Third speaker overlaps", speaker: "C" },
      { startMs: 0, endMs: 12000, text: "First speaker long line", speaker: " A " },
      { startMs: 3000, endMs: 11000, text: "Second speaker interjects", speaker: "B" },
    ]);

    expect(cues).toEqual([
      { startMs: 0, endMs: 12000, text: "First speaker long line", speaker: "A" },
      { startMs: 3000, endMs: 11000, text: "Second speaker interjects", speaker: "B" },
      { startMs: 9000, endMs: 17000, text: "Third speaker overlaps", speaker: "C" },
    ]);
  });
});

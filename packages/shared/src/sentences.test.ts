import { describe, expect, it } from "vitest";
import { splitSentences } from "./sentences";
import { buildEvenTranscriptCues, textFromTranscriptCues } from "./transcript-cues";
import { cleanTranscriptText } from "./transcription";

// #832: the dots of "a.m." and "p.m." cut one sentence into three lines.
describe("splitSentences", () => {
  it.each([
    ["The customer asked for the lobby doors to stay unlocked from 7 a.m. to 6 p.m. on weekdays."],
    ["Follow up on Rev. A drawings."],
    ["Mount it approx. 9 ft. above the floor."],
    ["Reader No. 12 is in Rm. 310H by the stair."],
    ["Bring a spare reader, e.g. the HID one."],
    ["Door 4.2 needs a closer."],
  ])("keeps %s whole", (text) => {
    expect(splitSentences(text)).toEqual([text]);
  });

  it("still ends a sentence at an abbreviation when a new one starts", () => {
    expect(splitSentences("We start at 7 a.m. The guard lets us in. Is it locked? No. The door is open.")).toEqual([
      "We start at 7 a.m.",
      "The guard lets us in.",
      "Is it locked?",
      "No.",
      "The door is open.",
    ]);
  });

  it("gives one timed line, in Original and in Polished", () => {
    const text = "Keep the doors unlocked from 7 a.m. to 6 p.m. on weekdays. Then lock them.";
    const cues = buildEvenTranscriptCues({ text, durationMs: 10_000 });
    expect(cues.map((cue) => cue.text)).toEqual([
      "Keep the doors unlocked from 7 a.m. to 6 p.m. on weekdays.",
      "Then lock them.",
    ]);
    expect(textFromTranscriptCues(cues)).toBe(text);
    expect(cleanTranscriptText(text)).toBe(text);
  });
});

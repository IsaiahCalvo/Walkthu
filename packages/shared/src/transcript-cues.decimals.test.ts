import { describe, expect, it } from "vitest";
import { buildEvenTranscriptCues, textFromTranscriptCues } from "./transcript-cues";

// #569: with no line times, a period inside a number split the line.
describe("transcript cues with numbers", () => {
  it("keeps a decimal in one line, and saves it back unchanged", () => {
    const text = "Door 4.2 needs a reader. Mount it 1.5 m up! Done?";
    const cues = buildEvenTranscriptCues({ text, durationMs: 9_000 });
    expect(cues.map((cue) => cue.text)).toEqual(["Door 4.2 needs a reader.", "Mount it 1.5 m up!", "Done?"]);
    expect(textFromTranscriptCues(cues)).toBe(text);
  });

  it("keeps a line that ends without a stop", () => {
    const cues = buildEvenTranscriptCues({ text: "Camera 2.1 over the door", durationMs: 1_000 });
    expect(cues.map((cue) => cue.text)).toEqual(["Camera 2.1 over the door"]);
  });
});

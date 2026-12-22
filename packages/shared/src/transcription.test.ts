import { describe, expect, it } from "vitest";
import {
  cleanTranscriptText,
  deriveAudioTranscriptionStatus,
  extractActionItemTitles,
} from "./transcription";

describe("audio transcription helpers", () => {
  it("removes filler words and simple false starts without changing meaning", () => {
    expect(
      cleanTranscriptText(
        "Um, we need to, we need to replace the panel. Like, send the report tomorrow.",
      ),
    ).toBe("We need to replace the panel. Send the report tomorrow.");
  });

  // #796: these are what was said, not fillers.
  it.each([
    "It looks like the HID reader at 310H-R1409 is missing.",
    "It is a kind of HID iCLASS reader on floor 4.",
    "The reader is sort of loose.",
    "Like we said, Door 4.2 needs a closer.",
    "Do you know where the panel is?",
    "AH-2 is above the ceiling.",
  ])("leaves %s as said", (text) => {
    expect(cleanTranscriptText(text)).toBe(text);
  });

  it("takes out sounds and set-off fillers", () => {
    expect(cleanTranscriptText("Uh, the door is, you know, stuck. You know, call them. Ah, it opens.")).toBe(
      "The door is, stuck. Call them. It opens.",
    );
  });

  it("extracts action item titles from cleaned transcript text", () => {
    expect(
      extractActionItemTitles(
        "Follow up with the electrician about panel access. Schedule ceiling repair. The lobby looks fine.",
      ),
    ).toEqual([
      "Follow up with the electrician about panel access",
      "Schedule ceiling repair",
    ]);
  });

  it("reports not started until a cleaned transcript exists", () => {
    expect(
      deriveAudioTranscriptionStatus({
        hasRecording: false,
        hasActiveRecording: false,
        hasCleanedTranscript: false,
      }),
    ).toBe("not_started");

    expect(
      deriveAudioTranscriptionStatus({
        hasRecording: true,
        hasActiveRecording: false,
        hasCleanedTranscript: true,
      }),
    ).toBe("done");
  });
});

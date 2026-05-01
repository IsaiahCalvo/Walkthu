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

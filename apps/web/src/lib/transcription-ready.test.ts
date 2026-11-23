import { describe, expect, it } from "vitest";
import { canTranscribeWith, localTranscriptionConfigured } from "./transcription-ready";

describe("canTranscribeWith", () => {
  it("needs the local model for Offline and cloud for Cloud", () => {
    expect(canTranscribeWith({ cloud: true, local: false }, "offline")).toBe(false);
    expect(canTranscribeWith({ cloud: false, local: true }, "cloud")).toBe(false);
    expect(canTranscribeWith({ cloud: false, local: true }, "offline")).toBe(true);
  });

  it("lets Auto use either one", () => {
    expect(canTranscribeWith({ cloud: false, local: true }, "auto")).toBe(true);
    expect(canTranscribeWith({ cloud: true, local: false }, "auto")).toBe(true);
    expect(canTranscribeWith({ cloud: false, local: false }, "auto")).toBe(false);
  });
});

describe("localTranscriptionConfigured", () => {
  it("needs both the program and the model", () => {
    expect(localTranscriptionConfigured({ WALKTHROUGH_WHISPER_BIN: "whisper-cli" })).toBe(false);
    expect(
      localTranscriptionConfigured({ WHISPER_CPP_BIN: "w", WALKTHROUGH_WHISPER_MODEL: "m.bin" }),
    ).toBe(true);
  });
});

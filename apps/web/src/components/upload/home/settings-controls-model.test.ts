import { describe, expect, it, vi } from "vitest";
import {
  captureTranscriptionCopy,
  settingsActionStatusLabel,
  transcriptionModeOptions,
} from "./settings-controls-model";

describe("settings controls model", () => {
  it("labels the settings save state by precedence", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-29T12:00:00Z"));

    const savedAt = new Date("2026-05-29T11:55:00Z");

    expect(
      settingsActionStatusLabel({ dirty: true, pending: true, savedAt }),
    ).toBe("Saving...");
    expect(
      settingsActionStatusLabel({ dirty: true, pending: false, savedAt }),
    ).toBe("Unsaved changes");
    expect(
      settingsActionStatusLabel({ dirty: false, pending: false, savedAt }),
    ).toBe("Saved 5m ago");
    expect(
      settingsActionStatusLabel({
        dirty: false,
        pending: false,
        savedAt: null,
      }),
    ).toBe("No changes");

    vi.useRealTimers();
  });

  it("marks cloud transcription unavailable when the plan cannot use it", () => {
    expect(transcriptionModeOptions(false)).toEqual([
      { id: "auto", label: "Auto" },
      { id: "offline", label: "Offline" },
      { id: "cloud", label: "Cloud", disabled: true },
    ]);

    expect(transcriptionModeOptions(true)[2]).toEqual({
      id: "cloud",
      label: "Cloud",
      disabled: false,
    });
  });

  it("describes transcription availability without promising plan entitlements", () => {
    expect(captureTranscriptionCopy("Free")).toEqual({
      accountSummary:
        "Free account. Cloud transcription and its limits depend on your account.",
      modeDescription:
        "Auto uses cloud transcription when your account has it. Offline never uses it, so a recording may have no transcript.",
    });
  });

  it("describes Manage Account without promising transcription entitlements", async () => {
    const model = await import("./settings-controls-model");

    expect(model).toHaveProperty(
      "MANAGE_ACCOUNT_INTRO_COPY",
      "See your plan, what it includes and your billing.",
    );
  });
});

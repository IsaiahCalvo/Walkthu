import { describe, expect, it, vi } from "vitest";
import {
  captureTranscriptionCopy,
  offlinePackStatusCopy,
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
        "Free account. Transcription availability and usage limits depend on account configuration.",
      modeDescription:
        "Auto uses cloud transcription when available and can fall back to server-local processing when configured. Offline uses server-local processing only.",
      devicePackLabel: "Device-local pack",
      devicePackHint: "Not shipped",
      devicePackDescription:
        "Web Offline uses server-local processing, not this device.",
    });
  });

  it("describes Manage Account without promising transcription entitlements", async () => {
    const model = await import("./settings-controls-model");

    expect(model).toHaveProperty(
      "MANAGE_ACCOUNT_INTRO_COPY",
      "Manage your plan, transcription access, and billing. Transcription availability and usage limits depend on account configuration.",
    );
  });

  it("states that device-local transcription packs are unavailable", () => {
    expect(offlinePackStatusCopy("installed")).toEqual({
      installed: false,
      label: "Unavailable",
      description:
        "Walkthru does not currently ship a device-local transcription pack for web or mobile.",
    });
    expect(offlinePackStatusCopy("not-installed")).toEqual({
      installed: false,
      label: "Unavailable",
      description:
        "Walkthru does not currently ship a device-local transcription pack for web or mobile.",
    });
  });
});

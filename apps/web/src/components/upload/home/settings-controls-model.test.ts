import { describe, expect, it, vi } from "vitest";
import {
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

  it("maps offline pack status copy", () => {
    expect(offlinePackStatusCopy("installed")).toEqual({
      installed: true,
      label: "Installed on a device",
      description: "Offline transcription can run on the device that has the pack.",
    });
    expect(offlinePackStatusCopy("not-installed")).toEqual({
      installed: false,
      label: "Not installed",
      description: "Use the mobile app to install the offline pack.",
    });
  });
});

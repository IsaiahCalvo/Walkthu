import { describe, expect, it } from "vitest";
import { formatRestoreTimeLeft, isRecordingDeletionMode } from "./recording-deletion";

describe("recording deletion modes", () => {
  it("accepts only the two modes", () => {
    expect(isRecordingDeletionMode("audio_only")).toBe(true);
    expect(isRecordingDeletionMode("audio_and_derived")).toBe(true);
    expect(isRecordingDeletionMode("everything")).toBe(false);
    expect(isRecordingDeletionMode(undefined)).toBe(false);
  });
});

describe("formatRestoreTimeLeft", () => {
  const now = new Date("2026-11-12T12:00:00Z");

  it("counts down in days, then hours, then minutes", () => {
    expect(formatRestoreTimeLeft("2026-12-12T12:00:00Z", now)).toBe("30 days left to undo");
    expect(formatRestoreTimeLeft("2026-11-13T13:00:00Z", now)).toBe("1 day left to undo");
    expect(formatRestoreTimeLeft("2026-11-12T17:30:00Z", now)).toBe("5 hours left to undo");
    expect(formatRestoreTimeLeft("2026-11-12T12:00:20Z", now)).toBe("1 minute left to undo");
  });

  it("returns null after the deadline", () => {
    expect(formatRestoreTimeLeft("2026-11-12T11:59:59Z", now)).toBeNull();
    expect(formatRestoreTimeLeft("not a date", now)).toBeNull();
  });
});

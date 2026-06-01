import { describe, expect, it, vi } from "vitest";
import {
  fmtBytes,
  fmtDuration,
  fmtFileType,
  fmtUpdated,
  statOrDash,
} from "./home-formatters";

describe("home formatters", () => {
  it("formats bytes for card metadata", () => {
    expect(fmtBytes(512)).toBe("512 B");
    expect(fmtBytes(1536)).toBe("1.5 KB");
    expect(fmtBytes(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("formats durations as mm:ss or h:mm:ss", () => {
    expect(fmtDuration(999)).toBe("—");
    expect(fmtDuration(65_000)).toBe("01:05");
    expect(fmtDuration(3_665_000)).toBe("1:01:05");
  });

  it("normalizes file type labels", () => {
    expect(fmtFileType(null)).toBe("—");
    expect(fmtFileType("application/pdf")).toBe("APPL");
    expect(fmtFileType("png")).toBe("PNG");
  });

  it("formats zero-ish stats as dashes", () => {
    expect(statOrDash(0)).toBe("—");
    expect(statOrDash(null)).toBe("—");
    expect(statOrDash(3)).toBe("3");
  });

  it("formats recent update age", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-29T12:00:00Z"));
    expect(fmtUpdated("2026-05-29T11:58:00Z")).toBe("2m ago");
    expect(fmtUpdated("not a date")).toBe("—");
    vi.useRealTimers();
  });
});

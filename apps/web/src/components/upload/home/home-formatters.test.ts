import { describe, expect, it, vi } from "vitest";
import {
  cardFacts,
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
    const referenceTime = Date.parse("2026-05-29T12:00:00Z");
    expect(fmtUpdated("2026-05-29T11:58:00Z", referenceTime)).toBe("2m ago");
    expect(fmtUpdated("not a date", referenceTime)).toBe("—");
  });

  it("keeps current-time formatting for existing one-argument callers", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-29T12:00:00Z"));

    try {
      expect(fmtUpdated("2026-05-29T11:58:00Z")).toBe("2m ago");
    } finally {
      vi.useRealTimers();
    }
  });

  it("formats near-midnight dates identically across server and browser timezones", () => {
    const originalTimezone = process.env.TZ;

    try {
      const referenceTime = Date.parse("2026-07-13T12:00:00Z");
      process.env.TZ = "UTC";
      const serverText = fmtUpdated("2026-06-04T00:30:00Z", referenceTime);
      process.env.TZ = "America/New_York";
      const browserText = fmtUpdated("2026-06-04T00:30:00Z", referenceTime);

      expect(serverText).toBe("Jun 4");
      expect(browserText).toBe(serverText);
    } finally {
      if (originalTimezone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimezone;
    }
  });

  it("uses a shared render time across relative-date thresholds", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-13T00:00:01Z"));

    try {
      expect(
        fmtUpdated(
          "2026-07-06T00:00:00Z",
          Date.parse("2026-07-12T23:59:59Z"),
        ),
      ).toBe("6d ago");
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a card's facts in plain words and leaves out what is empty", () => {
    expect(cardFacts({ floors: 1, nodes: 3, photos: 0, audioMs: 5_000 })).toEqual([
      "1 plan",
      "3 nodes",
      "00:05 audio",
    ]);
    expect(cardFacts({ floors: 2, nodes: 1, photos: 4 })).toEqual(["2 plans", "1 node", "4 photos"]);
    expect(cardFacts(undefined)).toEqual([]);
  });
});

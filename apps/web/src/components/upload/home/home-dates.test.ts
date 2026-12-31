import { describe, expect, it } from "vitest";
import { fmtShortWhen, relativeTime } from "./home-formatters";

// Days are counted on the calendar, as Survey and Plot do: work from last night is not "Today" the next morning.
describe("dates on Home", () => {
  const morning = new Date(2026, 11, 16, 8).getTime();
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();

  it("says Yesterday only for yesterday", () => {
    expect([at(16, 1), at(15, 7), at(14, 22), at(14, 9)].map((one) => relativeTime(one, morning))).toEqual(["7 hours ago", "Yesterday", "2 days ago", "2 days ago"]);
  });

  it("says Today only for today, and names another year", () => {
    expect([at(16, 1), at(15, 22), at(14, 22)].map((one) => fmtShortWhen(one, morning))).toEqual(["Today", "1d ago", "2d ago"]);
    expect(fmtShortWhen("2026-10-02T12:00:00Z", morning)).toBe("Oct 2");
    expect(fmtShortWhen("2025-10-02T12:00:00Z", morning)).toBe("Oct 2, 2025");
  });
});

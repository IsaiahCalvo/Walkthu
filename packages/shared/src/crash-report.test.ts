import { describe, expect, it } from "vitest";
import {
  browserOf,
  createCrashGate,
  scrubCrashText,
  scrubRoute,
  toReportClientErrorArgs,
} from "./crash-report";

describe("crash reports", () => {
  it("scrubs emails, quoted text, file names, ids, tokens and query strings", () => {
    const out = scrubCrashText(
      `Failed for jo@site.com on "Main Lobby" Site Plan v2.pdf 0b7c2e4a-1111-2222-3333-444455556666 https://x.app/api?token=abc eyJa.eyJb.sig`,
    );
    expect(out).not.toContain("jo@site.com");
    expect(out).not.toContain("Main Lobby");
    expect(out).not.toContain("Site Plan");
    expect(out).not.toContain("0b7c2e4a");
    expect(out).not.toContain("token=abc");
    expect(out).not.toContain("eyJa");
    expect(out).toContain("[email]");
    expect(out).toContain("[file]");
  });

  it("keeps short single-quoted property names", () => {
    expect(scrubCrashText("Cannot read properties of undefined (reading 'x')")).toBe(
      "Cannot read properties of undefined (reading 'x')",
    );
  });

  it("drops ids and queries from routes", () => {
    expect(
      scrubRoute("/walkthroughs/0b7c2e4a-1111-2222-3333-444455556666/nodes/42?tab=a"),
    ).toBe("/walkthroughs/:id/nodes/:id");
  });

  it("names the browser without the full user agent", () => {
    expect(
      browserOf(
        "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari 18");
  });

  it("clips fields for the database function", () => {
    const args = toReportClientErrorArgs({
      kind: "error",
      message: "word ".repeat(100),
      platform: "web-desktop-and-more-than-24-chars",
      repeats: 5000,
      occurredAt: new Date("2026-11-12T00:00:00Z"),
    });
    expect(args.p_message).toHaveLength(300);
    expect(args.p_platform).toHaveLength(24);
    expect(args.p_repeats).toBe(1000);
    expect(args.p_occurred_at).toBe("2026-11-12T00:00:00.000Z");
    expect(args.p_report_id.length).toBeGreaterThan(5);
  });

  it("sends each crash once and at most a few per page", () => {
    const gate = createCrashGate(2);
    const a = { p_kind: "error" as const, p_message: "a", p_stack: null };
    expect(gate(a)).toBe(true);
    expect(gate(a)).toBe(false);
    expect(gate({ ...a, p_message: "b" })).toBe(true);
    expect(gate({ ...a, p_message: "c" })).toBe(false);
  });
});

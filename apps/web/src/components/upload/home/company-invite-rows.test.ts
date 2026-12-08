import { describe, expect, it } from "vitest";
import { companyInviteIsLive } from "@/lib/company-invite-state";
import { companyInviteEndWords } from "./settings-enterprise-workspace-section";

const NOW = Date.parse("2026-12-08T12:00:00Z");

describe("Company invite rows (invites retest Dec 8)", () => {
  it("a pending invite before its end date is live; an ended or answered one is not", () => {
    expect(companyInviteIsLive({ status: "pending", expiresAt: "2026-12-22T12:00:00Z" }, NOW)).toBe(true);
    expect(companyInviteIsLive({ status: "pending", expiresAt: null }, NOW)).toBe(true);
    expect(companyInviteIsLive({ status: "pending", expiresAt: "2026-12-01T00:00:00Z" }, NOW)).toBe(false);
    expect(companyInviteIsLive({ status: "accepted", expiresAt: "2026-12-22T12:00:00Z" }, NOW)).toBe(false);
  });

  it("rows say when they end, or that they ended", () => {
    expect(companyInviteEndWords("2026-12-22T12:00:00Z", NOW)).toMatch(/^ · Expires Dec 22$/);
    expect(companyInviteEndWords("2026-12-01T00:00:00Z", NOW)).toBe(" · Expired. Press Resend invite for a new link.");
    expect(companyInviteEndWords(null, NOW)).toBe("");
  });
});

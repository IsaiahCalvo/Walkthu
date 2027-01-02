import { expect, it } from "vitest";
import { companyInviteIsLive } from "@/lib/company-invite-state";

const NOW = Date.parse("2026-12-08T12:00:00Z");

it("a pending invite before its end date is live; an ended or answered one is not", () => {
  expect(companyInviteIsLive({ status: "pending", expiresAt: "2026-12-22T12:00:00Z" }, NOW)).toBe(true);
  expect(companyInviteIsLive({ status: "pending", expiresAt: null }, NOW)).toBe(true);
  expect(companyInviteIsLive({ status: "pending", expiresAt: "2026-12-01T00:00:00Z" }, NOW)).toBe(false);
  expect(companyInviteIsLive({ status: "accepted", expiresAt: "2026-12-22T12:00:00Z" }, NOW)).toBe(false);
});

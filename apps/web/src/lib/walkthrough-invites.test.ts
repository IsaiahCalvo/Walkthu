import { describe, expect, it } from "vitest";
import {
  inviteFromRow,
  inviteStatusLine,
  isValidInviteEmail,
  normalizeInviteEmail,
  resendWaitMs,
} from "./walkthrough-invites";

const NOW = Date.parse("2026-12-03T12:00:00Z");
const row = {
  id: "i1",
  invitee_email: "a@b.co",
  role: "viewer",
  last_sent_at: null,
  send_count: null,
  accepted_at: null,
  created_at: "2026-12-03T00:00:00Z",
};

describe("walkthrough invites", () => {
  it("checks addresses simply", () => {
    expect(isValidInviteEmail("a@b.co")).toBe(true);
    expect(isValidInviteEmail("a@b")).toBe(false);
    expect(isValidInviteEmail("a b@c.co")).toBe(false);
    expect(normalizeInviteEmail("  A@B.Co ")).toBe("a@b.co");
  });

  it("uses Survey's words: Pending with its end date, then Active", () => {
    expect(inviteStatusLine(inviteFromRow(row), NOW)).toBe("Pending · Email not sent");
    expect(
      inviteStatusLine(
        inviteFromRow(
          { ...row, last_sent_at: "2026-12-03T11:30:00Z", expires_at: "2026-12-10T11:30:00Z" },
          NOW,
        ),
        NOW,
      ),
    ).toBe("Pending · Expires Dec 10");
    expect(
      inviteStatusLine(inviteFromRow({ ...row, accepted_at: "2026-12-03T11:00:00Z" }), NOW),
    ).toBe("Active");
  });

  it("an unopened invite ends at its expiry; an opened one never does", () => {
    const ended = { ...row, expires_at: "2026-12-03T11:00:00Z" };
    expect(inviteFromRow(ended, NOW).state).toBe("expired");
    expect(inviteStatusLine(inviteFromRow(ended, NOW), NOW)).toBe("Expired · Resend it to give them 7 more days.");
    expect(inviteFromRow({ ...ended, accepted_at: "2026-12-02T00:00:00Z" }, NOW).state).toBe("joined");
    expect(inviteFromRow({ ...row, expires_at: "2026-12-10T12:00:00Z" }, NOW).state).toBe("invited");
  });

  it("reads an unknown role as Viewer, never Editor", () => {
    expect(inviteFromRow({ ...row, role: "owner" }).role).toBe("viewer");
  });

  it("waits a minute between sends", () => {
    expect(resendWaitMs(null, NOW)).toBe(0);
    expect(resendWaitMs("2026-12-03T11:59:30Z", NOW)).toBe(30_000);
    expect(resendWaitMs("2026-12-03T11:58:00Z", NOW)).toBe(0);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

import { sendOrganizationInviteEmail } from "./email-server";

describe("sendOrganizationInviteEmail", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("does not block invite creation when Resend is not configured", async () => {
    const result = await sendOrganizationInviteEmail({
      to: "person@example.com",
      organizationName: "Calvo Electric",
      inviteUrl: "https://app.test/invites/token",
      env: {},
    });

    expect(result).toEqual({
      ok: true,
      sent: false,
      reason: "RESEND_API_KEY is not configured.",
    });
  });

  it("sends invite email through Resend when configured", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ id: "email-1" }),
    })) as unknown as typeof fetch;

    const result = await sendOrganizationInviteEmail({
      to: "person@example.com",
      organizationName: "Calvo Electric",
      inviteUrl: "https://app.test/invites/token",
      env: {
        RESEND_API_KEY: "re_test",
        INVITE_EMAIL_FROM: "Walkthrough <invites@example.com>",
      },
      fetchImpl: fetchMock,
    });

    expect(result).toEqual({ ok: true, sent: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_test",
        }),
      }),
    );
  });
});

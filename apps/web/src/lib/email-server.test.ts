import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  kalVoeEmailFrom,
  parseBrevoSender,
  sendCommentMentionEmail,
  sendOrganizationInviteEmail,
} from "./email-server";

describe("sendOrganizationInviteEmail", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("parses named and plain sender addresses for Brevo", () => {
    expect(parseBrevoSender("Walkthrough <invites@example.com>")).toEqual({
      name: "Walkthrough",
      email: "invites@example.com",
    });
    expect(parseBrevoSender("invites@example.com")).toEqual({
      email: "invites@example.com",
    });
  });

  it("formats the shared sender with the Walkthru display name", () => {
    for (const from of [" noreply@kalvoe.com ", "Old Name <noreply@kalvoe.com>"]) {
      expect(parseBrevoSender(kalVoeEmailFrom({ KALVOE_EMAIL_FROM: from })!)).toEqual({
        name: "Kal Voe — Walkthru",
        email: "noreply@kalvoe.com",
      });
    }
    expect(kalVoeEmailFrom({ KALVOE_EMAIL_FROM: " " })).toBeUndefined();
  });

  it("does not block invite creation when Brevo is not configured", async () => {
    const result = await sendOrganizationInviteEmail({
      to: "person@example.com",
      organizationName: "Calvo Electric",
      inviteUrl: "https://app.test/invites/token",
      env: {},
    });

    expect(result).toEqual({
      ok: true,
      sent: false,
      reason: "BREVO_API_KEY is not configured.",
    });
  });

  it("sends invite email through Brevo when configured", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ messageId: "<msg-1@brevo>" }),
    }));

    const result = await sendOrganizationInviteEmail({
      to: "person@example.com",
      organizationName: "Calvo Electric",
      inviteUrl: "https://app.test/invites/token",
      env: {
        BREVO_API_KEY: "xkeysib-test",
        INVITE_EMAIL_FROM: "Walkthrough <invites@example.com>",
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: true, sent: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.brevo.com/v3/smtp/email",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "api-key": "xkeysib-test",
        }),
      }),
    );
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body).toMatchObject({
      sender: { name: "Walkthrough", email: "invites@example.com" },
      to: [{ email: "person@example.com" }],
      subject: "You're invited to Calvo Electric on Walkthru",
    });
    expect(body.textContent).toContain("https://app.test/invites/token");
    expect(body.htmlContent).toContain("https://app.test/invites/token");
  });

  it("sends comment mention email through Brevo when configured", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ messageId: "<msg-2@brevo>" }),
    }));

    const result = await sendCommentMentionEmail({
      to: "person@example.com",
      authorName: "Isaiah",
      walkthroughName: "Site A",
      body: "Check panel B2",
      link: "https://app.test/walkthroughs/1",
      settingsLink: "https://app.test/?section=settings&tab=notifications",
      env: {
        BREVO_API_KEY: "xkeysib-test",
        INVITE_EMAIL_FROM: "no-reply@walkthru.tools",
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: true, sent: true });
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body).toMatchObject({
      sender: { email: "no-reply@walkthru.tools" },
      to: [{ email: "person@example.com" }],
      subject: "Isaiah mentioned you in Site A",
    });
    // Every one says where to turn these emails off (KAL-1088).
    expect(body.textContent).toMatch(/You can turn these emails off in Settings, Notifications:\nhttps:\/\/app\.test\/\?section=settings&tab=notifications$/);
    expect(body.htmlContent).toContain('<a href="https://app.test/?section=settings&amp;tab=notifications">Settings, Notifications</a>');
  });
});

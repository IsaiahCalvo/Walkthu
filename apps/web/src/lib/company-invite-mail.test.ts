// Live Walkthru has no Brevo key, so Company invites go out through
// Survey's sender; with a key set, the direct path still runs.
import { beforeEach, describe, expect, it, vi } from "vitest";

const direct = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email-server", () => ({ sendOrganizationInviteEmail: direct }));

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ functions: { invoke } })),
}));

import { sendCompanyInviteEmail } from "./company-invite-mail";

const input = {
  inviteId: "inv-1",
  to: "new@company.test",
  organizationName: "Kal Voe",
  inviteUrl: "https://walkthru.tools/invites/tok",
  inviterName: "Dana",
  role: "a member",
};

beforeEach(() => {
  direct.mockReset();
  invoke.mockReset();
});

describe("Company invite email", () => {
  it("uses Survey's sender when Walkthru has no mail key", async () => {
    direct.mockResolvedValue({ ok: true, sent: false, reason: "BREVO_API_KEY is not configured." });
    invoke.mockResolvedValue({ data: {}, error: null });
    await expect(sendCompanyInviteEmail(input)).resolves.toEqual({ sent: true });
    expect(invoke).toHaveBeenCalledWith("send-email", {
      body: expect.objectContaining({
        to: "new@company.test",
        template: "walkthru-company-invite",
        data: expect.objectContaining({ inviteId: "inv-1", companyName: "Kal Voe", inviteUrl: input.inviteUrl }),
      }),
    });
  });

  it("keeps the direct path when it sends", async () => {
    direct.mockResolvedValue({ ok: true, sent: true });
    await expect(sendCompanyInviteEmail(input)).resolves.toMatchObject({ sent: true });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("sends nothing through Survey without the invite's id", async () => {
    direct.mockResolvedValue({ ok: true, sent: false, reason: "BREVO_API_KEY is not configured." });
    await expect(sendCompanyInviteEmail({ ...input, inviteId: null })).resolves.toMatchObject({ sent: false });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("doesn't send twice when the direct path fails for another reason", async () => {
    direct.mockResolvedValue({ ok: true, sent: false, reason: "Brevo said no." });
    await expect(sendCompanyInviteEmail(input)).resolves.toMatchObject({ sent: false });
    expect(invoke).not.toHaveBeenCalled();
  });
});

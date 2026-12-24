import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createClient: vi.fn(),
  getSession: vi.fn(),
  deleteSuite: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));
vi.mock("@/lib/account-deletion", () => ({
  deleteSuiteAccount: mocks.deleteSuite,
}));

import { deleteAccountAction } from "./account-actions";

describe("deleteAccountAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "trusted-user" });
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: { id: "trusted-user", email: "owner@example.com" },
          },
          error: null,
        }),
        getSession: mocks.getSession,
        signOut: mocks.signOut,
      },
    });
    mocks.getSession.mockResolvedValue({
      data: { session: { access_token: "person-token" } },
      error: null,
    });
    mocks.deleteSuite.mockResolvedValue({ ok: true });
    mocks.signOut.mockResolvedValue({ error: null });
  });

  it("derives identity from the verified session and accepts exact email confirmation", async () => {
    await expect(
      deleteAccountAction({ confirmation: " OWNER@EXAMPLE.COM " }),
    ).resolves.toEqual({ ok: true });

    expect(mocks.deleteSuite).toHaveBeenCalledWith("person-token");
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rejects a confirmation mismatch before deleting anything", async () => {
    await expect(
      deleteAccountAction({ confirmation: "other@example.com" }),
    ).resolves.toEqual({
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    });

    expect(mocks.deleteSuite).not.toHaveBeenCalled();
  });

  it("rejects malformed untrusted action input", async () => {
    await expect(
      deleteAccountAction({ confirmation: 42 } as unknown as {
        confirmation: string;
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    });
    expect(mocks.deleteSuite).not.toHaveBeenCalled();
  });

  it("rejects when remote Auth identity differs from the trusted session", async () => {
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: {
            user: { id: "different-user", email: "owner@example.com" },
          },
          error: null,
        }),
        getSession: mocks.getSession,
        signOut: mocks.signOut,
      },
    });

    await expect(
      deleteAccountAction({ confirmation: "owner@example.com" }),
    ).resolves.toEqual({
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    });
    expect(mocks.deleteSuite).not.toHaveBeenCalled();
  });
});

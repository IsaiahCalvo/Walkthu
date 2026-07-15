import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createClient: vi.fn(),
  createAdmin: vi.fn(),
  deletePrepared: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createAdmin,
}));
vi.mock("@/lib/account-deletion", () => ({
  deletePreparedSupabaseAccount: mocks.deletePrepared,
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
        signOut: mocks.signOut,
      },
    });
    mocks.createAdmin.mockReturnValue({ kind: "admin" });
    mocks.deletePrepared.mockResolvedValue({ ok: true });
    mocks.signOut.mockResolvedValue({ error: null });
  });

  it("derives identity from the verified session and accepts exact email confirmation", async () => {
    await expect(
      deleteAccountAction({ confirmation: " OWNER@EXAMPLE.COM " }),
    ).resolves.toEqual({ ok: true });

    expect(mocks.deletePrepared).toHaveBeenCalledWith({
      admin: { kind: "admin" },
      userId: "trusted-user",
    });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rejects a confirmation mismatch before creating an admin client", async () => {
    await expect(
      deleteAccountAction({ confirmation: "other@example.com" }),
    ).resolves.toEqual({
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    });

    expect(mocks.createAdmin).not.toHaveBeenCalled();
    expect(mocks.deletePrepared).not.toHaveBeenCalled();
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
    expect(mocks.createAdmin).not.toHaveBeenCalled();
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
        signOut: mocks.signOut,
      },
    });

    await expect(
      deleteAccountAction({ confirmation: "owner@example.com" }),
    ).resolves.toEqual({
      ok: false,
      reason: "Confirm account deletion with your full email address.",
    });
    expect(mocks.deletePrepared).not.toHaveBeenCalled();
  });
});

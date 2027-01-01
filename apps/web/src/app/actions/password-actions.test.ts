import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  checkSignOut: vi.fn(),
  rpc: vi.fn(),
  updateUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-host": "walkthru.kalvoe.com", "x-forwarded-proto": "https" }),
}));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ id: "user-1", email: "owner@example.com", displayName: "Owner Person" }),
}));
vi.mock("@/lib/env", () => ({
  getPublicSupabaseEnv: () => ({ url: "https://db.example", publishableKey: "key", dbSchema: "walkthru" }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.checkSignOut,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
    },
  }),
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    schema: () => ({ rpc: mocks.rpc }),
    auth: {
      getUser: mocks.getUser,
      getSession: async () => ({ data: { session: { access_token: "person-token" } } }),
      updateUser: mocks.updateUser,
    },
  }),
}));

import { changePasswordAction, sendOwnPasswordResetAction } from "./password-actions";

const STRONG = "Cider-Cloud-62-Mittens!";
const input = { currentPassword: "Old-Password-1!", newPassword: STRONG, confirmPassword: STRONG };

describe("password actions", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock.mockResolvedValue(new Response("{}")));
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1", email: "owner@example.com" } } });
    mocks.signInWithPassword.mockResolvedValue({ error: null });
    mocks.checkSignOut.mockResolvedValue({ error: null });
    mocks.rpc.mockResolvedValue({ error: null });
    mocks.updateUser.mockResolvedValue({ error: null });
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it("checks the current password, asks the database, then saves the new one", async () => {
    await expect(changePasswordAction({ ...input, captchaToken: "human" })).resolves.toMatchObject({ ok: true });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({
      email: "owner@example.com", password: input.currentPassword, options: { captchaToken: "human" },
    });
    expect(mocks.rpc).toHaveBeenCalledWith("begin_auth_change", { p_action: "password" });
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: STRONG, current_password: input.currentPassword });
    expect(mocks.rpc.mock.invocationCallOrder[0]).toBeLessThan(mocks.updateUser.mock.invocationCallOrder[0]!);
  });

  it("changes nothing on a wrong current password, a weak new one or a mismatch", async () => {
    mocks.signInWithPassword.mockResolvedValueOnce({ error: { code: "invalid_credentials" } });
    await expect(changePasswordAction(input)).resolves.toEqual({ ok: false, reason: "Current password is incorrect" });
    await expect(changePasswordAction({ ...input, newPassword: "weak", confirmPassword: "weak" })).resolves.toMatchObject({ ok: false });
    await expect(changePasswordAction({ ...input, confirmPassword: "x" })).resolves.toMatchObject({ ok: false });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("KAL-1086: says when the sign-in server asks whether a person is here", async () => {
    const error = { code: "captcha_failed", message: "captcha protection: request disallowed" };
    const asked = { ok: false, reason: "The security check failed. Try again.", error: { code: "captcha_failed" } };
    mocks.signInWithPassword.mockResolvedValueOnce({ error });
    await expect(changePasswordAction(input)).resolves.toMatchObject(asked);
    expect(mocks.updateUser).not.toHaveBeenCalled();
    mocks.resetPasswordForEmail.mockResolvedValueOnce({ error });
    await expect(sendOwnPasswordResetAction()).resolves.toMatchObject(asked);
    await sendOwnPasswordResetAction({ captchaToken: "pass" });
    expect(mocks.resetPasswordForEmail).toHaveBeenLastCalledWith("owner@example.com", expect.objectContaining({ captchaToken: "pass" }));
  });

  it("stops when the database refuses, as it does for an agent", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    await expect(changePasswordAction(input)).resolves.toMatchObject({ ok: false });
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("sends a reset link to the signed-in person's own email only", async () => {
    await expect(sendOwnPasswordResetAction()).resolves.toEqual({ ok: true });
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith("owner@example.com", {
      redirectTo: expect.stringContaining("https://walkthru.kalvoe.com/auth/callback"),
    });
  });
});

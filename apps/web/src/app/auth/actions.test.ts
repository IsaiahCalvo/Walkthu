import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithPasswordMock = vi.fn();
const signUpMock = vi.fn();
const signOutMock = vi.fn();
const resetPasswordForEmailMock = vi.fn();
const updateUserMock = vi.fn();
const signInWithOAuthMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  auth: {
    signInWithPassword: signInWithPasswordMock,
    signUp: signUpMock,
    signOut: signOutMock,
    resetPasswordForEmail: resetPasswordForEmailMock,
    updateUser: updateUserMock,
    signInWithOAuth: signInWithOAuthMock,
  },
}));

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({
      "x-forwarded-host": "walkthu-nightly.vercel.app",
      "x-forwarded-proto": "https",
    }),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const error = new Error("NEXT_REDIRECT") as Error & { url: string };
    error.url = url;
    throw error;
  }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: () => createClientMock(),
}));

import {
  requestPasswordResetAction,
  signInAction,
  signInWithOAuthAction,
  signUpAction,
  updatePasswordAction,
} from "./actions";

describe("auth actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInWithPasswordMock.mockResolvedValue({ error: null });
    signUpMock.mockResolvedValue({ data: { session: null }, error: null });
    signOutMock.mockResolvedValue({ error: null });
    resetPasswordForEmailMock.mockResolvedValue({ error: null });
    updateUserMock.mockResolvedValue({ error: null });
    signInWithOAuthMock.mockResolvedValue({
      data: { url: "https://idp.example/authorize" },
      error: null,
    });
    vi.unstubAllEnvs();
  });

  it("sends the reset link back through the callback to the new-password page", async () => {
    const error = await captureRedirect(
      requestPasswordResetAction(credentials("person@example.com", "")),
    );

    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("person@example.com", {
      redirectTo:
        "https://walkthu-nightly.vercel.app/auth/callback?next=%2Fauth%2Fupdate-password",
    });
    expect(error.url).toContain("reset%20link");
  });

  it("answers the same whether or not a reset email exists", async () => {
    const sent = await captureRedirect(
      requestPasswordResetAction(credentials("person@example.com", "")),
    );
    resetPasswordForEmailMock.mockRejectedValueOnce(new Error("User not found"));
    const missing = await captureRedirect(
      requestPasswordResetAction(credentials("nobody@example.com", "")),
    );

    expect(missing.url).toBe(sent.url);
    expect(missing.url).not.toContain("nobody");
  });

  it("rejects a short or mismatched new password before Supabase", async () => {
    const short = new FormData();
    short.set("password", "abc");
    short.set("confirmPassword", "abc");
    expect((await captureRedirect(updatePasswordAction(short))).url).toContain(
      "at%20least%208",
    );

    const mismatch = new FormData();
    mismatch.set("password", "long-enough-1");
    mismatch.set("confirmPassword", "long-enough-2");
    expect((await captureRedirect(updatePasswordAction(mismatch))).url).toContain(
      "do%20not%20match",
    );
    expect(updateUserMock).not.toHaveBeenCalled();
  });

  it("saves a valid new password and goes home", async () => {
    const form = new FormData();
    form.set("password", "long-enough-1");
    form.set("confirmPassword", "long-enough-1");

    const error = await captureRedirect(updatePasswordAction(form));

    expect(updateUserMock).toHaveBeenCalledWith({ password: "long-enough-1" });
    expect(error.url).toBe("/");
  });

  it("refuses a sign-in provider that is not switched on", async () => {
    vi.stubEnv("AUTH_OAUTH_PROVIDERS", "custom:kalvoe");
    const form = new FormData();
    form.set("provider", "google");

    const error = await captureRedirect(signInWithOAuthAction(form));

    expect(error.url).toContain("not%20available");
    expect(signInWithOAuthMock).not.toHaveBeenCalled();
  });

  it("sends a switched-on provider to its sign-in page with a callback", async () => {
    vi.stubEnv("AUTH_OAUTH_PROVIDERS", "custom:kalvoe");
    const form = new FormData();
    form.set("provider", "custom:kalvoe");

    const error = await captureRedirect(signInWithOAuthAction(form));

    expect(signInWithOAuthMock).toHaveBeenCalledWith({
      provider: "custom:kalvoe",
      options: {
        redirectTo: "https://walkthu-nightly.vercel.app/auth/callback",
        queryParams: { prompt: "select_account" },
      },
    });
    expect(error.url).toBe("https://idp.example/authorize");
  });

  it("returns to where the person was going after a sign-in, such as an invite", async () => {
    const form = credentials("person@example.com", "long-enough-1");
    form.set("next", "/invites/abc");
    expect((await captureRedirect(signInAction(form))).url).toBe("/invites/abc");

    signInWithPasswordMock.mockResolvedValueOnce({ error: { message: "bad" } });
    const failed = await captureRedirect(signInAction(form));
    expect(failed.url).toContain("next=%2Finvites%2Fabc");
  });

  it("never returns to another site after a sign-in", async () => {
    const form = credentials("person@example.com", "long-enough-1");
    form.set("next", "//evil.example");
    expect((await captureRedirect(signInAction(form))).url).toBe("/");
  });

  it("sends the return path through a provider's callback", async () => {
    vi.stubEnv("AUTH_OAUTH_PROVIDERS", "custom:kalvoe");
    const form = new FormData();
    form.set("provider", "custom:kalvoe");
    form.set("next", "/invites/abc");

    await captureRedirect(signInWithOAuthAction(form));

    expect(signInWithOAuthMock).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          redirectTo:
            "https://walkthu-nightly.vercel.app/auth/callback?next=%2Finvites%2Fabc",
        }),
      }),
    );
  });

  it("rejects a modified sign-in form with an invalid email before Supabase", async () => {
    const error = await captureRedirect(
      signInAction(credentials("not-an-email", "secret")),
    );

    expect(error.url).toContain("Email%20or%20password%20is%20incorrect");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("does not expose a Supabase sign-in error", async () => {
    signInWithPasswordMock.mockResolvedValue({
      error: { message: "Invalid login for person@example.com in project abc" },
    });

    const error = await captureRedirect(
      signInAction(credentials("person@example.com", "wrong-password")),
    );

    expect(error.url).toContain("Email%20or%20password%20is%20incorrect");
    expect(error.url).not.toContain("person%40example.com");
    expect(error.url).not.toContain("project%20abc");
  });

  it("rejects an invalid signup email before Supabase sends mail", async () => {
    const error = await captureRedirect(
      signUpAction(credentials("invalid", "secret")),
    );

    expect(error.url).toContain("Enter%20a%20valid%20email%20address");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects a short password before Supabase on sign up", async () => {
    const error = await captureRedirect(
      signUpAction(credentials("person@example.com", "short")),
    );

    expect(error.url).toContain("view=create");
    expect(error.url).toContain("Use%20at%20least%208%20characters");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns the same external outcome for a new and duplicate signup", async () => {
    signUpMock
      .mockResolvedValueOnce({
        data: { session: { access_token: "new-session" } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { session: null },
        error: { message: "User already registered" },
      });

    const accepted = await captureRedirect(
      signUpAction(credentials("person@example.com", "long-enough-1")),
    );
    const duplicate = await captureRedirect(
      signUpAction(credentials("person@example.com", "long-enough-1")),
    );

    expect(accepted.url).toBe(duplicate.url);
    expect(accepted.url).toContain("Account%20request%20received");
    expect(accepted.url).not.toContain("person%40example.com");
    expect(accepted.url).not.toContain("already%20registered");
    expect(signOutMock).toHaveBeenCalledOnce();
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });
});

function credentials(email: string, password: string): FormData {
  const formData = new FormData();
  formData.set("email", email);
  formData.set("password", password);
  return formData;
}

async function captureRedirect(
  promise: Promise<never | void>,
): Promise<Error & { url: string }> {
  try {
    await promise;
  } catch (error) {
    return error as Error & { url: string };
  }
  throw new Error("Expected redirect");
}

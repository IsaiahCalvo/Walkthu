import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithPasswordMock = vi.fn();
const signUpMock = vi.fn();
const signOutMock = vi.fn();
const resetPasswordForEmailMock = vi.fn();
const updateUserMock = vi.fn();
const setSessionMock = vi.fn();
const getUserMock = vi.fn();
const signInWithOAuthMock = vi.fn();
const signInWithSSOMock = vi.fn();
const rpcMock = vi.fn();
const schemaMock = vi.fn(() => ({ rpc: rpcMock }));
const createClientMock = vi.fn(async () => ({
  schema: schemaMock,
  auth: {
    signInWithSSO: signInWithSSOMock,
    signInWithPassword: signInWithPasswordMock,
    signUp: signUpMock,
    signOut: signOutMock,
    resetPasswordForEmail: resetPasswordForEmailMock,
    updateUser: updateUserMock,
    setSession: setSessionMock,
    getUser: getUserMock,
    signInWithOAuth: signInWithOAuthMock,
  },
}));

// The reset link's own client: not tied to this browser (lib/reset-link.ts).
const plainClientMock = vi.fn((..._args: unknown[]) => ({ auth: { resetPasswordForEmail: resetPasswordForEmailMock } }));
vi.mock("@supabase/supabase-js", async (original) => ({
  ...(await original<object>()),
  createClient: (...args: unknown[]) => plainClientMock(...args),
}));
vi.mock("@/lib/env", async (original) => ({
  ...(await original<object>()),
  getPublicSupabaseEnv: () => ({ url: "https://db.example", publishableKey: "pk", dbSchema: "walkthru" }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ set: vi.fn() }),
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

import { halfSignIn, signIn } from "@/test/sign-ins";
import {
  openResetLinkAction,
  requestPasswordResetAction,
  signInAction,
  signOutAction,
  signInWithCompanyAction,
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
    getUserMock.mockResolvedValue({ data: { user: { email: "person@example.com" } }, error: null });
    signInWithOAuthMock.mockResolvedValue({
      data: { url: "https://idp.example/authorize" },
      error: null,
    });
    signInWithSSOMock.mockResolvedValue({
      data: { url: "https://login.acme.example/saml" },
      error: null,
    });
    rpcMock.mockResolvedValue({ data: false, error: null });
    vi.unstubAllEnvs();
  });

  it("KAL-1078: sends a sign-in from the desktop app back to that computer, and to nowhere else", async () => {
    const form = new FormData();
    form.set("provider", "google");
    form.set("company", "acme.example");
    vi.stubEnv("AUTH_OAUTH_PROVIDERS", "google");
    const here = "http://127.0.0.1:50123/0123456789abcdef01234567";
    for (const [value, to] of [[here, here], ["https://evil.example/", "https://walkthu-nightly.vercel.app/auth/callback"]]) {
      form.set("desktopReturn", value);
      await captureRedirect(signInWithOAuthAction(form));
      expect(signInWithOAuthMock.mock.lastCall?.[0].options.redirectTo).toBe(to);
      await captureRedirect(signInWithCompanyAction(form));
      expect(signInWithSSOMock.mock.lastCall?.[0].options.redirectTo).toBe(to);
    }
  });

  it("passes the human verification token to each password-based auth request", async () => {
    const form = credentials("person@example.com", "Cider-Cloud-62-Mittens!");
    form.set("cf-turnstile-response", "challenge-token");
    await captureRedirect(signInAction(form));
    expect(signInWithPasswordMock).toHaveBeenCalledWith(expect.objectContaining({
      options: { captchaToken: "challenge-token" },
    }));
    await captureRedirect(signUpAction(form));
    expect(signUpMock).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ captchaToken: "challenge-token" }),
    }));
    await captureRedirect(requestPasswordResetAction(form));
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("person@example.com", expect.objectContaining({
      captchaToken: "challenge-token",
    }));
    form.set("company", "acme.example");
    await captureRedirect(signInWithCompanyAction(form));
    expect(signInWithSSOMock).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ captchaToken: "challenge-token" }),
    }));
  });

  it("KAL-1086: hands the question back when the sign-in server asks whether a person is here", async () => {
    const error = { code: "captcha_failed", message: "captcha protection: request disallowed" };
    const form = credentials("person@example.com", "Cider-Cloud-62-Mittens!");
    form.set("company", "acme.example");
    for (const [mock, action] of [
      [signInWithPasswordMock, signInAction],
      [signUpMock, signUpAction],
      [resetPasswordForEmailMock, requestPasswordResetAction],
      [signInWithSSOMock, signInWithCompanyAction],
    ] as const) {
      mock.mockResolvedValueOnce({ data: { session: null }, error });
      await expect(action(form)).resolves.toEqual({ error: { code: "captcha_failed", message: "The security check failed. Try again." } });
    }
  });

  it("steers a password sign-in to company sign-in when the company asks for it", async () => {
    rpcMock.mockImplementation(async (fn: string) => ({
      data: fn === "sso_required_for_email",
      error: null,
    }));
    const form = credentials("jane@acme.com", "long-enough-1");
    form.set("next", "/invites/abc");

    const error = await captureRedirect(signInAction(form));

    expect(schemaMock).toHaveBeenCalledWith("public");
    expect(rpcMock).toHaveBeenCalledWith("sso_required_for_email", { p_email: "jane@acme.com" });
    expect(signInWithPasswordMock).not.toHaveBeenCalled();
    const url = new URL(error.url, "https://x.example");
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("view")).toBe("company");
    expect(url.searchParams.get("domain")).toBe("acme.com");
    expect(url.searchParams.get("next")).toBe("/invites/abc");
    expect(url.searchParams.get("error")).toContain("acme.com asks you to sign in with your work account");
  });

  it("goes on to the code when the account asks for one, keeping where the person was going (KAL-1086)", async () => {
    signInWithPasswordMock.mockResolvedValue({ data: { session: halfSignIn() }, error: null });
    const form = credentials("person@example.com", "long-enough-1");
    expect((await captureRedirect(signInAction(form))).url).toBe("/auth?view=code");
    form.set("next", "/invites/abc");
    expect((await captureRedirect(signInAction(form))).url).toBe("/auth?view=code&next=%2Finvites%2Fabc");
    // Nothing is asked as someone who is not in yet.
    expect(rpcMock).not.toHaveBeenCalledWith("my_sign_in_needs_sso");
    signInWithPasswordMock.mockResolvedValue({ data: { session: signIn({ twoStep: false }) }, error: null });
    expect((await captureRedirect(signInAction(form))).url).toBe("/invites/abc");
  });

  it("signs out a password session whose company asks for its own sign-in", async () => {
    rpcMock.mockImplementation(async (fn: string) => ({
      data: fn === "my_sign_in_needs_sso",
      error: null,
    }));

    const error = await captureRedirect(
      signInAction(credentials("jane@acme.com", "long-enough-1")),
    );

    expect(signInWithPasswordMock).toHaveBeenCalled();
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
    expect(error.url).toContain("view=company");
  });

  it("signs out this device only, so a walk open elsewhere stays open", async () => {
    const error = await captureRedirect(signOutAction());
    expect(signOutMock).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(error.url).toContain("/auth");
  });

  it("lets a password sign-in stand when the company check fails", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "offline" } });
    const error = await captureRedirect(
      signInAction(credentials("jane@acme.com", "long-enough-1")),
    );
    expect(error.url).toBe("/");
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it("sends company sign-in to the company's page by domain, back through the callback", async () => {
    const form = new FormData();
    form.set("company", "  Jane@Acme.com ");
    form.set("next", "/invites/abc");

    const error = await captureRedirect(signInWithCompanyAction(form));

    expect(signInWithSSOMock).toHaveBeenCalledWith({
      domain: "acme.com",
      options: {
        redirectTo:
          "https://walkthu-nightly.vercel.app/auth/callback?next=%2Finvites%2Fabc",
      },
    });
    expect(error.url).toBe("https://login.acme.example/saml");
  });

  it("says plainly when a company has no sign-in set up", async () => {
    signInWithSSOMock.mockResolvedValue({
      data: null,
      error: { code: "sso_provider_not_found", message: "No SSO provider assigned for this domain" },
    });
    const form = new FormData();
    form.set("company", "https://www.acme.com/about");

    const error = await captureRedirect(signInWithCompanyAction(form));
    const url = new URL(error.url, "https://x.example");

    expect(url.searchParams.get("view")).toBe("company");
    expect(url.searchParams.get("domain")).toBe("acme.com");
    expect(url.searchParams.get("error")).toBe(
      "Company sign-in isn't set up for acme.com yet. Your company's owner sets it up in Survey, under Company. Sign in with your email for now.",
    );
  });

  it("asks for a domain before calling Supabase when the company field is empty", async () => {
    const form = new FormData();
    form.set("company", "not a domain");
    const error = await captureRedirect(signInWithCompanyAction(form));
    expect(error.url).toContain("view=company");
    expect(error.url).toContain("work+email");
    expect(signInWithSSOMock).not.toHaveBeenCalled();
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
    expect(plainClientMock.mock.calls[0]![2]).toMatchObject({ auth: { flowType: "implicit", persistSession: false } });
  });

  it("opens a reset link in any browser, and holds it to the company's own sign-in", async () => {
    const link = { accessToken: "a", refreshToken: "r" };
    setSessionMock.mockResolvedValue({ data: { user: { email: "jane@acme.com" } }, error: null });
    rpcMock.mockResolvedValue({ data: false, error: null });
    expect(await openResetLinkAction(link)).toEqual({ ok: true, to: "/auth/update-password" });
    expect(setSessionMock).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });

    rpcMock.mockResolvedValue({ data: true, error: null });
    const company = await openResetLinkAction(link);
    expect(company.ok).toBe(false);
    expect(company.to).toContain("view=company");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });

    setSessionMock.mockResolvedValue({ data: { user: null }, error: { message: "dead" } });
    const dead = await openResetLinkAction(link);
    expect(dead.to).toContain("view=forgot");
    expect(decodeURIComponent(dead.to)).toContain("That reset link has expired.");
  });

  it("retains the walk on the sign-in page without putting the document in the reset email", async () => {
    const form = credentials("person@example.com", "");
    const next = "/walkthroughs/w1?share=1";
    form.set("next", next);
    const notice = await captureRedirect(requestPasswordResetAction(form));
    expect(new URL(notice.url, "https://app.example").searchParams.get("next")).toBe(next);
    const { redirectTo } = resetPasswordForEmailMock.mock.calls[0][1];
    expect(new URL(redirectTo).searchParams.get("next")).toBe("/auth/update-password");

    form.set("email", "invalid");
    const retry = await captureRedirect(requestPasswordResetAction(form));
    expect(new URL(retry.url, "https://app.example").searchParams.get("next")).toBe(next);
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

  it("rejects a new password that misses Survey's rules, or doesn't match, before saving it", async () => {
    for (const weak of ["abc", "long-enough-1", "Long enough 1!", "Person-Ladder-42!"]) {
      const form = new FormData();
      form.set("password", weak);
      form.set("confirmPassword", weak);
      expect((await captureRedirect(updatePasswordAction(form))).url).toContain(
        "meets%20every%20rule",
      );
    }

    const mismatch = new FormData();
    mismatch.set("password", STRONG);
    mismatch.set("confirmPassword", `${STRONG}x`);
    expect((await captureRedirect(updatePasswordAction(mismatch))).url).toContain(
      "do%20not%20match",
    );
    expect(updateUserMock).not.toHaveBeenCalled();
  });

  it("saves a valid new password and goes home", async () => {
    const form = new FormData();
    form.set("password", STRONG);
    form.set("confirmPassword", STRONG);

    const error = await captureRedirect(updatePasswordAction(form));

    expect(updateUserMock).toHaveBeenCalledWith({ password: STRONG });
    // Survey's database refuses a new password nobody asked for (begin_auth_change).
    expect(rpcMock).toHaveBeenCalledWith("begin_auth_change", { p_action: "password" });
    expect(rpcMock.mock.invocationCallOrder[0]).toBeLessThan(updateUserMock.mock.invocationCallOrder[0]!);
    expect(error.url).toBe("/");
  });

  it("says plainly when the sign-in server turns a new password down", async () => {
    updateUserMock.mockResolvedValueOnce({
      error: { code: "weak_password", message: "Password is known to be weak and easy to guess" },
    });
    const form = new FormData();
    form.set("password", STRONG);
    form.set("confirmPassword", STRONG);

    const error = await captureRedirect(updatePasswordAction(form));

    expect(error.url).toContain("too%20easy%20to%20guess");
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

  it("never maps backend 504/5xx or network errors to an invalid password message", async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      error: { name: "AuthRetryableFetchError", status: 504, message: "Gateway Timeout" },
    });
    const gatewayTimeout = await captureRedirect(
      signInAction(credentials("person@example.com", "valid-password")),
    );
    const timeoutUrl = new URL(gatewayTimeout.url, "https://x.example");
    expect(timeoutUrl.searchParams.get("error")).toBe("Sign-in timed out. Please try again.");
    expect(timeoutUrl.searchParams.get("error")).not.toContain("Email or password is incorrect");

    signInWithPasswordMock.mockResolvedValueOnce({
      error: { name: "AuthRetryableFetchError", status: 503, message: "Service Unavailable" },
    });
    const unavailable = await captureRedirect(
      signInAction(credentials("person@example.com", "valid-password")),
    );
    const unavailableUrl = new URL(unavailable.url, "https://x.example");
    expect(unavailableUrl.searchParams.get("error")).toBe(
      "Sign-in is temporarily unavailable. Please try again in a moment.",
    );
    expect(unavailableUrl.searchParams.get("error")).not.toContain("Email or password is incorrect");

    signInWithPasswordMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const networkFailure = await captureRedirect(
      signInAction(credentials("person@example.com", "valid-password")),
    );
    const networkUrl = new URL(networkFailure.url, "https://x.example");
    expect(networkUrl.searchParams.get("error")).toBe(
      "Sign-in is temporarily unavailable. Please try again in a moment.",
    );
  });

  it("times out a stalled signInWithPassword request instead of hanging for minutes", async () => {
    vi.useFakeTimers();
    try {
      signInWithPasswordMock.mockReturnValueOnce(new Promise(() => {}));
      const pending = captureRedirect(
        signInAction(credentials("person@example.com", "valid-password")),
      );
      await vi.advanceTimersByTimeAsync(15_000);
      const redirected = await pending;
      const url = new URL(redirected.url, "https://x.example");
      expect(url.pathname).toBe("/auth");
      expect(url.searchParams.get("error")).toBe("Sign-in timed out. Please try again.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not let a stalled company SSO lookup block password sign-in", async () => {
    vi.useFakeTimers();
    try {
      rpcMock.mockImplementation((fn: string) =>
        fn === "sso_required_for_email"
          ? new Promise(() => {})
          : Promise.resolve({ data: false, error: null }),
      );
      const pending = captureRedirect(
        signInAction(credentials("person@example.com", "valid-password")),
      );
      await vi.advanceTimersByTimeAsync(4_000);
      const redirected = await pending;
      expect(redirected.url).toBe("/");
      expect(signInWithPasswordMock).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects an invalid signup email before Supabase sends mail", async () => {
    const error = await captureRedirect(
      signUpAction(credentials("invalid", "secret")),
    );

    expect(error.url).toContain("Enter%20a%20valid%20email%20address");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects a password that misses Survey's rules before Supabase on sign up", async () => {
    for (const weak of ["short", "long-enough-1", "Person-Ladder-42!"]) {
      const error = await captureRedirect(
        signUpAction(credentials("person@example.com", weak)),
      );
      expect(error.url).toContain("view=create");
      expect(error.url).toContain("meets%20every%20rule");
    }
    const named = credentials("new@example.com", "Jordan-Ladder-42!");
    named.set("firstName", "Jordan");
    named.set("lastName", "Reyes");
    expect((await captureRedirect(signUpAction(named))).url).toContain("meets%20every%20rule");
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("saves the names and the terms tick the way Survey does", async () => {
    const form = credentials("person@example.com", STRONG);
    form.set("firstName", "Mary Ann");
    form.set("lastName", "Reyes");
    form.set("agreedToTerms", "yes");
    await captureRedirect(signUpAction(form));
    expect(signUpMock.mock.calls.at(-1)?.[0].options.data).toMatchObject({
      display_name: "Mary Ann Reyes",
      first_name: "Mary Ann",
      last_name: "Reyes",
      full_name: "Mary Ann Reyes",
      terms_accepted: { terms: "2026-11-02", privacy: "2026-11-02" },
    });
  });

  it("rejects a sign-up whose two passwords don't match", async () => {
    const form = credentials("person@example.com", STRONG);
    form.set("confirmPassword", `${STRONG}x`);

    const error = await captureRedirect(signUpAction(form));

    expect(error.url).toContain("view=create");
    expect(error.url).toContain("do%20not%20match");
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it("says plainly when the sign-in server turns a sign-up password down", async () => {
    signUpMock.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { code: "weak_password", message: "Password is known to be weak and easy to guess" },
    });

    const error = await captureRedirect(signUpAction(credentials("person@example.com", STRONG)));

    expect(error.url).toContain("view=create");
    expect(error.url).toContain("too%20easy%20to%20guess");
    expect(error.url).not.toContain("person%40example.com");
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
      signUpAction(credentials("person@example.com", STRONG)),
    );
    const duplicate = await captureRedirect(
      signUpAction(credentials("person@example.com", STRONG)),
    );

    expect(accepted.url).toBe(duplicate.url);
    expect(accepted.url).toContain("confirmation%20link");
    expect(accepted.url).not.toContain("person%40example.com");
    expect(accepted.url).not.toContain("already%20registered");
    expect(signOutMock).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
  });
});

const STRONG = "Tidy-Ladder-42!";

function credentials(email: string, password: string): FormData {
  const formData = new FormData();
  formData.set("email", email);
  formData.set("password", password);
  return formData;
}

async function captureRedirect(
  promise: Promise<unknown>,
): Promise<Error & { url: string }> {
  try {
    await promise;
  } catch (error) {
    return error as Error & { url: string };
  }
  throw new Error("Expected redirect");
}

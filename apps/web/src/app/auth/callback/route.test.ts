import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPKCECodeVerifierMissingError } from "@supabase/supabase-js";
import { NextRequest } from "next/server";

const exchangeCodeForSessionMock = vi.fn();
const verifyOtpMock = vi.fn();
const signOutMock = vi.fn();
const rpcMock = vi.fn();

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    schema: () => ({ rpc: rpcMock }),
    auth: {
      exchangeCodeForSession: exchangeCodeForSessionMock,
      verifyOtp: verifyOtpMock,
      signOut: signOutMock,
    },
  }),
}));

import { halfSignIn } from "@/test/sign-ins";
import { GET } from "./route";

describe("auth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });
    verifyOtpMock.mockResolvedValue({ error: null });
    rpcMock.mockResolvedValue({ data: false, error: null });
  });

  it("signs out a session made another way when the company asks for its own sign-in", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({
      data: { user: { email: "jane@acme.com" } },
      error: null,
    });
    rpcMock.mockResolvedValue({ data: true, error: null });

    const response = await GET(
      new NextRequest("https://app.example/auth/callback?code=abc&next=%2Finvites%2Fx"),
    );

    expect(rpcMock).toHaveBeenCalledWith("my_sign_in_needs_sso");
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/auth");
    expect(location.searchParams.get("view")).toBe("company");
    expect(location.searchParams.get("domain")).toBe("acme.com");
    expect(location.searchParams.get("next")).toBe("/invites/x");
  });

  it("asks for the code first when the account wants one: Google, a company or a mail link (KAL-1086)", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ data: { session: halfSignIn() }, error: null });
    const go = async (next: string) =>
      (await GET(new NextRequest(`https://app.example/auth/callback?code=abc&next=${encodeURIComponent(next)}`))).headers.get("location");
    expect(await go("/invites/x")).toBe("https://app.example/auth?view=code&next=%2Finvites%2Fx");
    expect(await go("/")).toBe("https://app.example/auth?view=code");
    // The new password page asks for it itself.
    expect(await go("/auth/update-password")).toBe("https://app.example/auth/update-password");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("swaps the code for a session and continues to next", async () => {
    const response = await GET(
      new NextRequest(
        "https://app.example/auth/callback?code=abc&next=%2Fauth%2Fupdate-password",
      ),
    );

    expect(exchangeCodeForSessionMock).toHaveBeenCalledWith("abc");
    expect(response.headers.get("location")).toBe(
      "https://app.example/auth/update-password",
    );
  });

  it("signs in with a server-made link's token hash", async () => {
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?token_hash=th1&type=magiclink&next=%2F"),
    );

    expect(verifyOtpMock).toHaveBeenCalledWith({ token_hash: "th1", type: "magiclink" });
    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe("https://app.example/");
  });

  it("leaves a one-time link unused on a HEAD request", async () => {
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?token_hash=th1&type=magiclink", { method: "HEAD" }),
    );

    expect(response.status).toBe(204);
    expect(verifyOtpMock).not.toHaveBeenCalled();
    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
  });

  it("refuses a token hash of a kind it does not sign in with", async () => {
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?token_hash=th1&type=recovery"),
    );

    expect(verifyOtpMock).not.toHaveBeenCalled();
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/auth");
  });

  it("sends a bad token hash back to sign-in with a message", async () => {
    verifyOtpMock.mockResolvedValue({ error: { message: "expired" } });
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?token_hash=old&type=magiclink"),
    );

    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/auth");
    expect(location.searchParams.get("error")).toContain("did not work");
  });

  it("never follows next to another site", async () => {
    const response = await GET(
      new NextRequest(
        "https://app.example/auth/callback?code=abc&next=%2F%2Fevil.example",
      ),
    );

    expect(response.headers.get("location")).toBe("https://app.example/");
  });

  it("sends a bad or missing code back to sign-in with a message", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ error: { message: "bad" } });
    const bad = await GET(
      new NextRequest("https://app.example/auth/callback?code=old"),
    );
    const missing = await GET(
      new NextRequest("https://app.example/auth/callback"),
    );

    for (const response of [bad, missing]) {
      const location = new URL(response.headers.get("location") ?? "");
      expect(location.pathname).toBe("/auth");
      expect(location.searchParams.get("error")).toContain("did not work");
    }
  });

  it("says the email is confirmed when the link was opened in another browser", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ error: new AuthPKCECodeVerifierMissingError() });
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?code=abc&next=%2Finvites%2Fx"),
    );
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/auth");
    expect(location.searchParams.get("notice")).toBe("Your email is confirmed. Sign in to go on.");
    expect(location.searchParams.get("next")).toBe("/invites/x");
    expect(location.searchParams.get("error")).toBeNull();
  });

  it("hands a reset link on to the page, which reads what stands after the #", async () => {
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?next=%2Fauth%2Fupdate-password"),
    );
    expect(response.headers.get("location")).toBe("https://app.example/auth/update-password");
  });

  it.each([
    ["/walkthroughs/w1?share=1", "/walkthroughs/w1?share=1"],
    ["/?section=settings&tab=connected", "/?section=settings&tab=connected"],
    ["/auth/update-password", null],
    ["//other.example", null],
  ])("keeps an app destination for another attempt after cancelled sign-in (%s)", async (next, expected) => {
    const response = await GET(
      new NextRequest("https://app.example/auth/callback?error=cancelled&next=" + encodeURIComponent(next)),
    );
    const retry = new URL(response.headers.get("location") ?? "");
    expect(retry.pathname).toBe("/auth");
    expect(retry.searchParams.get("next")).toBe(expected);
  });

  it("returns to the host the browser used, not the server's own name", async () => {
    const response = await GET(
      new NextRequest(
        "http://localhost:3000/auth/callback?code=abc&next=%2Fauth%2Fupdate-password",
        { headers: { host: "127.0.0.1:3000" } },
      ),
    );

    expect(response.headers.get("location")).toBe(
      "http://127.0.0.1:3000/auth/update-password",
    );
  });

  it("honours the proxy's forwarded host and protocol", async () => {
    const response = await GET(
      new NextRequest("http://internal:3000/auth/callback?code=abc", {
        headers: {
          host: "internal:3000",
          "x-forwarded-host": "walkthru.example",
          "x-forwarded-proto": "https",
        },
      }),
    );

    expect(response.headers.get("location")).toBe("https://walkthru.example/");
  });
});

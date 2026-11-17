import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const exchangeCodeForSessionMock = vi.fn();
const signOutMock = vi.fn();
const rpcMock = vi.fn();

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    schema: () => ({ rpc: rpcMock }),
    auth: { exchangeCodeForSession: exchangeCodeForSessionMock, signOut: signOutMock },
  }),
}));

import { GET } from "./route";

describe("auth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });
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

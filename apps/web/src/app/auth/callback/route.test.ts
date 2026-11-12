import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const exchangeCodeForSessionMock = vi.fn();

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { exchangeCodeForSession: exchangeCodeForSessionMock },
  }),
}));

import { GET } from "./route";

describe("auth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });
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
});

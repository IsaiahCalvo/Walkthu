import { describe, expect, it, vi, beforeEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

const signInWithPasswordMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const err = new Error("NEXT_REDIRECT");
    (err as Error & { url?: string }).url = url;
    throw err;
  }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { signInWithPassword: (...args: unknown[]) => signInWithPasswordMock(...args) },
  })),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-real-ip": "203.0.113.13" })),
}));

import { signInAction } from "./actions";

function redirectUrl(err: unknown): string {
  return (err as Error & { url?: string }).url ?? "";
}

function formData() {
  const fd = new FormData();
  fd.set("username", "person@example.com");
  fd.set("password", "correct-horse");
  return fd;
}

describe("signInAction rate limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    signInWithPasswordMock.mockResolvedValue({ error: null });
  });

  it("redirects to the generic rate-limit error and skips supabase after the auth-entry cap", async () => {
    // auth-entry cap is 5/hr per IP. The first 5 attempt sign-in (and redirect
    // to "/" on success); the 6th trips the limiter before touching supabase.
    let sixthError: unknown;
    for (let i = 0; i < 6; i += 1) {
      try {
        await signInAction(formData());
      } catch (err) {
        if (i === 5) sixthError = err;
      }
    }

    const url = redirectUrl(sixthError);
    expect(url).toContain("/auth?error=");
    expect(url).toContain("Too%20many%20attempts");
    // Only the 5 allowed attempts reached supabase; the 6th was blocked first.
    expect(signInWithPasswordMock).toHaveBeenCalledTimes(5);
  });
});

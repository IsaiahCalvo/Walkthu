// #928: after sign-up, "Account request received..." showed in the red error
// box under "Welcome back", and the email box was empty. It now comes back as
// a neutral note with the sign-up step marked, and the email waits in the
// short sign-in cookie, never in the address.
import { beforeEach, describe, expect, it, vi } from "vitest";

const signUpMock = vi.fn();
const signOutMock = vi.fn();
const resetPasswordForEmailMock = vi.fn();
const cookieSet = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({ set: cookieSet }),
  headers: async () => new Headers({ "x-forwarded-host": "walkthu-nightly.vercel.app", "x-forwarded-proto": "https" }),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const error = new Error("NEXT_REDIRECT") as Error & { url: string };
    error.url = url;
    throw error;
  }),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { signUp: signUpMock, signOut: signOutMock, resetPasswordForEmail: resetPasswordForEmailMock },
  }),
}));

import { requestPasswordResetAction, signUpAction } from "./actions";
import { SIGN_IN_EMAIL_COOKIE } from "@/lib/sign-in-email-cookie";

async function redirectOf(promise: Promise<unknown>): Promise<URL> {
  try {
    await promise;
  } catch (error) {
    return new URL((error as { url: string }).url, "https://walkthu.test");
  }
  throw new Error("Expected redirect");
}

function form(email: string): FormData {
  const data = new FormData();
  data.set("email", email);
  data.set("password", "Tidy-Ladder-42!");
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  signUpMock.mockResolvedValue({ data: { session: null }, error: null });
  resetPasswordForEmailMock.mockResolvedValue({ error: null });
});

describe("sign-up comes back as a note, not an error", () => {
  it("sends the note as a notice with the confirm step, never as an error", async () => {
    const url = await redirectOf(signUpAction(form("new.person@example.com")));
    expect(url.pathname).toBe("/auth");
    expect(url.searchParams.get("error")).toBeNull();
    expect(url.searchParams.get("notice")).toMatch(/^Check your inbox for a confirmation link/);
    expect(url.searchParams.get("step")).toBe("confirm");
    expect(url.toString()).not.toContain("example.com");
  });

  it("keeps the email for the sign-in box in the short cookie", async () => {
    await redirectOf(signUpAction(form("new.person@example.com")));
    expect(cookieSet).toHaveBeenCalledWith(SIGN_IN_EMAIL_COOKIE, "new.person@example.com", expect.objectContaining({ httpOnly: true, path: "/auth" }));
  });

  it("answers a known email the same way", async () => {
    const fresh = await redirectOf(signUpAction(form("a@example.com")));
    signUpMock.mockResolvedValueOnce({ data: { session: null }, error: { message: "User already registered" } });
    const known = await redirectOf(signUpAction(form("a@example.com")));
    expect(known.toString()).toBe(fresh.toString());
  });

  it("a reset request comes back as a note too", async () => {
    const url = await redirectOf(requestPasswordResetAction(form("a@example.com")));
    expect(url.searchParams.get("error")).toBeNull();
    expect(url.searchParams.get("notice")).toMatch(/reset link is on its way/);
    expect(url.searchParams.get("step")).toBeNull();
  });
});

// #928, the page that ships: the Vite /auth page asks
// /api/_page-data/auth-state for the typed email, and the sign-in cookie was
// scoped to /auth, so the browser never sent it there and the email came back
// empty after sign-up (and after a wrong password). The email now also goes
// in a cookie scoped to /api/_page-data, which auth-state reads.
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
import { SIGN_IN_EMAIL_PAGE_DATA_COOKIE } from "@/lib/sign-in-email-cookie";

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

describe("the typed email reaches the Vite /auth page", () => {
  it("after sign-up it is also kept for /api/_page-data", async () => {
    await redirectOf(signUpAction(form("new.person@example.com")));
    expect(cookieSet).toHaveBeenCalledWith(
      SIGN_IN_EMAIL_PAGE_DATA_COOKIE,
      "new.person@example.com",
      expect.objectContaining({ httpOnly: true, maxAge: 120, path: "/api/_page-data" }),
    );
  });

  it("the reset request does not keep an email", async () => {
    const data = new FormData();
    data.set("email", "someone@example.com");
    await redirectOf(requestPasswordResetAction(data));
    expect(cookieSet).not.toHaveBeenCalledWith(SIGN_IN_EMAIL_PAGE_DATA_COOKIE, expect.anything(), expect.anything());
  });
});

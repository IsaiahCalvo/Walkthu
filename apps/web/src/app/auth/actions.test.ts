import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithPasswordMock = vi.fn();
const signUpMock = vi.fn();
const signOutMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  auth: {
    signInWithPassword: signInWithPasswordMock,
    signUp: signUpMock,
    signOut: signOutMock,
  },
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

import { signInAction, signUpAction } from "./actions";

describe("auth actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInWithPasswordMock.mockResolvedValue({ error: null });
    signUpMock.mockResolvedValue({ data: { session: null }, error: null });
    signOutMock.mockResolvedValue({ error: null });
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
      signUpAction(credentials("person@example.com", "secret")),
    );
    const duplicate = await captureRedirect(
      signUpAction(credentials("person@example.com", "secret")),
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

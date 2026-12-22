// @vitest-environment jsdom
// Walkthu #928, the page that ships: after Create an account the Vite app's
// /auth showed "Welcome back" with no note and an empty email (PR 931 had only
// fixed the Next.js copy). The note now shows neutral, the heading says to
// check email, and the email the person typed comes back.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ searchParams: new URLSearchParams() }));

vi.mock("@/app/auth/actions", () => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  signInWithCompanyAction: vi.fn(),
  signInWithOAuthAction: vi.fn(),
  updatePasswordAction: vi.fn(),
}));
vi.mock("@/app/actions/account-actions", () => ({ acceptOrganizationInviteAction: vi.fn() }));
vi.mock("@/lib/web-runtime/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/web-runtime/navigation")>();
  return { ...actual, useSearchParams: () => mocks.searchParams };
});

import { AuthRoute } from "./pages";

const RECEIVED =
  "Check your inbox for a confirmation link. Click it to verify your account, then sign in.";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ typedEmail: "new@example.com" }), { status: 200 })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Vite /auth page after Create an account", () => {
  it("shows the note neutral, says check your email and keeps the email", async () => {
    mocks.searchParams = new URLSearchParams({ notice: RECEIVED, step: "confirm" });
    render(<AuthRoute oauthProviders={[]} />);

    expect(screen.getByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(screen.getByText("Verify your account to finish signing up")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(RECEIVED);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Welcome back")).toBeNull();
    await waitFor(() =>
      expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("new@example.com"),
    );
  });

  it("shows a reset-link note neutral under Welcome back", () => {
    mocks.searchParams = new URLSearchParams({ notice: "Check your email for a reset link." });
    render(<AuthRoute oauthProviders={[]} />);

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Check your email for a reset link.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("an error still wins over a note and shows red", () => {
    mocks.searchParams = new URLSearchParams({ error: "Wrong password.", notice: RECEIVED, step: "confirm" });
    render(<AuthRoute oauthProviders={[]} />);

    expect(screen.getByRole("alert").textContent).toBe("Wrong password.");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
  });
});

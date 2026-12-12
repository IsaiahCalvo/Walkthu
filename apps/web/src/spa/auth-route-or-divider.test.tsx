// @vitest-environment jsdom
// KAL-929: right after signing out, /auth showed "or" with nothing under it
// until the Google and Microsoft buttons loaded. "or" now shows only with them.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  return { ...actual, useSearchParams: () => new URLSearchParams() };
});

import { AuthRoute } from "./pages";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the or line on /auth", () => {
  it("is hidden while there are no Google or Microsoft buttons", () => {
    render(<AuthRoute oauthProviders={[]} />);
    expect(screen.queryByText("or")).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in with your company's sign-in" })).toBeTruthy();
  });

  it("shows with the buttons", () => {
    render(<AuthRoute oauthProviders={["google", "azure"]} />);
    expect(screen.getByText("or")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue with Microsoft" })).toBeTruthy();
  });
});

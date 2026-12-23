// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/app/auth/actions", () => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  signInWithCompanyAction: vi.fn(),
  signInWithOAuthAction: vi.fn(),
  updatePasswordAction: vi.fn(),
}));
vi.mock("@/app/actions/account-actions", () => ({ acceptOrganizationInviteAction: vi.fn() }));
let query = "";
vi.mock("@/lib/web-runtime/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/web-runtime/navigation")>();
  return { ...actual, useSearchParams: () => new URLSearchParams(query) };
});

import { AuthRoute } from "@/spa/pages";

afterEach(cleanup);

it("asks for the same things as Survey's Create account, in its order", () => {
  query = "view=create";
  const { container } = render(<AuthRoute oauthProviders={["google", "azure"]} />);
  expect([...container.querySelectorAll("input")].map((field) => field.name)).toEqual([
    "email", "firstName", "lastName", "password", "confirmPassword", "agreedToTerms",
  ]);
  expect([...container.querySelectorAll("input")].every((field) => field.required)).toBe(true);
  expect(container.textContent).toContain("By continuing with Google or Microsoft you agree to the");
  expect(screen.queryByRole("link", { name: "Sign in with company SSO" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText("Email"));
});

it("offers going on without an account, but not when an invite waits behind sign-in", () => {
  query = "";
  render(<AuthRoute oauthProviders={["google"]} />);
  expect(document.activeElement).toBe(screen.getByLabelText("Email"));
  expect(screen.getByRole("link", { name: "Continue without an account" }).getAttribute("href")).toBe("/try");
  cleanup();
  query = "next=/invite/abc";
  render(<AuthRoute oauthProviders={["google"]} />);
  expect(screen.queryByRole("link", { name: "Continue without an account" })).toBeNull();
});

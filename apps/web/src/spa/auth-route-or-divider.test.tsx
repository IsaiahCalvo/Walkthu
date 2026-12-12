// @vitest-environment jsdom
// KAL-929: right after signing out, /auth showed "or" with nothing under it
// until the Google and Microsoft buttons loaded. "or" now shows only with them.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

// KAL-936: the box grew once the Google and Microsoft buttons arrived. Their
// space is held, unseen, until the server says which buttons exist.
describe("the space for the sign-in buttons on /auth", () => {
  afterEach(() => localStorage.clear());

  it("is held while the buttons are not known yet", () => {
    render(<AuthRoute />);
    const held = screen.getByTestId("oauth-placeholder");
    expect(held.getAttribute("aria-hidden")).toBe("true");
    expect(held.className).toContain("invisible");
    expect(held.querySelectorAll(".h-10")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
  });

  it("holds as many as the last visit showed", () => {
    localStorage.setItem("walkthru:auth-provider-count", "1");
    render(<AuthRoute />);
    expect(screen.getByTestId("oauth-placeholder").querySelectorAll(".h-10")).toHaveLength(1);
  });

  it("is not held once the buttons are known", () => {
    render(<AuthRoute oauthProviders={["google", "azure"]} />);
    expect(screen.queryByTestId("oauth-placeholder")).toBeNull();
    expect(localStorage.getItem("walkthru:auth-provider-count")).toBe("2");
  });

  it("is not held when the server says there are none", () => {
    render(<AuthRoute oauthProviders={[]} />);
    expect(screen.queryByTestId("oauth-placeholder")).toBeNull();
  });

  it("is not held once looking up the buttons fails", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
    render(<AuthRoute />);
    await waitFor(() => expect(screen.queryByTestId("oauth-placeholder")).toBeNull());
  });

  it("is not held when the lookup is not ok", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    render(<AuthRoute />);
    await waitFor(() => expect(screen.queryByTestId("oauth-placeholder")).toBeNull());
  });

  it("is not held when the lookup answers without a list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    render(<AuthRoute />);
    await waitFor(() => expect(screen.queryByTestId("oauth-placeholder")).toBeNull());
  });
});

// @vitest-environment jsdom
// KAL-974: Sign in and Create account can wait up to ten seconds on the
// sign-in service. The pressed button shows the spinner and says what is
// happening, and stays that way until the next page takes over.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  finish: () => {},
}));
const waits = () =>
  new Promise<void>((resolve) => {
    mocks.finish = resolve;
  });

vi.mock("@/app/auth/actions", () => ({
  signInAction: vi.fn(() => waits()),
  signUpAction: vi.fn(() => waits()),
  requestPasswordResetAction: vi.fn(() => waits()),
  signInWithCompanyAction: vi.fn(() => waits()),
  signInWithOAuthAction: vi.fn(() => waits()),
  updatePasswordAction: vi.fn(() => waits()),
}));
vi.mock("@/app/actions/account-actions", () => ({ acceptOrganizationInviteAction: vi.fn() }));
vi.mock("@/lib/web-runtime/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/web-runtime/navigation")>();
  return { ...actual, useSearchParams: () => mocks.searchParams };
});

import { AuthRoute, HomeRoute, SettingsAliasRoute, SuiteLegalRoute } from "./pages";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a sign-in button while it waits", () => {
  it.each([
    ["", "Sign in", "Signing in…"],
    ["view=create", "Create account", "Creating account…"],
    ["view=forgot", "Send reset link", "Sending link…"],
    ["view=company", "Continue with SSO", "Continuing…"],
  ])("%s shows a spinner and keeps it until the page changes", async (query, label, busyLabel) => {
    mocks.searchParams = new URLSearchParams(query);
    render(<AuthRoute oauthProviders={["google"]} />);
    const button = screen.getByRole("button", { name: label });
    expect(button.querySelector(".app-spinner")).toBeNull();
    fireEvent.submit(button.closest("form")!);

    const waiting = await screen.findByRole("button", { name: busyLabel });
    expect(waiting.getAttribute("aria-busy")).toBe("true");
    expect((waiting as HTMLButtonElement).disabled).toBe(true);
    expect(waiting.querySelector(".app-spinner")).toBeTruthy();

    await act(async () => mocks.finish());
    expect(screen.getByRole("button", { name: busyLabel })).toBeTruthy();
  });

  it("spins only the provider that was pressed, and wakes when Back shows the page again", async () => {
    mocks.searchParams = new URLSearchParams();
    render(<AuthRoute oauthProviders={["google", "azure"]} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    const google = await screen.findByRole("button", { name: "Continue with Google" });
    expect(google.querySelector(".app-spinner")).toBeTruthy();
    const microsoft = screen.getByRole("button", { name: "Continue with Microsoft" });
    expect(microsoft.querySelector(".app-spinner")).toBeNull();
    expect((microsoft as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Sign in" }).querySelector(".app-spinner")).toBeNull();

    const back = new Event("pageshow") as PageTransitionEvent;
    Object.defineProperty(back, "persisted", { value: true });
    await act(async () => window.dispatchEvent(back));
    expect(google.querySelector(".app-spinner")).toBeNull();
    expect((google as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("the words on the sign-in card", () => {
  it("shows what you agree to, with the suite's own pages", () => {
    mocks.searchParams = new URLSearchParams("view=create");
    const { container } = render(<AuthRoute oauthProviders={[]} />);
    expect(container.textContent).toContain(
      "I agree to the Terms of Service and Privacy Policy.",
    );
    for (const [name, page] of [["Terms of Service", "terms"], ["Privacy Policy", "privacy"]]) {
      for (const link of screen.getAllByRole("link", { name })) {
        expect(link.getAttribute("href")).toBe(`https://kalvoe.com/${page}`);
      }
    }
  });

  it("puts Forgot password? beside the password", () => {
    mocks.searchParams = new URLSearchParams();
    render(<AuthRoute oauthProviders={[]} />);
    const forgot = screen.getAllByRole("link", { name: "Forgot password?" });
    expect(forgot).toHaveLength(1);
    expect(forgot[0]!.parentElement!.querySelector("#signin-password")).toBeTruthy();
  });

  it("names on Home only the ways Sign in offers (#736)", () => {
    const home = render(<HomeRoute user={null} oauthProviders={["google", "azure"]} />);
    const dialog = screen.getByRole("dialog", { name: "Welcome back" });
    expect(dialog.textContent).toMatch(/Google[\s\S]*Microsoft/);
    home.rerender(<HomeRoute user={null} oauthProviders={[]} />);
    expect(screen.getByRole("dialog", { name: "Welcome back" }).textContent).not.toMatch(/Google|Microsoft/);
  });
});

it("sends Walkthru's own /terms and /privacy to the suite's pages (#1081)", () => {
  const replace = vi.fn();
  vi.stubGlobal("location", { replace });
  render(<SuiteLegalRoute page="terms" />);
  expect(replace).toHaveBeenCalledWith("https://kalvoe.com/terms");
});

it("opens Settings over Home for an old /settings link (#1028)", () => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/settings?billing=portal");
  render(<SettingsAliasRoute />);
  expect(`${window.location.pathname}${window.location.search}`).toBe("/?billing=portal&section=settings");
});

// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerActionError } from "@/lib/web-runtime/action-client";

const mocks = vi.hoisted(() => ({
  signInAction: vi.fn(),
  signUpAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  signInWithCompanyAction: vi.fn(),
  signInWithOAuthAction: vi.fn(),
  updatePasswordAction: vi.fn(),
  acceptOrganizationInviteAction: vi.fn(),
  searchParams: new URLSearchParams(),
}));

vi.mock("@/app/auth/actions", () => ({
  signInAction: (...args: unknown[]) => mocks.signInAction(...args),
  signUpAction: (...args: unknown[]) => mocks.signUpAction(...args),
  requestPasswordResetAction: (...args: unknown[]) => mocks.requestPasswordResetAction(...args),
  signInWithCompanyAction: (...args: unknown[]) => mocks.signInWithCompanyAction(...args),
  signInWithOAuthAction: (...args: unknown[]) => mocks.signInWithOAuthAction(...args),
  updatePasswordAction: (...args: unknown[]) => mocks.updatePasswordAction(...args),
}));

vi.mock("@/app/actions/account-actions", () => ({
  acceptOrganizationInviteAction: (...args: unknown[]) =>
    mocks.acceptOrganizationInviteAction(...args),
}));

vi.mock("@/lib/web-runtime/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/web-runtime/navigation")>();
  return {
    ...actual,
    useSearchParams: () => mocks.searchParams,
  };
});

import { AuthRoute, InviteRoute, UpdatePasswordRoute } from "./pages";

beforeEach(() => {
  mocks.searchParams = new URLSearchParams();
  mocks.signInAction.mockReset();
  mocks.signUpAction.mockReset();
  mocks.requestPasswordResetAction.mockReset();
  mocks.signInWithCompanyAction.mockReset();
  mocks.signInWithOAuthAction.mockReset();
  mocks.updatePasswordAction.mockReset();
  mocks.acceptOrganizationInviteAction.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AuthRoute error handling", () => {
  it("shows a clear alert and re-enables Sign in when signInAction fails with a 404 or network error", async () => {
    mocks.signInAction.mockRejectedValueOnce(
      new ServerActionError("Action signInAction failed (404).", {
        status: 404,
        isTransportError: true,
      }),
    );

    render(<AuthRoute oauthProviders={[]} />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "installer@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "ExamplePass123!" },
    });
    const submitButton = screen.getByRole("button", { name: "Sign in" });
    fireEvent.click(submitButton);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/sign-in service is unavailable/i);
    expect(alert.textContent).not.toMatch(/check your connection/i);
    expect(alert.textContent).not.toMatch(/404|signInAction/i);
    expect((submitButton as HTMLButtonElement).disabled).toBe(false);

    // Retrying clears the stale error and invokes the action again.
    mocks.signInAction.mockResolvedValueOnce(undefined);
    fireEvent.click(submitButton);
    await waitFor(() => expect(mocks.signInAction).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("shows a clear alert when signUpAction rejects", async () => {
    mocks.searchParams = new URLSearchParams("view=create");
    mocks.signUpAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<AuthRoute oauthProviders={[]} />);

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "installer@example.com" },
    });
    const submitButton = screen.getByRole("button", { name: "Create account" });
    fireEvent.submit(submitButton.closest("form")!);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/could not create your account right now/i);
    expect(alert.textContent).toMatch(/check your connection/i);
    expect((submitButton as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows a clear alert in UpdatePasswordRoute and InviteRoute when their actions reject", async () => {
    mocks.updatePasswordAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { unmount } = render(
      <UpdatePasswordRoute
        bootstrapped
        user={{ id: "u-1", email: "installer@example.com", displayName: "Installer" } as never}
      />,
    );

    const saveButton = screen.getByRole("button", { name: "Save password" });
    fireEvent.submit(saveButton.closest("form")!);
    const updateAlert = await screen.findByRole("alert");
    expect(updateAlert.textContent).toMatch(/could not save your new password right now/i);
    expect(updateAlert.textContent).toMatch(/check your connection/i);
    expect((saveButton as HTMLButtonElement).disabled).toBe(false);
    unmount();

    mocks.acceptOrganizationInviteAction.mockRejectedValueOnce(
      new ServerActionError("Action acceptOrganizationInviteAction failed (404).", {
        status: 404,
        isTransportError: true,
      }),
    );
    render(
      <InviteRoute
        token="invite-123"
        user={{ id: "u-1", email: "installer@example.com", displayName: "Installer" } as never}
      />,
    );
    const acceptButton = screen.getByRole("button", { name: "Accept invite" });
    fireEvent.click(acceptButton);
    const inviteAlert = await screen.findByRole("alert");
    expect(inviteAlert.textContent).toMatch(/invite service is unavailable/i);
    expect(inviteAlert.textContent).not.toMatch(/check your connection/i);
    expect((acceptButton as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("InviteRoute signed out", () => {
  it("offers Sign in and Create account, both returning to the invite", () => {
    render(<InviteRoute token="invite 123" user={null} />);
    const signIn = screen.getByRole("link", { name: "Sign in to accept" });
    const create = screen.getByRole("link", { name: "Create account" });
    expect(signIn.getAttribute("href")).toBe("/auth?next=%2Finvites%2Finvite%2520123");
    expect(create.getAttribute("href")).toBe(
      "/auth?view=create&next=%2Finvites%2Finvite%2520123",
    );
  });
});

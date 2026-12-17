// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { AccountSection } from "./settings-account-section";

const replace = vi.fn();
const refresh = vi.fn();
const deleteAccountAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  updateDisplayNameAction: vi.fn(),
  deleteAccountAction: (...args: unknown[]) => deleteAccountAction(...args),
}));

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

const user = {
  id: "user-1",
  email: "owner@example.com",
  verifiedDeletionEmail: "owner@example.com",
  displayName: "Owner",
  preferences: DEFAULT_USER_PREFERENCES,
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
};

describe("AccountSection account deletion", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows save and discard only when the sharing defaults differ from the saved ones", () => {
    render(<AccountSection user={user}><p>Connected sign-in methods</p></AccountSection>);
    const watermark = screen.getByRole("switch", { name: "Watermark" });
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    fireEvent.click(watermark);
    const save = screen.getByRole("button", { name: "Save changes" });
    // The bar sits in Sharing defaults, before anything passed in.
    expect(save.compareDocumentPosition(screen.getByText("Connected sign-in methods")))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(watermark);
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    fireEvent.click(watermark);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(watermark.getAttribute("aria-checked")).toBe(String(DEFAULT_USER_PREFERENCES.watermark));
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });

  it("requires the exact email and explains what happens to shared Company content", () => {
    render(<AccountSection user={user} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));

    expect(
      screen.getByText(/shared Company content passes to another member/i),
    ).toBeTruthy();
    const confirmation = screen.getByRole("textbox", {
      name: /type owner@example\.com to confirm/i,
    });
    const submit = screen.getByRole("button", { name: "Permanently delete account" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(confirmation, { target: { value: "wrong@example.com" } });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(confirmation, { target: { value: " OWNER@EXAMPLE.COM " } });
    expect((submit as HTMLButtonElement).disabled).toBe(false);
  });

  it("disables deletion when the remote Auth email is unavailable", () => {
    render(
      <AccountSection user={{ ...user, verifiedDeletionEmail: null }} />,
    );

    const button = screen.getByRole("button", { name: "Delete account" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(
      "delete-account-verification-unavailable",
    );
    expect(
      screen.getByText(/verified email.*unavailable.*refresh.*retry/i),
    ).toBeTruthy();
  });

  it("shows a safe failure and keeps the user on the confirmation flow", async () => {
    deleteAccountAction.mockResolvedValue({
      ok: false,
      reason: "Couldn’t delete account. Try again or contact support.",
    });
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: /type owner@example\.com to confirm/i }),
      { target: { value: "owner@example.com" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Permanently delete account" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t delete account. Try again or contact support.",
    );
    expect(replace).not.toHaveBeenCalled();
  });

  it("surfaces a retry path when the Server Action transport fails", async () => {
    deleteAccountAction.mockRejectedValue(
      new Error("Failed to find Server Action: deployment rotated"),
    );
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: /type owner@example\.com to confirm/i }),
      { target: { value: "owner@example.com" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Permanently delete account" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t delete account. Refresh and try again.",
    );
    expect(screen.queryByText(/deployment rotated/i)).toBeNull();
  });

  it("disables controls while pending and replaces the deleted session with auth", async () => {
    let resolveDeletion: ((result: { ok: true }) => void) | undefined;
    deleteAccountAction.mockReturnValue(
      new Promise<{ ok: true }>((resolve) => {
        resolveDeletion = resolve;
      }),
    );
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: /type owner@example\.com to confirm/i }),
      { target: { value: "owner@example.com" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Permanently delete account" }),
    );

    expect(
      (screen.getByRole("button", {
        name: "Deleting account…",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);
    resolveDeletion?.({ ok: true });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/auth"));
    expect(refresh).toHaveBeenCalled();
  });
});

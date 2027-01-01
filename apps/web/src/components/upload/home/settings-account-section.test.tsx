// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { updateAccountSettingsAction } from "@/app/actions/account-actions";
import { HUMAN_CHECK_FAILED, humanCheckWanted } from "@/lib/human-check";
import { answerHumanCheck } from "@/test/human-check";
import { signIn } from "@/test/sign-ins";
import { AccountSection } from "./settings-account-section";

const replace = vi.fn();
const refresh = vi.fn();
const deleteAccountAction = vi.fn();
const changePasswordAction = vi.fn();
const sendOwnPasswordResetAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  updateDisplayNameAction: vi.fn(),
  deleteAccountAction: (...args: unknown[]) => deleteAccountAction(...args),
}));

vi.mock("@/app/actions/password-actions", () => ({
  changePasswordAction: (...args: unknown[]) => changePasswordAction(...args),
  sendOwnPasswordResetAction: (...args: unknown[]) => sendOwnPasswordResetAction(...args),
}));

const refreshSession = vi.fn(async () => ({}));
const getSession = vi.fn(async () => ({ data: { session: null as unknown } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { refreshSession, getSession } }) }));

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

  it("saves a sharing default when you pick it, with no Save bar, and puts it back if the save fails", async () => {
    const save = vi.mocked(updateAccountSettingsAction);
    save.mockResolvedValueOnce({ ok: false, reason: "No connection." });
    render(<AccountSection user={user} />);
    const pick = (name: string) => screen.getByRole("radio", { name });
    expect(pick("1 week").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(pick("1 month"));
    expect(pick("1 month").getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect((await screen.findByRole("alert")).textContent).toContain("No connection.");
    expect(save).toHaveBeenCalledWith({ preferences: { shareExpiry: "1 month" } });
    expect(pick("1 week").getAttribute("aria-checked")).toBe("true");

    save.mockResolvedValueOnce({
      ok: true,
      displayName: "Owner",
      preferences: { ...DEFAULT_USER_PREFERENCES, shareExpiry: "1 month" },
    });
    fireEvent.click(pick("1 month"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(2);
    // The page is asked for again only once the sign-in token holds the save.
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(refreshSession.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]!);
    // The old words fold shut, then go.
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(pick("1 month").getAttribute("aria-checked")).toBe("true");
  });

  /** Both questions: DELETE typed, Continue, then Delete account. */
  async function confirmDeletion() {
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Type DELETE to continue" }), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const last = await screen.findByRole("alertdialog", { name: "Delete account?" });
    expect(last.textContent).toContain("This can’t be undone.");
    expect(deleteAccountAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(last).getByRole("button", { name: "Delete account" })));
  }

  it("asks for DELETE, says all three apps lose the account, then asks once more", async () => {
    deleteAccountAction.mockResolvedValue({ ok: true });
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(screen.getByText(/one account for\s+Survey, Walkthru and Plot, so it is removed from all three/)).toBeTruthy();
    const next = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    const typed = screen.getByRole("textbox", { name: "Type DELETE to continue" });
    expect(next.disabled).toBe(true);
    fireEvent.change(typed, { target: { value: "delete" } });
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await confirmDeletion();
    expect(deleteAccountAction).toHaveBeenCalledWith({ confirmation: "DELETE" });
  });

  it("deletes nothing when the last question is cancelled", async () => {
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Type DELETE to continue" }), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const last = await screen.findByRole("alertdialog", { name: "Delete account?" });
    await act(async () => fireEvent.click(within(last).getByRole("button", { name: "Cancel" })));
    expect(deleteAccountAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Delete account" }));
  });

  it("shows a safe failure under the row and lets the person try again", async () => {
    deleteAccountAction.mockResolvedValue({
      ok: false,
      reason: "Couldn’t delete account. Try again or contact support.",
    });
    render(<AccountSection user={user} />);
    await confirmDeletion();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t delete account. Try again or contact support.",
    );
    expect(replace).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Delete account" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("surfaces a retry path when the Server Action transport fails", async () => {
    deleteAccountAction.mockRejectedValue(
      new Error("Failed to find Server Action: deployment rotated"),
    );
    render(<AccountSection user={user} />);
    await confirmDeletion();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t delete account. Refresh and try again.",
    );
    expect(screen.queryByText(/deployment rotated/i)).toBeNull();
  });

  it("disables the button while pending and replaces the deleted session with auth", async () => {
    let resolveDeletion: ((result: { ok: true }) => void) | undefined;
    deleteAccountAction.mockReturnValue(
      new Promise<{ ok: true }>((resolve) => {
        resolveDeletion = resolve;
      }),
    );
    render(<AccountSection user={user} />);
    await confirmDeletion();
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

describe("AccountSection Change password (Survey's block, KAL-1001)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
  const STRONG = "Cider-Cloud-62-Mittens!";

  function open() {
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
  }

  it("says what is missing before it asks the server", () => {
    open();
    expect(save().disabled).toBe(true);
    type("New password", STRONG);
    fireEvent.click(save());
    expect(screen.getByRole("alert").textContent).toBe("Please enter your current password to change your password");
    type("Current password", "Old-Password-1!");
    type("Confirm new password", "other");
    fireEvent.click(save());
    expect(screen.getByRole("alert").textContent).toBe("New passwords do not match");
    type("New password", "weak");
    type("Confirm new password", "weak");
    fireEvent.click(save());
    expect(screen.getByRole("alert").textContent).toBe("Password does not meet requirements");
    expect(changePasswordAction).not.toHaveBeenCalled();
  });

  it("keeps the form open on a wrong current password, then saves and says so", async () => {
    changePasswordAction.mockResolvedValueOnce({ ok: false, reason: "Current password is incorrect" });
    open();
    type("Current password", "Old-Password-1!");
    type("New password", STRONG);
    type("Confirm new password", STRONG);
    fireEvent.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe("Current password is incorrect");
    changePasswordAction.mockResolvedValueOnce({ ok: true, emailed: true });
    // The reason can show a moment before the button stops saying "Saving…".
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "Your password has been updated successfully. A confirmation email has been sent.",
    );
    expect(screen.queryByLabelText("Current password")).toBeNull();
    expect(changePasswordAction).toHaveBeenLastCalledWith({
      currentPassword: "Old-Password-1!", newPassword: STRONG, confirmPassword: STRONG, captchaToken: null,
    });
  });

  it("emails a reset link to the account's own address", async () => {
    sendOwnPasswordResetAction.mockResolvedValueOnce({ ok: true });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Forgot your current password? Email me a reset link" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "A password reset link has been sent to owner@example.com. Check your inbox and follow the link to set a new password.",
    );
  });

  it("KAL-1086: runs the check when the server asks whether a person is here, and sends again with the pass", async () => {
    sendOwnPasswordResetAction
      .mockResolvedValueOnce({ ok: false, reason: HUMAN_CHECK_FAILED, ...humanCheckWanted() })
      .mockResolvedValueOnce({ ok: true });
    open();
    const ask = () => fireEvent.click(screen.getByRole("button", { name: "Forgot your current password? Email me a reset link" }));
    ask();
    await act(() => answerHumanCheck({ pass: "one" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/^A password reset link has been sent/);
    expect(sendOwnPasswordResetAction.mock.calls).toEqual([[{ captchaToken: null }], [{ captchaToken: "one" }]]);
    ask();
    await act(() => answerHumanCheck({ failed: true }));
    expect((await screen.findByRole("alert")).textContent).toBe("The check that you are a person did not finish. Try again.");
    expect(sendOwnPasswordResetAction).toHaveBeenCalledTimes(2);
  });
});

// KAL-1086: all of it lives on accounts.kalvoe.com, never in Walkthru.
describe("AccountSection passkeys and two-step sign-in", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    getSession.mockResolvedValue({ data: { session: null } });
  });

  it("sends the person to the Kal Voe page for them, with Survey's words", () => {
    render(<AccountSection user={user} />);
    expect(screen.getByText("Passkeys and two-step sign-in")).toBeTruthy();
    expect(screen.getByText("Sign in with your face or finger, and ask for a code after your password.")).toBeTruthy();
    const manage = screen.getByRole("link", { name: "Manage" }) as HTMLAnchorElement;
    expect(new URL(manage.href).origin + new URL(manage.href).pathname).toBe("https://accounts.kalvoe.com/security");
    // The desktop app and any address off kalvoe.com keep their own page open.
    expect(manage.target).toBe("_blank");
  });

  it("changes the password there too once a code is asked for", async () => {
    getSession.mockResolvedValue({ data: { session: signIn({ aal: "aal2" }) } });
    render(<AccountSection user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit profile" }));
    const link = (await screen.findByRole("link", { name: "Change password" })) as HTMLAnchorElement;
    expect(new URL(link.href).pathname).toBe("/password");
    expect(link.target).toBe("_blank");
    expect(screen.queryByLabelText("Current password")).toBeNull();
  });
});

describe("AccountSection Your data (Survey's Download my data, KAL-907)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  function rowTitles() {
    const account = screen.getByRole("region", { name: "Account" });
    return Array.from(account.querySelectorAll("[data-pref-row]")).map((row) => row.getAttribute("data-pref-row"));
  }

  it("comes after the ways in, with Survey's words, before Sign out and Delete account", () => {
    render(<AccountSection user={user} exportData={vi.fn()} />);
    expect(rowTitles()).toEqual(["sign-in-security", "your-data", "sign-out", "delete-account"]);
    expect(screen.getByText("Your data")).toBeTruthy();
    expect(
      screen.getByText("One ZIP file with your Survey documents, Plot jobs and Walkthru walks, with their marks, photos and audio, and your account details."),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download my data" })).toBeTruthy();
  });

  it("links the privacy policy, which the App Store wants inside the app", () => {
    render(<AccountSection user={user} exportData={vi.fn()} />);
    const link = screen.getByRole("link", { name: "Privacy policy" });
    expect(link.getAttribute("href")).toBe("https://kalvoe.com/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows gathering, then file progress, then says the ZIP was saved", async () => {
    let report: ((p: { done: number; total: number }) => void) | undefined;
    let finish: ((r: { parts: number; fileCount: number; failures: string[] }) => void) | undefined;
    const exportData = vi.fn((onProgress: (p: { done: number; total: number }) => void) => {
      report = onProgress;
      return new Promise<{ parts: number; fileCount: number; failures: string[] }>((resolve) => { finish = resolve; });
    });
    render(<AccountSection user={user} exportData={exportData} />);
    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));

    const gathering = screen.getByRole("button", { name: "Gathering your data…" }) as HTMLButtonElement;
    expect(gathering.disabled).toBe(true);
    expect(gathering.getAttribute("aria-busy")).toBe("true");
    expect(exportData).toHaveBeenCalledTimes(1);

    act(() => report?.({ done: 2, total: 5 }));
    expect(screen.getByRole("button", { name: "Downloading files 2 of 5…" })).toBeTruthy();

    await act(async () => finish?.({ parts: 1, fileCount: 5, failures: [] }));
    expect(screen.getByRole("status").textContent).toBe("Your data was saved as a ZIP file.");
    expect((screen.getByRole("button", { name: "Download my data" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("names files it could not download", async () => {
    const exportData = vi.fn().mockResolvedValue({ parts: 2, fileCount: 9, failures: ["a", "b"] });
    render(<AccountSection user={user} exportData={exportData} />);
    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      "Your data was saved as 2 ZIP files. 2 file(s) could not be downloaded; the list is in errors.txt.",
    );
  });

  it("shows the export's error and lets the person try again", async () => {
    const exportData = vi.fn().mockRejectedValue(new Error("You were signed out. Sign in again, then download your data."));
    render(<AccountSection user={user} exportData={exportData} />);
    fireEvent.click(screen.getByRole("button", { name: "Download my data" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "You were signed out. Sign in again, then download your data.",
    );
    const again = screen.getByRole("button", { name: "Download my data" }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);
    exportData.mockResolvedValueOnce({ parts: 1, fileCount: 0, failures: [] });
    fireEvent.click(again);
    expect((await screen.findByRole("status")).textContent).toBe("Your data was saved as a ZIP file.");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

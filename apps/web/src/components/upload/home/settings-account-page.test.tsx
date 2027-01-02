// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateAccountSettingsAction, updateDisplayNameAction } from "@/app/actions/account-actions";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { openSettings, settingRow } from "@/test/open-settings";

const replace = vi.fn();
const refresh = vi.fn();
const deleteAccountAction = vi.fn();
const exportData = vi.hoisted(() => vi.fn());
vi.mock("./download-my-data", () => ({ runDownloadMyData: exportData }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  updateDisplayNameAction: vi.fn(),
  deleteAccountAction: (...args: unknown[]) => deleteAccountAction(...args),
}));

const refreshSession = vi.fn(async () => ({}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { refreshSession } }) }));

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));


describe("Settings > Account", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("saves a choice when you pick it, with no Save bar, and puts it back if the save fails", async () => {
    const save = vi.mocked(updateAccountSettingsAction);
    save.mockResolvedValueOnce({ ok: false, reason: "No connection." });
    openSettings("general");
    const picked = () => within(settingRow("guest-links")).getByRole("button", { name: /Guest links stop after/ }).textContent;
    const pick = async (words: string) => {
      fireEvent.click(within(settingRow("guest-links")).getByRole("button", { name: /Guest links stop after/ }));
      await act(async () => fireEvent.click(screen.getByRole("option", { name: words })));
    };
    expect(picked()).toContain("1 week");
    await pick("1 month");
    expect((await screen.findByRole("alert")).textContent).toContain("No connection.");
    expect(save).toHaveBeenCalledWith({ preferences: { shareExpiry: "1 month" } });
    expect(picked()).toContain("1 week");

    save.mockResolvedValueOnce({
      ok: true,
      displayName: "Owner",
      preferences: { ...DEFAULT_USER_PREFERENCES, shareExpiry: "1 month" },
    });
    await pick("1 month");
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledTimes(2);
    // The page is asked for again only once the sign-in token holds the save.
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(refreshSession.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]!);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(picked()).toContain("1 month");
  });

  it("changes your name in place, and says so", async () => {
    vi.mocked(updateDisplayNameAction).mockResolvedValue({ ok: true, displayName: "Owner Two" });
    openSettings("account");
    fireEvent.click(screen.getByRole("button", { name: "Change your name" }));
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Last name"), { target: { value: " Two " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByText("Your name has been updated.")).getAttribute("role")).toBe("status");
    expect(updateDisplayNameAction).toHaveBeenCalledWith("Owner Two");
    expect(settingRow("name").textContent).toContain("Owner Two");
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
    openSettings("account");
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
    openSettings("account");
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
    openSettings("account");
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
    openSettings("account");
    await confirmDeletion();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn’t delete your account.",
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
    openSettings("account");
    await confirmDeletion();
    expect(
      (screen.getByRole("button", {
        name: "Delete account",
      }) as HTMLButtonElement).disabled,
    ).toBe(true);
    resolveDeletion?.({ ok: true });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/auth"));
    expect(refresh).toHaveBeenCalled();
  });
});

describe("Your data, in Privacy and data (KAL-907)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });
  const row = () => settingRow("download-data");
  const press = () => fireEvent.click(within(row()).getByRole("button"));

  it("is offered before you delete the account, and opens on its row", async () => {
    openSettings("account");
    fireEvent.click(screen.getByRole("button", { name: "Download your data first" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Privacy and data");
    await waitFor(() => expect(row().textContent).toContain("Documents, jobs and walks from all three apps, with their marks, photos and audio, in one ZIP file."));
    await waitFor(() => expect(document.activeElement).toBe(row()));
  });

  it("links the privacy policy, which the App Store wants inside the app", () => {
    openSettings("privacy");
    const link = screen.getByRole("link", { name: "Open the privacy policy" });
    expect(link.getAttribute("href")).toBe("https://kalvoe.com/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows gathering, then file progress, then says the ZIP was saved", async () => {
    let report: ((p: { done: number; total: number }) => void) | undefined;
    let finish: ((r: { parts: number; fileCount: number; failures: string[] }) => void) | undefined;
    exportData.mockImplementation((onProgress: (p: { done: number; total: number }) => void) => {
      report = onProgress;
      return new Promise((resolve) => { finish = resolve; });
    });
    openSettings("privacy");
    press();
    const button = within(row()).getByRole("button") as HTMLButtonElement;
    expect(row().textContent).toContain("Gathering your data…");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    act(() => report?.({ done: 2, total: 5 }));
    expect(row().textContent).toContain("Downloading files: 2 of 5");
    await act(async () => finish?.({ parts: 1, fileCount: 5, failures: [] }));
    expect(screen.getByText("Your data was saved as a ZIP file.").getAttribute("role")).toBe("status");
    expect(button.disabled).toBe(false);
  });

  it("names files it could not download", async () => {
    exportData.mockResolvedValue({ parts: 2, fileCount: 9, failures: ["a", "b"] });
    openSettings("privacy");
    press();
    expect(await screen.findByText("Your data was saved as 2 ZIP files. 2 file(s) could not be downloaded; the list is in errors.txt.")).toBeTruthy();
  });

  it("says it failed and lets the person try again", async () => {
    exportData.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    openSettings("privacy");
    press();
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Your data couldn’t be downloaded\. We can’t reach the server/);
    exportData.mockResolvedValueOnce({ parts: 1, fileCount: 0, failures: [] });
    press();
    expect(await screen.findByText("Your data was saved as a ZIP file.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

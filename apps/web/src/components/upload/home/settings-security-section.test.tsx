// @vitest-environment jsdom
// KAL-1088: Settings > Sign-in and security. What the account has comes from
// the sign-in server; passkeys and two-step sign-in change on the accounts page.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUMAN_CHECK_FAILED, humanCheckWanted } from "@/lib/human-check";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { answerHumanCheck } from "@/test/human-check";
import { SecuritySection } from "./settings-security-section";

const refresh = vi.fn();
const changePasswordAction = vi.fn();
const sendOwnPasswordResetAction = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
vi.mock("@/app/actions/password-actions", () => ({
  changePasswordAction: (...args: unknown[]) => changePasswordAction(...args),
  sendOwnPasswordResetAction: (...args: unknown[]) => sendOwnPasswordResetAction(...args),
}));
vi.mock("@/lib/env", async (original) => ({
  ...(await original<object>()),
  getPublicSupabaseEnv: () => ({ url: "https://signin.test", publishableKey: "public" }),
}));
const getSession = vi.fn(async () => ({ data: { session: { access_token: "token" } as unknown } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { getSession } }) }));

const user = {
  id: "user-1", email: "owner@example.com", verifiedDeletionEmail: "owner@example.com", displayName: "Owner",
  preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free" as const, billingPlanId: "free" as const,
};

let account: { identities: { provider: string }[]; factors: { status: string }[] };
let passkeys: { friendly_name?: string }[];
let down: boolean;
const calls: string[] = [];
beforeEach(() => {
  account = { identities: [{ provider: "email" }, { provider: "google" }], factors: [] };
  passkeys = [];
  down = false;
  calls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = url.replace("https://signin.test/auth/v1", "");
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (down) throw new TypeError("Failed to fetch");
    if (path.startsWith("/logout")) return new Response(null, { status: 204 });
    return Response.json(path === "/user" ? account : path === "/settings" ? { passkeys_enabled: true } : passkeys);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const row = (key: string) => document.querySelector<HTMLElement>(`[data-pref-row="security-${key}"]`)!;
const settled = () => waitFor(() => expect(row("two-step").querySelector("[data-pref-state]")).toBeTruthy());
const show = (onCompanies = vi.fn()) => render(<SecuritySection user={user} onCompanies={onCompanies} />);

describe("Sign-in and security", () => {
  it("says what the account has, and sends passkeys and two-step sign-in to the accounts page", async () => {
    passkeys = [{ friendly_name: "My laptop" }];
    account.factors = [{ status: "verified" }];
    show();
    await settled();
    expect(within(row("passkeys")).getByText("1")).toBeTruthy();
    expect(within(row("passkeys")).getByText("My laptop.")).toBeTruthy();
    expect(within(row("two-step")).getByText("On")).toBeTruthy();
    expect(within(row("companies")).getByText("You can sign in with Google.")).toBeTruthy();
    for (const key of ["passkeys", "two-step"]) {
      const link = within(row(key)).getByRole("link") as HTMLAnchorElement;
      expect(new URL(link.href).origin + new URL(link.href).pathname).toBe("https://accounts.kalvoe.com/security");
      // The desktop app and any address off kalvoe.com keep their own page open.
      expect(link.target).toBe("_blank");
    }
    // That page also asks for the code, so the password changes there too.
    expect(new URL((within(row("password")).getByRole("link") as HTMLAnchorElement).href).pathname).toBe("/password");
  });

  it("opens Connected services for Google and Microsoft", async () => {
    const onCompanies = vi.fn();
    show(onCompanies);
    await settled();
    fireEvent.click(within(row("companies")).getByRole("button", { name: "Manage" }));
    expect(onCompanies).toHaveBeenCalledOnce();
  });

  it("never guesses when it can't read: the rows stay, no state shows, and it can be asked again", async () => {
    down = true;
    show();
    expect(await screen.findByText(/We could not check how you sign in/)).toBeTruthy();
    expect(document.querySelectorAll("[data-pref-state]")).toHaveLength(0);
    expect(row("passkeys")).toBeTruthy();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settled();
    expect(screen.queryByText(/We could not check how you sign in/)).toBeNull();
  });

  it("asks before it signs out every other device, and keeps this one", async () => {
    show();
    await settled();
    fireEvent.click(screen.getByRole("button", { name: "Sign out others" }));
    const ask = await screen.findByRole("alertdialog", { name: "Sign out everywhere else?" });
    expect(ask.textContent).toContain("has not sent online yet is lost");
    expect(calls.some((one) => one.includes("/logout"))).toBe(false);
    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Sign out others" })));
    expect((await screen.findByText(/^Signed out everywhere else/))).toBeTruthy();
    expect(calls).toContain("POST /logout?scope=others");
  });
});

describe("Change password inside Settings", () => {
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const STRONG = "Cider-Cloud-62-Mittens!";
  const form = () => screen.getByRole("form", { name: "Change password" });
  const save = () => within(form()).getByRole("button", { name: "Change password" }) as HTMLButtonElement;
  async function open() {
    show();
    await settled();
    fireEvent.click(within(row("password")).getByRole("button", { name: "Change password" }));
  }

  it("says what is missing before it asks the server", async () => {
    await open();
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
    await open();
    type("Current password", "Old-Password-1!");
    type("New password", STRONG);
    type("Confirm new password", STRONG);
    fireEvent.click(save());
    expect((await screen.findByRole("alert")).textContent).toBe("Current password is incorrect");
    changePasswordAction.mockResolvedValueOnce({ ok: true, emailed: true });
    // The reason can show a moment before the button stops saying "Saving…".
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());
    expect(await screen.findByText("Your password has been updated. A confirmation email has been sent.")).toBeTruthy();
    expect(screen.queryByLabelText("Current password")).toBeNull();
    expect(changePasswordAction).toHaveBeenLastCalledWith({
      currentPassword: "Old-Password-1!", newPassword: STRONG, confirmPassword: STRONG, captchaToken: null,
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("KAL-1086: runs the check when the server asks whether a person is here, and sends again with the pass", async () => {
    sendOwnPasswordResetAction
      .mockResolvedValueOnce({ ok: false, reason: HUMAN_CHECK_FAILED, ...humanCheckWanted() })
      .mockResolvedValueOnce({ ok: true });
    await open();
    const ask = () => fireEvent.click(screen.getByRole("button", { name: "Forgot your current password? Email me a reset link" }));
    ask();
    await act(() => answerHumanCheck({ pass: "one" }));
    expect(await screen.findByText(
      "A password reset link has been sent to owner@example.com. Check your inbox and follow the link to set a new password.",
    )).toBeTruthy();
    expect(sendOwnPasswordResetAction.mock.calls).toEqual([[{ captchaToken: null }], [{ captchaToken: "one" }]]);
    ask();
    await act(() => answerHumanCheck({ failed: true }));
    expect((await screen.findByRole("alert")).textContent).toBe("The check that you are a person did not finish. Try again.");
    expect(sendOwnPasswordResetAction).toHaveBeenCalledTimes(2);
  });
});

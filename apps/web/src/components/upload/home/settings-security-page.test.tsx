// @vitest-environment jsdom
// KAL-1088: Settings > Sign-in and security. What the account has comes from
// the sign-in server; passkeys and two-step sign-in change on the accounts page.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HUMAN_CHECK_FAILED, humanCheckWanted } from "@/lib/human-check";
import { answerHumanCheck } from "@/test/human-check";
import { openSettings, settingRow as row } from "@/test/open-settings";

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
const unlinkIdentity = vi.hoisted(() => vi.fn(async () => ({ error: null })));
const rpc = vi.hoisted(() => vi.fn(async () => ({ error: null })));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { getSession, unlinkIdentity }, schema: () => ({ rpc }) }) }));

let account: { identities: { provider: string; identity_data?: { email: string } }[]; factors: { status: string }[] };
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

const settled = () => waitFor(() => expect(row("two-step").querySelector(".kvset-state")).toBeTruthy());
const show = () => openSettings("security");

describe("Sign-in and security", () => {
  it("says what the account has, and sends passkeys and two-step sign-in to the accounts page", async () => {
    passkeys = [{ friendly_name: "My laptop" }];
    account.factors = [{ status: "verified" }];
    show();
    await settled();
    expect(within(row("passkeys")).getByText("1")).toBeTruthy();
    expect(within(row("passkeys")).getByText("My laptop")).toBeTruthy();
    expect(within(row("two-step")).getByText("On")).toBeTruthy();
    for (const key of ["passkeys", "two-step"]) {
      const link = within(row(key)).getByRole("link") as HTMLAnchorElement;
      expect(new URL(link.href).origin + new URL(link.href).pathname).toBe("https://accounts.kalvoe.com/security");
      // The desktop app and any address off kalvoe.com keep their own page open.
      expect(link.target).toBe("_blank");
    }
    // That page also asks for the code, so the password changes there too.
    expect(new URL((within(row("password")).getByRole("link") as HTMLAnchorElement).href).pathname).toBe("/password");
  });

  it("adds Microsoft on the accounts page, and takes Google off after asking", async () => {
    account.identities = [{ provider: "email" }, { provider: "google", identity_data: { email: "me@gmail.test" } }];
    show();
    await settled();
    const add = new URL((within(row("sign-in-microsoft")).getByRole("link", { name: "Add Microsoft sign-in" }) as HTMLAnchorElement).href);
    expect(add.origin + add.pathname).toBe("https://accounts.kalvoe.com/link");
    expect(row("sign-in-google").textContent).toContain("me@gmail.test");
    fireEvent.click(within(row("sign-in-google")).getByRole("button", { name: "Remove Google sign-in" }));
    const ask = await screen.findByRole("alertdialog");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(unlinkIdentity).not.toHaveBeenCalled();
    fireEvent.click(within(row("sign-in-google")).getByRole("button", { name: "Remove Google sign-in" }));
    account.identities = [{ provider: "email" }];
    await act(async () => fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Remove/ })));
    // With two-step sign-in on, the server wants the person's own ask first (KAL-1086).
    expect(rpc).toHaveBeenCalledWith("begin_auth_change", { p_action: "identity" });
    expect(unlinkIdentity).toHaveBeenCalledWith(expect.objectContaining({ provider: "google" }));
    await waitFor(() => expect(row("sign-in-google").textContent).toContain("Not added"));
  });

  it("never takes off the only way in", async () => {
    account.identities = [{ provider: "azure" }];
    show();
    await settled();
    expect((within(row("sign-in-microsoft")).getByRole("button") as HTMLButtonElement).disabled).toBe(true);
    expect(row("sign-in-microsoft").textContent).toContain("This is the only way you sign in.");
  });

  it("never guesses when it can't read: the rows stay, no state shows, and it can be asked again", async () => {
    down = true;
    show();
    expect(await screen.findByText(/We couldn’t check how you sign in/)).toBeTruthy();
    expect(document.querySelectorAll(".kvset-part .kvset-state")).toHaveLength(0);
    expect(row("passkeys")).toBeTruthy();
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settled();
    expect(screen.queryByText(/We couldn’t check how you sign in/)).toBeNull();
  });

  it("asks before it signs out every other device, and keeps this one", async () => {
    show();
    await settled();
    fireEvent.click(within(row("sign-out-others")).getByRole("button"));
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
    fireEvent.click(within(row("password")).getByRole("button"));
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

// @vitest-environment jsdom

import { KEYBOARD_ROOM_ATTR } from "@/lib/keyboard-reveal";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
afterEach(cleanup);

const supabase = vi.hoisted(() => ({
  auth: { getSession: vi.fn(), signInAnonymously: vi.fn() },
  rpc: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => supabase }));

const guestSignIn = vi.hoisted(() => ({ needsAccount: false }));
vi.mock("@/lib/guest-sign-in", () => ({ useGuestNeedsAccount: () => guestSignIn.needsAccount }));

import { answerHumanCheck } from "@/test/human-check";
import { GuestJoin } from "./guest-join";

const token = "0123456789abcdef".repeat(4);

describe("GuestJoin", () => {
  let replace: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", `/guest#${token}`);
    replace = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, href: `${window.origin}/guest#${token}`, hash: `#${token}`, pathname: "/guest", replace },
    });
    supabase.rpc.mockResolvedValue({ data: [{ walkthrough_id: "w-1" }], error: null });
  });

  it("signs a new guest in anonymously under their name and opens the walkthrough", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    supabase.auth.signInAnonymously.mockResolvedValue({ error: null });
    render(<GuestJoin />);
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "  Gus " } });
    await act(async () => {
      fireEvent.click(screen.getByText("Join as guest"));
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Agree to the terms/);
    expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(screen.getByText("Join as guest"));
    });
    expect(supabase.auth.signInAnonymously).toHaveBeenCalledWith({
      options: { data: { display_name: "Gus", guest: true } },
    });
    expect(supabase.rpc).toHaveBeenCalledWith("redeem_walkthrough_guest_link_checked", { p_token: token, p_name: "Gus", p_password: null });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
  });

  it("marks the name form and the password form as what rises over the phone keyboard", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { user_metadata: { display_name: "Gus" } } } } });
    supabase.rpc.mockResolvedValue({ data: { status: "password" }, error: null });
    render(<GuestJoin />);
    const form = await screen.findByTestId("guest-join");
    expect(form.hasAttribute(KEYBOARD_ROOM_ATTR)).toBe(true);
    await waitFor(() => expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe("Gus"));
    await act(async () => {
      fireEvent.click(screen.getByText("Open walkthrough"));
    });
    expect((await screen.findByTestId("link-password")).hasAttribute(KEYBOARD_ROOM_ATTR)).toBe(true);
  });

  it("asks for the link's password, and says when it is wrong", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    supabase.auth.signInAnonymously.mockResolvedValue({ error: null });
    supabase.rpc.mockImplementation(async (_name: string, args: { p_password: string | null }) => ({
      data: args.p_password === null
        ? { status: "password" }
        : args.p_password === "open sesame" ? { status: "ok", walkthrough_id: "w-1" } : { status: "wrong" },
      error: null,
    }));
    render(<GuestJoin />);
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Gus" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Join as guest"));
    expect((await screen.findByRole("heading")).textContent).toBe("You're invited as a guest");
    const field = await screen.findByLabelText("Password");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(field, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That password is not right. Try again.");
    expect(replace).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "open sesame" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
    expect(supabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenLastCalledWith("redeem_walkthrough_guest_link_checked", { p_token: token, p_name: "Gus", p_password: "open sesame" });
  });

  it("still joins while the database has no passwords yet", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { user_metadata: { display_name: "Ann" } } } } });
    supabase.rpc.mockImplementation(async (name: string) => name.endsWith("_checked")
      ? { data: null, error: { code: "PGRST202", message: "Could not find the function" } }
      : { data: [{ walkthrough_id: "w-1" }], error: null });
    render(<GuestJoin />);
    fireEvent.click(await screen.findByText("Open walkthrough"));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
  });

  it("scrubs an incoming query token on mount before checking the session", async () => {
    window.location.href = `${window.origin}/guest?token=${token}&source=email`;
    const replaceState = vi.spyOn(window.history, "replaceState");
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    render(<GuestJoin />);
    expect(String(replaceState.mock.calls[0]?.[2])).toBe(`${window.origin}/guest?source=email#token=${token}`);
    expect(replaceState.mock.invocationCallOrder[0]).toBeLessThan(supabase.auth.getSession.mock.invocationCallOrder[0]);
    await screen.findByLabelText("Your name");
    replaceState.mockRestore();
  });

  it("says a half link is not whole at once, while the session is still loading", () => {
    window.location.href = `${window.origin}/guest`;
    window.location.hash = "";
    supabase.auth.getSession.mockReturnValue(new Promise(() => {}));
    render(<GuestJoin />);
    expect(screen.getByRole("heading").textContent).toBe("Part of this link is missing");
  });

  it("never signs a guest in over an account whose session is slow to load", async () => {
    let answer: (value: unknown) => void = () => {};
    supabase.auth.getSession.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    render(<GuestJoin />);
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ann" } });
    expect(screen.queryByText("I have an account")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Join as guest"));
    await act(async () => {
      answer({ data: { session: { user: { user_metadata: { display_name: "Ann Lee" } } } } });
    });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
    expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe("Ann");
  });

  it("uses an existing session and refuses an empty name", async () => {
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { user_metadata: {} } } },
    });
    render(<GuestJoin />);
    const button = await screen.findByText("Open walkthrough");
    await act(async () => {
      fireEvent.click(button);
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Type your name/);
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ann" } });
    await act(async () => {
      fireEvent.click(screen.getByText("Open walkthrough"));
    });
    expect(supabase.auth.signInAnonymously).not.toHaveBeenCalled();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
  });

  it("asks for the sign-in at once when guests need an account (#831)", async () => {
    guestSignIn.needsAccount = true;
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    render(<GuestJoin />);
    expect((await screen.findByText("Sign in")).getAttribute("href")).toBe("/auth?next=%2Fguest");
    expect(screen.getByText("Create account").getAttribute("href")).toBe("/auth?view=create&next=%2Fguest");
    expect(screen.queryByLabelText("Your name")).toBeNull();
    guestSignIn.needsAccount = false;
  });

  it("says when guest sign-in is closed or the link has ended", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    supabase.auth.signInAnonymously.mockResolvedValue({ error: { message: "Anonymous sign-ins are disabled" } });
    render(<GuestJoin />);
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Gus" } });
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => {
      fireEvent.click(screen.getByText("Join as guest"));
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/Sign in with an account/);

    supabase.auth.signInAnonymously.mockResolvedValue({ error: null });
    supabase.rpc.mockResolvedValue({ data: null, error: { message: "This guest link has ended or was turned off" } });
    await act(async () => {
      fireEvent.click(screen.getByText("Join as guest"));
    });
    expect((await screen.findByRole("alert")).textContent).toMatch(/ended or was turned off/);
    // Trying again can't help, so the button is gone.
    expect(screen.queryByText("Join as guest")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("KAL-1086: runs the check when the server asks whether a person is here, and joins with the pass", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    supabase.auth.signInAnonymously
      .mockResolvedValueOnce({ error: { code: "captcha_failed", message: "captcha protection: request disallowed" } })
      .mockResolvedValueOnce({ error: null });
    render(<GuestJoin />);
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Gus" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Join as guest"));
    await act(() => answerHumanCheck({ failed: true }));
    expect((await screen.findByRole("alert")).textContent).toBe("The check that you are a person did not finish. Try again.");
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Join as guest"));
    await act(() => answerHumanCheck({ pass: "one" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/walkthroughs/w-1"));
    expect(supabase.auth.signInAnonymously).toHaveBeenLastCalledWith({
      options: { data: { display_name: "Gus", guest: true }, captchaToken: "one" },
    });
  });

  it("explains a link without its secret", async () => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, href: `${window.origin}/guest`, hash: "", pathname: "/guest", replace },
    });
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    render(<GuestJoin />);
    expect(await screen.findByText("Part of this link is missing")).toBeTruthy();
  });

  it("keeps the link through \"I have an account\" without putting the secret in a URL", async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: null } });
    render(<GuestJoin />);
    const link = await screen.findByText("I have an account");
    expect(link.getAttribute("href")).toBe("/auth?next=%2Fguest");
    fireEvent.click(link);
    cleanup();

    // Back from sign-in at /guest with no #secret: the tab's copy is used once.
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, href: `${window.origin}/guest`, hash: "", pathname: "/guest", replace },
    });
    supabase.auth.getSession.mockResolvedValue({
      data: { session: { user: { user_metadata: { display_name: "Gus" } } } },
    });
    render(<GuestJoin />);
    expect(await screen.findByTestId("guest-join")).toBeTruthy();
    expect(window.sessionStorage.getItem("walkthru.guest-link-pending")).toBeNull();
  });
});

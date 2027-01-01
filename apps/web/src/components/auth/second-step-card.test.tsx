// @vitest-environment jsdom
// KAL-1086: the code from the authenticator app, in Walkthru's own sign-in form
// (the desktop app, Teams, any address off kalvoe.com).
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withSecondStep } from "@/lib/supabase/second-step";
import { halfSignIn, signIn } from "@/test/sign-ins";

const mocks = vi.hoisted(() => ({
  saved: null as unknown,
  verify: vi.fn(),
  recover: vi.fn(),
  header: vi.fn(),
  company: vi.fn(),
  signOut: vi.fn(),
  assign: vi.fn(),
  auth: null as unknown,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: mocks.auth,
    functions: { invoke: vi.fn(async () => ({})) },
    schema: (name: string) => ({
      rpc: (fn: string, args?: { p_code: string }) => fn === "use_recovery_code"
        ? { setHeader: async (key: string, value: string) => { mocks.header(name, key, value); return mocks.recover(args?.p_code); } }
        : mocks.company(),
    }),
  }),
}));

import { AuthForms } from "./auth-card";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saved = halfSignIn();
  mocks.verify.mockImplementation(async () => {
    mocks.saved = signIn({ aal: "aal2" });
    return { error: null };
  });
  mocks.company.mockResolvedValue({ data: false, error: null });
  mocks.signOut.mockImplementation(async () => {
    mocks.saved = null;
    return { error: null };
  });
  mocks.auth = withSecondStep({
    getSession: async () => ({ data: { session: mocks.saved }, error: null }),
    refreshSession: async () => {
      mocks.saved = signIn({ twoStep: false });
      return { data: { session: mocks.saved }, error: null };
    },
    signOut: mocks.signOut,
    mfa: { challengeAndVerify: mocks.verify },
  });
  vi.stubGlobal("location", { origin: "http://localhost", href: "http://localhost/auth", pathname: "/auth", search: "", hash: "", assign: mocks.assign });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const code = () => screen.findByLabelText("Code from your authenticator app") as Promise<HTMLInputElement>;
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

it("asks for the code in place of the form, sends it by itself, then goes on", async () => {
  render(<AuthForms view="code" next="/invites/x" oauthProviders={[]} />);
  expect(screen.queryByLabelText("Password")).toBeNull();
  const field = await code();
  expect(screen.getByRole("heading", { name: "Enter your code" })).toBeTruthy();
  expect(screen.getByText("Two-step sign-in is on for olive@example.com")).toBeTruthy();
  expect(field.autocomplete).toBe("one-time-code");
  type(field, "12 34");
  expect(field.value).toBe("1234");
  expect(mocks.verify).not.toHaveBeenCalled();
  type(field, "123 456 7");
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/invites/x"));
  expect(mocks.verify).toHaveBeenCalledWith({ factorId: "phone", code: "123456" });
  expect(mocks.verify).toHaveBeenCalledTimes(1);
});

it("says so when the code is wrong, and takes another", async () => {
  mocks.verify.mockResolvedValueOnce({ error: { code: "mfa_verification_failed", message: "Invalid TOTP code entered" } });
  render(<AuthForms view="code" next="/" oauthProviders={[]} />);
  type(await code(), "000000");
  expect((await screen.findByRole("alert")).textContent).toBe("That code isn't right. Enter the newest one your app shows.");
  expect((await code()).value).toBe("");
  expect(mocks.assign).not.toHaveBeenCalled();
  type(await code(), "123456");
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/"));
});

it("takes the one recovery code for a lost phone, as the half sign-in and nobody else", async () => {
  const half = mocks.saved as ReturnType<typeof halfSignIn>;
  mocks.recover.mockResolvedValueOnce({ data: "wrong", error: null }).mockResolvedValueOnce({ data: "wait", error: null }).mockResolvedValueOnce({ data: "ok", error: null });
  render(<AuthForms view="code" next="/" oauthProviders={[]} />);
  await code();
  fireEvent.click(screen.getByRole("button", { name: "Lost your phone?" }));
  expect(screen.getByText("This turns two-step sign-in off. You can turn it on again with your new phone.")).toBeTruthy();
  const send = async () => {
    type(await screen.findByLabelText("Recovery code"), "ABCDE-FGHJK-LMNPQ-RSTUV");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  };
  await send();
  expect((await screen.findByRole("alert")).textContent).toBe("That recovery code isn't right. Check it and try again.");
  await send();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too many wrong codes. Try again in an hour."));
  await send();
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/"));
  expect(mocks.header).toHaveBeenLastCalledWith("public", "Authorization", `Bearer ${half.access_token}`);
  expect(mocks.recover).toHaveBeenLastCalledWith("ABCDE-FGHJK-LMNPQ-RSTUV");
});

it("goes back to an empty form for another account, on this device only", async () => {
  render(<AuthForms view="code" next="/" oauthProviders={[]} />);
  await code();
  fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
  expect(await screen.findByLabelText("Password")).toBeTruthy();
  expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("stays, and says why, when it can't let go of the sign-in", async () => {
  mocks.signOut.mockResolvedValueOnce({ error: new TypeError("Failed to fetch") });
  render(<AuthForms view="code" next="/" oauthProviders={[]} />);
  await code();
  fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Couldn't reach the sign-in server. Check your connection and try again.");
  expect((await code()).disabled).toBe(false);
});

it("holds a person to their company's own sign-in once the code says who they are", async () => {
  mocks.company.mockResolvedValue({ data: true, error: null });
  render(<AuthForms view="code" next="/invites/x" oauthProviders={[]} />);
  type(await code(), "123456");
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledTimes(1));
  const to = new URL(mocks.assign.mock.calls[0]![0], "https://x.example");
  expect([to.searchParams.get("view"), to.searchParams.get("domain"), to.searchParams.get("next")]).toEqual(["company", "example.com", "/invites/x"]);
  expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("shows the ordinary form when nothing waits", async () => {
  mocks.saved = null;
  render(<AuthForms view="code" next="/" oauthProviders={[]} />);
  expect(await screen.findByLabelText("Password")).toBeTruthy();
  mocks.saved = signIn({ aal: "aal2" });
  cleanup();
  render(<AuthForms next="/" oauthProviders={[]} />);
  await act(async () => {});
  expect(screen.getByLabelText("Password")).toBeTruthy();
});

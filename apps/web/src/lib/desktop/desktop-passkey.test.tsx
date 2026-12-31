// @vitest-environment jsdom
// KAL-1086: a passkey in the desktop app, over the person's own browser and back.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withSecondStep } from "@/lib/supabase/second-step";
import { readPasskeyAsk } from "@/vendor/survey-home/passkeyHandOver.js";

const RETURN = "http://127.0.0.1:50123/0123456789abcdef01234567";
const mocks = vi.hoisted(() => ({ refresh: vi.fn(), settings: vi.fn(), assign: vi.fn(), auth: {} as object }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/env", async (original) => ({
  ...(await original<object>()),
  getPublicSupabaseEnv: () => ({ url: "https://db.example", publishableKey: "pk", dbSchema: "walkthru" }),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: mocks.auth, schema: () => ({ rpc: async () => ({ data: false, error: null }) }) }),
}));

let AuthForms: typeof import("@/components/auth/auth-card").AuthForms;

/** The page is loaded afresh at `href`, as the desktop app does with the answer. */
const open = (href: string) => {
  cleanup();
  vi.stubGlobal("location", { ...parts(href), assign: mocks.assign });
  render(<AuthForms view={new URL(href).searchParams.get("view") ?? undefined} error={new URL(href).searchParams.get("error") ?? undefined} next="/invites/x" oauthProviders={[]} />);
};
const parts = (href: string) => {
  const { origin, pathname, search, hash } = new URL(href);
  return { href, origin, pathname, search, hash };
};
/** What accounts.kalvoe.com/passkey reads in the address the app opened. */
const page = () => readPasskeyAsk(new URL(mocks.assign.mock.calls[0]![0]).hash, (back) => back)!;
const button = () => screen.findByRole("button", { name: "Sign in with a passkey" });
/** desktop/policy.cjs answeredPage(). */
const answered = (answer: string) => {
  const back = new URL(vi.mocked(window.kalvoeDesktop!.signInReturn!).mock.calls[0]![0]);
  for (const [name, value] of new URL(answer).searchParams) back.searchParams.set(name, value);
  return back.href;
};

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  window.sessionStorage.clear();
  ({ AuthForms } = await import("@/components/auth/auth-card"));
  mocks.settings.mockResolvedValue({ passkeys_enabled: true });
  mocks.refresh.mockResolvedValue({ data: {}, error: null });
  mocks.auth = withSecondStep({ getSession: async () => ({ data: { session: null }, error: null }), refreshSession: mocks.refresh });
  vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    expect(url).toBe("https://db.example/auth/v1/settings");
    expect(new Headers(init?.headers).get("apikey")).toBe("pk");
    return Response.json(await mocks.settings());
  });
  window.kalvoeDesktop = { platform: "darwin", signInReturn: vi.fn(async () => RETURN) };
});
afterEach(() => {
  cleanup();
  delete window.kalvoeDesktop;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("signs in with the locked answer, then goes on", async () => {
  open("https://app.example/auth");
  fireEvent.click(await button());
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledTimes(1));
  expect(mocks.assign.mock.calls[0]![0]).toMatch(/^https:\/\/accounts\.kalvoe\.com\/passkey#/);
  const asked = page();
  expect(asked.app).toBe("walkthru");
  const answer = asked.finished("one-time-refresh-token");
  expect(answer.startsWith(`${RETURN}?`)).toBe(true);
  expect(answer).not.toContain("one-time-refresh-token");

  open(answered(answer));
  await waitFor(() => expect(mocks.assign).toHaveBeenLastCalledWith("/invites/x"));
  expect(mocks.refresh).toHaveBeenCalledWith({ refresh_token: "one-time-refresh-token" });
  // The answer leaves the address, and works once.
  expect(vi.mocked(window.history.replaceState).mock.lastCall?.[2]).toBe("/auth?next=%2Finvites%2Fx");
  open(answered(answer));
  expect((await screen.findByRole("alert")).textContent).toBe("Sign-in did not come back to the app. Try again.");
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

it("shows the plain form again after Cancel, and says so when the server refuses", async () => {
  open("https://app.example/auth");
  fireEvent.click(await button());
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledTimes(1));
  open(answered(page().cancelled()));
  await act(async () => {});
  expect(((await button()) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByRole("alert")).toBeNull();

  mocks.assign.mockClear();
  mocks.refresh.mockResolvedValue({ data: {}, error: Object.assign(new Error("Invalid Refresh Token"), { __isAuthError: true, name: "AuthApiError" }) });
  fireEvent.click(await button());
  await waitFor(() => expect(mocks.assign).toHaveBeenCalledTimes(1));
  open(answered(page().finished("one-time-refresh-token")));
  expect((await screen.findByRole("alert")).textContent).toBe("That passkey didn't work. Try again, or sign in another way.");
});

it("offers none while the server takes none, on the web, or in an app with no way to the browser", async () => {
  mocks.settings.mockResolvedValue({ passkeys_enabled: false });
  open("https://app.example/auth");
  await act(async () => {});
  expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
  for (const desktop of [undefined, { platform: "win32" }]) {
    mocks.settings.mockClear();
    window.kalvoeDesktop = desktop;
    open("https://app.example/auth");
    await act(async () => {});
    expect(mocks.settings).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
  }
});

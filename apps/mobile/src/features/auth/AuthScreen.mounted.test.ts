// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withSecondStep } from "../../../../web/src/lib/supabase/second-step";
import { halfSignIn, signIn } from "../../../../web/src/test/sign-ins";
import { readPasskeyAsk } from "../../../../web/src/vendor/survey-home/passkeyHandOver.js";
import { AuthScreen } from "./AuthScreen";

// Use the renderer's React and keep network, browser and native controls local.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const fake = vi.hoisted(() => ({
  back: [] as (() => boolean)[],
  password: vi.fn(), sso: vi.fn(), lookup: vi.fn(), open: vi.fn(), authSession: vi.fn(),
  verify: vi.fn(), recover: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), saved: null as unknown,
  heard: [] as ((event: string, session: unknown) => void)[],
  web: null as Record<string, any> | null,
  oauth: vi.fn(), idToken: vi.fn(), code: vi.fn(), disk: new Map<string, string>(), link: null as string | null, links: [] as ((event: { url: string }) => void)[],
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => fake.disk.get(key) ?? null,
  setItem: async (key: string, value: string) => { fake.disk.set(key, value); },
  removeItem: async (key: string) => { fake.disk.delete(key); },
} }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  schema: () => ({ rpc: (name: string, args: { p_code: string }) => name === "use_recovery_code"
    ? { setHeader: async (_: string, value: string) => fake.recover(args.p_code, value) } : fake.lookup() }),
  functions: { invoke: vi.fn(async () => ({})) },
  auth: withSecondStep({ signInWithPassword: fake.password, signInWithSSO: fake.sso,
    signInWithOAuth: fake.oauth, signInWithIdToken: fake.idToken, exchangeCodeForSession: fake.code,
    getSession: async () => ({ data: { session: fake.saved }, error: null }),
    refreshSession: fake.refresh, signOut: fake.signOut, mfa: { challengeAndVerify: fake.verify },
    onAuthStateChange: (run: (event: string, session: unknown) => void) => {
      fake.heard.push(run);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    } }),
} }));
vi.mock("@/lib/env", () => ({
  mobileAppUrl: () => "https://app.example",
  supabaseEnv: () => ({ url: "https://db.example", publishableKey: "pk" }),
}));
vi.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: vi.fn(), openBrowserAsync: fake.open, openAuthSessionAsync: fake.authSession,
}));
vi.mock("expo-linking", () => ({ createURL: () => "walkthrough://auth-callback" }));
vi.mock("expo-apple-authentication", () => ({}));
vi.mock("expo-crypto", () => {
  let made = 0;
  return {
    randomUUID: () => `one-time-${++made}`,
    getRandomBytes: (count: number) => globalThis.crypto.getRandomValues(new Uint8Array(count)),
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
    digestStringAsync: async (_: string, text: string) => `hash-of-${text}`,
  };
});
vi.mock("react-native-webview", () => ({ WebView: (props: Record<string, unknown>) => { fake.web = props; return null; } }));
vi.mock("react-native-svg", () => ({ default: () => null, Path: () => null, Rect: () => null }));
vi.mock("@/components/StoreLegalLinks", () => ({ StoreLegalLinks: () => null }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }) }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/lib/motion", () => ({ useReduceMotion: () => true, useLayoutGlide: () => undefined }));
vi.mock("@/theme", () => ({}));
vi.mock("@/components/homeIcons", () => ({ HomeIcon: () => null }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/lib/haptics", () => ({ haptics: { error: vi.fn() } }));
function box({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({
  Animated: { View: box, Value: class { interpolate() { return 1; } setValue() {} } },
  Alert: { alert: vi.fn() }, Keyboard: { dismiss: vi.fn() }, Platform: { OS: "android" },
  BackHandler: { addEventListener: (_: string, run: () => boolean) => { fake.back.push(run); return { remove: vi.fn() }; } },
  Linking: { getInitialURL: async () => fake.link, addEventListener: (_: string, run: (event: { url: string }) => void) => { fake.links.push(run); return { remove: vi.fn() }; } },
  useWindowDimensions: () => ({ width: 390 }), Text: box, View: box, ScrollView: ({ children }: { children: ReactNode }) => h("div", { "data-scroll": "" }, children), KeyboardAvoidingView: box,
  ActivityIndicator: () => null,
  Pressable: ({ children, disabled, onPress, accessibilityLabel }: { children: ReactNode; disabled: boolean; onPress: () => void; accessibilityLabel?: string }) =>
    h("button", { disabled, onClick: onPress, "aria-label": accessibilityLabel === "Close" ? "Close" : undefined }, children),
  TextInput: ({ accessibilityLabel, value, onChangeText, secureTextEntry }: {
    accessibilityLabel: string; value: string; onChangeText: (text: string) => void; secureTextEntry?: boolean;
  }) => h("input", { "aria-label": accessibilityLabel, value, type: secureTextEntry ? "password" : "text",
    onChange: (event: { target: HTMLInputElement }) => onChangeText(event.target.value) }),
}));
/** The sign-in server saves a sign-in on the phone, and the client tells of it. */
const save = (session: unknown) => {
  fake.saved = session;
  for (const run of fake.heard) run(session ? "SIGNED_IN" : "SIGNED_OUT", session);
};
beforeEach(() => {
  vi.clearAllMocks();
  fake.saved = null;
  fake.web = null;
  fake.heard.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    expect(url).toBe("https://db.example/auth/v1/settings");
    return Response.json({ passkeys_enabled: true });
  });
  fake.refresh.mockResolvedValue({ data: {}, error: null });
  fake.signOut.mockImplementation(async () => { save(null); return { error: null }; });
  fake.lookup.mockResolvedValue({ data: false });
  fake.disk.clear();
  fake.link = null;
  fake.oauth.mockImplementation(async ({ provider }: { provider: string }) => ({
    data: { url: `https://cvamwtpsuvxvjdnotbeg.supabase.co/auth/v1/authorize?provider=${provider}` }, error: null,
  }));
  fake.idToken.mockResolvedValue({ error: null });
  fake.code.mockResolvedValue({ error: null });
  render(h(AuthScreen));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("offers email first, trims the address only and keeps alternative providers available", async () => {
  expect(screen.getByText("Welcome back")).toBeTruthy();
  expect(screen.getByText("Continue with Google")).toBeTruthy();
  expect(screen.getByText("Continue with Microsoft")).toBeTruthy();
  expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
  tap("Sign in");
  expect(fake.password).not.toHaveBeenCalled();
  fake.password.mockResolvedValue({ error: { message: "Try again." } });
  fill("Email", " person@example.com ");
  fill("Password", " test ");
  tap("Sign in");
  await screen.findByText("Try again.");
  expect(fake.password).toHaveBeenCalledWith({ email: "person@example.com", password: " test " });
});

it("continues company sign-in in the native callback flow without submitting a password", async () => {
  fake.lookup.mockResolvedValue({ data: true });
  fake.sso.mockResolvedValue({ data: { url: "https://sso.example" } });
  fake.authSession.mockResolvedValue({ type: "cancel" });
  fill("Email", "person@example.com");
  fill("Password", "test");
  tap("Sign in");
  await screen.findByText("Company sign-in");
  expect(fake.password).not.toHaveBeenCalled();
  tap("Continue with SSO");
  await waitFor(() => expect(fake.authSession).toHaveBeenCalledWith("https://sso.example", "walkthrough://auth-callback"));
  expect(fake.sso).toHaveBeenCalledWith({ domain: "example.com", options: {
    redirectTo: "walkthrough://auth-callback", skipBrowserRedirect: true,
  } });
  tap("Back to sign in");
  expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
});

it("opens the existing reset and account creation pages without including credentials", () => {
  fill("Email", "person@example.com");
  tap("Forgot password?");
  tap("Create an account");
  expect(fake.open.mock.calls).toEqual([["https://app.example/auth?view=forgot"], ["https://app.example/auth?view=create"]]);
});

it("matches Survey's provider, company and account creation order", () => {
  const labels = ["Sign in", "Continue with Google", "Continue with Microsoft", "Sign in with company SSO", "Create an account"];
  const actions = labels.map(label => screen.getByText(label));
  for (const [index, action] of actions.slice(1).entries()) {
    expect(actions[index]!.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
});

it("says what it is doing while it signs in, and shows a failure in the card (SH-15)", async () => {
  let finish: (value: unknown) => void = () => undefined;
  fake.password.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  fill("Email", "person@example.com");
  fill("Password", "secret");
  tap("Sign in");
  expect(await screen.findByText("Signing in…")).toBeTruthy();
  finish({ error: { message: "Invalid login credentials" } });
  expect(await screen.findByText("Invalid login credentials")).toBeTruthy();
  expect(screen.getByText("Sign in")).toBeTruthy();
});

it("closes onto Home with no account, by its x or Android's Back, and has no x where nothing is under it (KAL-992)", () => {
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  expect(fake.back).toHaveLength(0);
  cleanup();
  const onClose = vi.fn();
  render(h(AuthScreen, { onClose }));
  tap("Close");
  expect(fake.back[0]!()).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(2);
});

/** The sheet comes back with what `answer` makes of the address it opened. */
const sheetAnswers = (answer: (asked: URLSearchParams) => string) => fake.authSession.mockImplementation(
  async (address: string) => {
    const url = `walkthrough://auth-callback?${answer(new URL(address).searchParams)}`;
    fake.links.at(-1)!({ url }); // Android also gives the screen the link itself, first.
    return { type: "success", url };
  },
);

it("signs in with the signed answer from accounts.kalvoe.com and its own one-time number (KAL-1075)", async () => {
  sheetAnswers((asked) => `id_token=signed&state=${asked.get("app_state")}`);
  tap("Continue with Microsoft");
  await waitFor(() => expect(fake.idToken).toHaveBeenCalledTimes(1));
  const address = new URL(fake.authSession.mock.calls[0]![0] as string);
  expect(address.origin).toBe("https://accounts.kalvoe.com");
  const given = fake.idToken.mock.calls[0]![0] as { provider: string; token: string; nonce: string };
  expect(given).toMatchObject({ provider: "azure", token: "signed" });
  expect(address.searchParams.get("app_nonce")).toBe(`hash-of-${given.nonce}`);
  expect(address.toString()).not.toContain(`=${given.nonce}`);
  expect(fake.disk.size).toBe(0);
});

it("still takes a code, and refuses an answer to some other sign-in (KAL-1075)", async () => {
  sheetAnswers(() => "code=one");
  tap("Continue with Google");
  await waitFor(() => expect(fake.code).toHaveBeenCalledWith("one"));
  await screen.findByText("Continue with Google");
  sheetAnswers(() => "id_token=signed&state=another");
  tap("Continue with Google");
  await screen.findByText("Sign-in did not come back to Walkthru. Try again.");
  expect(fake.idToken).not.toHaveBeenCalled();
});

it("asks for a code when the server refuses the signed answer (KAL-1075)", async () => {
  fake.idToken.mockResolvedValue({ error: { message: "refused" } });
  sheetAnswers((asked) => asked.has("app_state") ? `id_token=signed&state=${asked.get("app_state")}` : "code=second");
  tap("Continue with Google");
  await waitFor(() => expect(fake.code).toHaveBeenCalledWith("second"));
  expect(fake.authSession).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("refused")).toBeNull();
});

it("finishes after Android ended the app on Google's page, and says nothing about an old link (KAL-1075)", async () => {
  cleanup();
  fake.disk.set("kalvoe.sign-in.asked", JSON.stringify({ provider: "google", state: "s", nonce: "n" }));
  fake.link = "walkthrough://auth-callback?id_token=signed&state=s";
  render(h(AuthScreen));
  await waitFor(() => expect(fake.idToken).toHaveBeenCalledWith({ provider: "google", token: "signed", nonce: "n" }));
  cleanup();
  render(h(AuthScreen));
  await screen.findByText("Continue with Google");
  expect(fake.idToken).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/did not come back/)).toBeNull();
});

// KAL-1086
const codeField = () => screen.findByLabelText("Code from your authenticator app") as Promise<HTMLInputElement>;

it("asks for the code after a right password, and sends it by itself", async () => {
  fake.password.mockImplementation(async () => { save(halfSignIn()); return { error: null }; });
  fake.verify.mockResolvedValueOnce({ error: { code: "mfa_verification_failed" } }).mockResolvedValueOnce({ error: null });
  fill("Email", "olive@example.com");
  fill("Password", "secret");
  const scrolled = screen.getByLabelText("Password").closest("[data-scroll]");
  expect(scrolled).toBeTruthy();
  tap("Sign in");
  expect((await codeField()).value).toBe("");
  // A new page, so it starts at the top and not where the password was.
  expect(screen.getByText("Enter your code").closest("[data-scroll]")).not.toBe(scrolled);
  expect(screen.getByText("Enter your code")).toBeTruthy();
  expect(screen.getByText("Two-step sign-in is on for olive@example.com")).toBeTruthy();
  expect(screen.queryByLabelText("Password")).toBeNull();
  fill("Code from your authenticator app", "12345");
  expect(fake.verify).not.toHaveBeenCalled();
  fill("Code from your authenticator app", "123 456");
  await screen.findByText("That code isn't right. Enter the newest one your app shows.");
  fill("Code from your authenticator app", "654321");
  await waitFor(() => expect(fake.verify).toHaveBeenLastCalledWith({ factorId: "phone", code: "654321" }));
  expect(screen.getByText("Checking…")).toBeTruthy();
  // The field stays on, so the keyboard does; what is typed meanwhile changes nothing.
  const sent = fake.verify.mock.calls.length;
  fill("Code from your authenticator app", "111111");
  expect((await codeField()).value).toBe("654321");
  expect(fake.verify).toHaveBeenCalledTimes(sent);
  save(null);
  expect((await screen.findByLabelText("Password") as HTMLInputElement).value).toBe("");
});

it.each([
  ["Google or Microsoft", () => { fake.code.mockImplementation(async () => { save(halfSignIn()); return { error: null }; }); sheetAnswers(() => "code=one"); tap("Continue with Google"); }],
  ["a start after the app was closed before the code", () => { cleanup(); fake.saved = halfSignIn(); render(h(AuthScreen)); }],
])("asks for the code after %s", async (_, act) => {
  act();
  expect(await codeField()).toBeTruthy();
});

it("takes the recovery code for a lost phone as the half sign-in, or lets go of it", async () => {
  const half = halfSignIn();
  save(half);
  await codeField();
  tap("Lost your phone?");
  expect(screen.getByText("This turns two-step sign-in off. You can turn it on again with your new phone.")).toBeTruthy();
  fake.recover.mockResolvedValueOnce({ data: "wait", error: null }).mockResolvedValueOnce({ data: "ok", error: null });
  fill("Recovery code", "ABCDE-FGHJK-LMNPQ-RSTUV");
  tap("Continue");
  await screen.findByText("Too many wrong codes. Try again in an hour.");
  fill("Recovery code", "ABCDE-FGHJK-LMNPQ-RSTUV");
  tap("Continue");
  await waitFor(() => expect(fake.refresh).toHaveBeenCalledWith());
  expect(fake.recover).toHaveBeenLastCalledWith("ABCDE-FGHJK-LMNPQ-RSTUV", `Bearer ${half.access_token}`);
  cleanup();
  render(h(AuthScreen));
  await codeField();
  tap("Use another account");
  expect(await screen.findByLabelText("Password")).toBeTruthy();
  expect(fake.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("signs in with a passkey through the phone's sign-in sheet, once, and says nothing after Cancel", async () => {
  await screen.findByText("Sign in with a passkey");
  const page = (address: string) => readPasskeyAsk(new URL(address).hash, (back) => (back === "walkthrough://auth-callback" ? back : ""))!;
  const answers = (make: (address: string) => string) => fake.authSession.mockImplementation(async (address: string) => {
    const url = make(address);
    fake.links.at(-1)!({ url }); // Android gives the screen the link too.
    return { type: "success", url };
  });
  answers((address) => page(address).cancelled());
  tap("Sign in with a passkey");
  await waitFor(() => expect(fake.disk.size).toBe(0));
  await waitFor(() => expect(fake.authSession).toHaveBeenCalledTimes(1));
  expect(fake.refresh).not.toHaveBeenCalled();
  expect(screen.queryByText(/failed|did not/)).toBeNull();

  let answer = "";
  answers((address) => (answer = page(address).finished("one-time-refresh-token")));
  await waitFor(() => expect((screen.getByRole("button", { name: "Sign in with a passkey" }) as HTMLButtonElement).disabled).toBe(false));
  tap("Sign in with a passkey");
  await waitFor(() => expect(fake.refresh).toHaveBeenCalledWith({ refresh_token: "one-time-refresh-token" }));
  expect(answer).not.toContain("one-time-refresh-token");
  expect(fake.refresh).toHaveBeenCalledTimes(1);
  expect(fake.code).not.toHaveBeenCalled();
  expect(fake.disk.size).toBe(0);
});

const CHECK = "https://accounts.kalvoe.com/check";
/** accounts.kalvoe.com/check answers from its web view. */
const checkSays = (said: object, url = CHECK) =>
  act(() => fake.web!.onMessage({ nativeEvent: { url, data: JSON.stringify({ kalvoe: "human-check", ...said }) } }));
const asksForPerson = async ({ options }: { options?: { captchaToken?: string } }) => options?.captchaToken
  ? { data: { url: "https://sso.example" }, error: null }
  : { data: null, error: { code: "captcha_failed", message: "captcha protection: request disallowed" } };

it("runs the check that a person is here only when the server asks, and signs in with its pass", async () => {
  fake.password.mockImplementation(asksForPerson);
  fill("Email", "person@example.com");
  fill("Password", "secret");
  expect(fake.web).toBeNull();
  tap("Sign in");
  await waitFor(() => expect(fake.web).not.toBeNull());
  expect(fake.web!.source.uri).toMatch(/^https:\/\/accounts\.kalvoe\.com\/check\?action=login&theme=/);
  const mayLoad = (url: string) => fake.web!.onShouldStartLoadWithRequest({ url });
  expect([CHECK, "https://challenges.cloudflare.com/turnstile", "https://evil.example/"].map(mayLoad)).toEqual([true, true, false]);

  // Only the check's own page is heard. Android gives its address without the page.
  checkSays({ pass: "forged" }, "https://challenges.cloudflare.com");
  checkSays({ show: true }, "https://accounts.kalvoe.com");
  expect(fake.password).toHaveBeenCalledTimes(1);
  checkSays({ pass: "real" });
  await waitFor(() => expect(fake.password).toHaveBeenLastCalledWith({
    email: "person@example.com", password: "secret", options: { captchaToken: "real" },
  }));
  expect(screen.queryByText("Cancel")).toBeNull();
});

it("stops when the person cancels the check, and takes its pass for company sign-in too", async () => {
  fake.sso.mockImplementation(asksForPerson);
  fake.authSession.mockResolvedValue({ type: "cancel" });
  tap("Sign in with company SSO");
  fill("Work email or company domain", "example.com");
  tap("Continue with SSO");
  // The server has asked before, so the check comes first now.
  fireEvent.click(await screen.findByText("Cancel"));
  await screen.findByText("The check that you are a person did not finish. Try again.");
  expect(fake.sso).not.toHaveBeenCalled();
  tap("Continue with SSO");
  await screen.findByText("Cancel");
  checkSays({ pass: "real" });
  await waitFor(() => expect(fake.authSession).toHaveBeenCalledWith("https://sso.example", "walkthrough://auth-callback"));
  expect(fake.sso).toHaveBeenCalledWith({ domain: "example.com", options: {
    redirectTo: "walkthrough://auth-callback", skipBrowserRedirect: true, captchaToken: "real",
  } });
});

// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
  oauth: vi.fn(), idToken: vi.fn(), code: vi.fn(), disk: new Map<string, string>(), link: null as string | null, links: [] as ((event: { url: string }) => void)[],
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => fake.disk.get(key) ?? null,
  setItem: async (key: string, value: string) => { fake.disk.set(key, value); },
  removeItem: async (key: string) => { fake.disk.delete(key); },
} }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  schema: () => ({ rpc: fake.lookup }),
  auth: { signInWithPassword: fake.password, signInWithSSO: fake.sso,
    signInWithOAuth: fake.oauth, signInWithIdToken: fake.idToken, exchangeCodeForSession: fake.code },
} }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://app.example" }));
vi.mock("expo-web-browser", () => ({
  maybeCompleteAuthSession: vi.fn(), openBrowserAsync: fake.open, openAuthSessionAsync: fake.authSession,
}));
vi.mock("expo-linking", () => ({ createURL: () => "walkthrough://auth-callback" }));
vi.mock("expo-apple-authentication", () => ({}));
vi.mock("expo-crypto", () => {
  let made = 0;
  return {
    randomUUID: () => `one-time-${++made}`,
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
    digestStringAsync: async (_: string, text: string) => `hash-of-${text}`,
  };
});
vi.mock("react-native-svg", () => ({ default: () => null, Path: () => null, Rect: () => null }));
vi.mock("@/components/StoreLegalLinks", () => ({ StoreLegalLinks: () => null }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }) }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/lib/motion", () => ({ useReduceMotion: () => true, useLayoutGlide: () => undefined }));
vi.mock("@/theme", () => ({}));
vi.mock("@/components/homeIcons", () => ({ HomeIcon: () => null }));
function box({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({
  Animated: { View: box, Value: class { interpolate() { return 1; } setValue() {} } },
  Alert: { alert: vi.fn() }, Keyboard: { dismiss: vi.fn() }, Platform: { OS: "android" },
  BackHandler: { addEventListener: (_: string, run: () => boolean) => { fake.back.push(run); return { remove: vi.fn() }; } },
  Linking: { getInitialURL: async () => fake.link, addEventListener: (_: string, run: (event: { url: string }) => void) => { fake.links.push(run); return { remove: vi.fn() }; } },
  useWindowDimensions: () => ({ width: 390 }), Text: box, View: box, ScrollView: box, KeyboardAvoidingView: box,
  ActivityIndicator: () => null,
  Pressable: ({ children, disabled, onPress, accessibilityLabel }: { children: ReactNode; disabled: boolean; onPress: () => void; accessibilityLabel?: string }) =>
    h("button", { disabled, onClick: onPress, "aria-label": accessibilityLabel === "Close" ? "Close" : undefined }, children),
  TextInput: ({ accessibilityLabel, value, onChangeText, secureTextEntry }: {
    accessibilityLabel: string; value: string; onChangeText: (text: string) => void; secureTextEntry?: boolean;
  }) => h("input", { "aria-label": accessibilityLabel, value, type: secureTextEntry ? "password" : "text",
    onChange: (event: { target: HTMLInputElement }) => onChangeText(event.target.value) }),
}));
beforeEach(() => {
  vi.clearAllMocks();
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
afterEach(cleanup);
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

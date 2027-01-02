// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const mocks = vi.hoisted(() => ({ open: vi.fn(), sync: vi.fn(), confirmSignOut: vi.fn() }));
type Props = { children?: ReactNode; label?: string; accessibilityLabel?: string; disabled?: boolean; onPress?: () => void;
  visible?: boolean; title?: string; footer?: ReactNode; value?: string; onChangeText?: (text: string) => void };
function block({ children }: Props) { return h("div", {}, children); }
function button({ onPress, disabled, accessibilityLabel, children, label }: Props) {
  return h("button", { disabled, onClick: onPress, "aria-label": accessibilityLabel ?? label }, label ?? (typeof children === "function" ? null : children));
}
vi.mock("react-native", () => {
  class Value { setValue() {} stopAnimation() {} interpolate() { return this; } }
  const run = { start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }) };
  return {
    Animated: { View: block, Value, timing: () => run, spring: () => run },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Pressable: button, ScrollView: block, View: block, Text: block,
    StyleSheet: { hairlineWidth: 1 }, useWindowDimensions: () => ({ width: 390, height: 844 }),
    TextInput: ({ accessibilityLabel, value, onChangeText }: Props) =>
      h("input", { "aria-label": accessibilityLabel, value, onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value) }),
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }) }));
vi.mock("lucide-react-native", () => {
  const none = () => null;
  return { CreditCard: none, ExternalLink: none, Link: none, Mic: none, ShieldCheck: none, X: none };
});
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "0.2.0" } } }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: vi.fn() } } }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://walkthru.example" }));
vi.mock("@/lib/releaseChannel", () => ({ mobileReleaseChannel: () => "stable" }));
vi.mock("@/features/auth/accountActions", () => ({ confirmSignOut: mocks.confirmSignOut }));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: mocks.sync }));
vi.mock("@/components/ui", () => ({
  Button: button,
  SheetModal: ({ visible, title, children, footer }: Props) => (visible ? h("div", { role: "dialog" }, title, children, footer) : null),
}));
vi.mock("@/components/home", () => ({ Avatar: () => null }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/components/TextField", () => ({
  TextField: ({ accessibilityLabel, value, onChangeText }: Props & { accessibilityLabel?: string }) =>
    h("input", { "aria-label": accessibilityLabel, value, onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value) }),
}));
vi.mock("@/components/dialogStore", () => ({ notice: vi.fn() }));
vi.mock("@/components/StoreLegalLinks", () => ({ StoreLegalLinks: () => null, openInApp: mocks.open }));
vi.mock("@/components/WalkthroughLogo", () => ({ WalkthroughLogo: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, radius: 6 }));
vi.mock("./accountExport", () => ({ runDownloadMyData: vi.fn() }));
vi.mock("@/lib/motion", () => ({
  DIALOG_SCALE: 0.98, EASE_IN: {}, EASE_OUT: {}, MOTION_MS: {}, PRESS_SCALE: 0.92, useLayoutGlide: vi.fn(), useReduceMotion: () => true,
}));

import { SettingsTab } from "./SettingsTab";
import { handleBack, resetBackStack } from "@/lib/backStack";

afterEach(() => { cleanup(); resetBackStack(); vi.clearAllMocks(); });

const session = {
  user: { id: "me", email: "person@example.com", identities: [{ provider: "email" }, { provider: "azure" }], app_metadata: { provider: "email" } },
} as unknown as Session;

it("shows the suite's sections in order and opens each one's web page inside the app", async () => {
  mocks.open.mockResolvedValue(undefined);
  render(h(SettingsTab, { session, onClose: vi.fn() }));
  const tabs = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
  const order = ["General", "Sign-in and security", "Nodes", "Capture & Audio", "Connected services", "Sync", "Subscription"];
  expect(tabs.filter((label) => order.includes(label!))).toEqual(order);
  expect(screen.getByText("person@example.com")).toBeTruthy();
  for (const [label, tab] of [["Nodes", "nodes"], ["Capture & Audio", "capture"]] as const) {
    fireEvent.click(screen.getByLabelText(label));
    await act(async () => fireEvent.click(screen.getByText("Open on the web")));
    expect(new URL(mocks.open.mock.calls.at(-1)![0]).search).toBe(`?section=settings&tab=${tab}`);
  }
  // The store apps sell nothing: the plan by name, with no way out to buy one.
  fireEvent.click(screen.getByLabelText("Subscription"));
  expect(screen.getByText("Plan")).toBeTruthy();
  expect(screen.queryByText("Open on the web")).toBeNull();
  fireEvent.click(screen.getByLabelText("Connected services"));
  expect(screen.getByText("Kal Voe account")).toBeTruthy();
  expect(screen.getByText("Linked")).toBeTruthy();
  expect(screen.getByText("Not linked")).toBeTruthy();
});

it("reports sync, signs out from a plain button and closes with its X or Android Back", async () => {
  mocks.sync.mockResolvedValue({ outcome: "offline" });
  const close = vi.fn();
  render(h(SettingsTab, { session, onClose: close }));
  fireEvent.click(screen.getByLabelText("Sync"));
  await act(async () => fireEvent.click(screen.getByText("Sync now")));
  await screen.findByText(/Offline. Changes stay on this device/);
  fireEvent.click(screen.getByLabelText("General"));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(mocks.confirmSignOut).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText("Close settings"));
  act(() => { handleBack(); });
  expect(close).toHaveBeenCalledTimes(2);
});

it("keeps account deletion disabled for the wrong email and clears confirmation after cancellation", () => {
  render(h(SettingsTab, { session, onClose: vi.fn() }));
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  open();
  const confirm = () => within(screen.getByRole("dialog")).getByRole<HTMLButtonElement>("button", { name: "Delete account" });
  const field = () => screen.getByLabelText<HTMLInputElement>("Type your email to confirm");
  fireEvent.change(field(), { target: { value: "another@example.com" } });
  expect(confirm().disabled).toBe(true);
  fireEvent.change(field(), { target: { value: " Person@example.com " } });
  expect(confirm().disabled).toBe(false);
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Cancel"));
  open();
  expect(field().value).toBe("");
  expect(confirm().disabled).toBe(true);
});

it("puts Your data first in Account, in the web row's words", () => {
  render(h(SettingsTab, { session, onClose: vi.fn() }));
  expect(screen.getByText("Your data")).toBeTruthy();
  expect(screen.getByText(
    "One ZIP file with your walkthroughs, plans, notes, photos and audio, your Survey documents, your Plot jobs, and account details.",
  )).toBeTruthy();
  const account = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))
    .filter((label) => ["Download my data", "Sign out", "Delete account"].includes(label!));
  expect(account).toEqual(["Download my data", "Sign out", "Delete account"]);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
type Progress = (p: { done: number; total: number }) => void;

it("shows the export's progress on the button, then how it was saved", async () => {
  const run = deferred<{ parts: number; fileCount: number; failures: string[] }>();
  let report: Progress = () => {};
  const exportData = vi.fn((onProgress: Progress) => { report = onProgress; return run.promise; });
  render(h(SettingsTab, { session, onClose: vi.fn(), exportData }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download my data" })));
  // The button is busy (the real Button disables itself) and a second press starts nothing.
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Gathering your data…" })));
  expect(exportData).toHaveBeenCalledOnce();
  act(() => report({ done: 2, total: 5 }));
  expect(screen.getByRole("button", { name: "Downloading files 2 of 5…" })).toBeTruthy();
  await act(async () => run.resolve({ parts: 1, fileCount: 5, failures: [] }));
  expect(screen.getByText("Your data was saved as a ZIP file.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download my data" })).toBeTruthy();
});

it("says how many ZIP files were saved and points to errors.txt", async () => {
  const exportData = vi.fn(async () => ({ parts: 3, fileCount: 9, failures: ["walkthrough-assets/a: HTTP 404"] }));
  render(h(SettingsTab, { session, onClose: vi.fn(), exportData }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download my data" })));
  expect(screen.getByText(
    "Your data was saved as 3 ZIP files. 1 file(s) could not be downloaded; the list is in errors.txt.",
  )).toBeTruthy();
});

it("says nothing when the person backs out of the share sheet or folder picker", async () => {
  const exportData = vi.fn(async () => null);
  render(h(SettingsTab, { session, onClose: vi.fn(), exportData }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download my data" })));
  expect(screen.queryByText(/Your data was saved/)).toBeNull();
  expect(screen.getByRole("button", { name: "Download my data" })).toBeTruthy();
});

it.each([
  "You were signed out. Sign in again, then download your data.",
  "Your data can’t be downloaded from a connected agent. Sign in yourself to download it.",
  "Your data couldn’t be gathered. Try again in a minute.",
  "We couldn’t reach the server. Check your connection and try again.",
])("shows the export's error: %s", async (text) => {
  const exportData = vi.fn(async () => { throw new Error(text); });
  render(h(SettingsTab, { session, onClose: vi.fn(), exportData }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download my data" })));
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download my data" })).toBeTruthy();
});

it("opens accounts.kalvoe.com for the password, passkeys and two-step sign-in, inside the app (KAL-1086)", () => {
  render(h(SettingsTab, { session, onClose: vi.fn() }));
  fireEvent.click(screen.getByLabelText("Sign-in and security"));
  fireEvent.click(screen.getByRole("button", { name: "Change" }));
  expect(new URL(mocks.open.mock.lastCall![0] as string).pathname).toBe("/password");
  expect(screen.getByText("Passkeys and two-step sign-in")).toBeTruthy();
  expect(screen.getByText("Sign in with your face or finger, and ask for a code after your password.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Manage" }));
  const address = new URL(mocks.open.mock.lastCall![0] as string);
  expect(address.origin + address.pathname).toBe("https://accounts.kalvoe.com/security");
  expect(address.href).not.toContain("person");
});

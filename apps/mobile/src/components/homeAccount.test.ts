// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountMenu, HomeHeader, HomeNavContext, buildLabel, buildLine, sectionMenuPlaces } from "./home";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const notice = vi.hoisted(() => vi.fn(async () => undefined));
const updates = vi.hoisted(() => ({ updateId: null as string | null }));
const menus = vi.hoisted(() => ({ exited: null as null | (() => void), back: null as null | (() => void) }));
function block({ children }: { children?: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({
  StyleSheet: {}, View: block, TextInput: () => null,
  Text: ({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) =>
    h("span", { "data-lines": numberOfLines }, children),
  Pressable: ({ children, onPress, accessibilityLabel }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode); onPress: () => void; accessibilityLabel?: string }) =>
    h("button", { onClick: onPress, "aria-label": accessibilityLabel }, typeof children === "function" ? children({ pressed: false }) : children),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "0.2.0" }, nativeBuildVersion: "41" } }));
vi.mock("expo-updates", () => updates);
vi.mock("lucide-react-native", () => ({ Search: () => null, X: () => null }));
vi.mock("./homeIcons", () => ({ HomeIcon: ({ name }: { name: string }) => h("i", { "data-icon": name }) }));
vi.mock("./dialogStore", () => ({ notice }));
vi.mock("@/features/auth/accountActions", () => ({ SIGN_OUT_QUESTION: "Sign out of Walkthru?" }));
vi.mock("./popover", () => ({
  measureAnchor: async () => ({ x: 300, y: 40, width: 28, height: 28 }),
  Popover: ({ visible, children, label, onExited, onBack, onClose }: { visible: boolean; children: ReactNode; label: string; onExited?: () => void; onBack?: () => void; onClose: () => void }) => {
    if (label === "Account menu") {
      menus.exited = onExited ?? null;
      menus.back = onBack ?? onClose;
    }
    return visible ? h("div", { role: "menu", "aria-label": label }, children) : null;
  },
}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, shadows: {}, shadowsFor: () => ({}) }));

const props = {
  name: "Taylor Test", avatar: "TT", userId: "user-1", visible: true, anchor: null, email: "taylor@example.com",
  onClose: vi.fn(), onSettings: vi.fn(), onSignOut: vi.fn(), onArchive: vi.fn(), onConnectedStorage: vi.fn(),
};
afterEach(() => { cleanup(); vi.clearAllMocks(); updates.updateId = null; });

it("shows you once (name and email), then Survey's rows in Survey's order, then the version and build", () => {
  render(h(AccountMenu, props));
  expect(screen.getAllByText("taylor@example.com")).toHaveLength(1);
  expect(screen.getByText("Taylor Test")).toBeTruthy();
  const rows = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
  expect(rows).toEqual(["Archive", "Settings / Account", "Connected Storage", "Help & support", "Sign out"]);
  expect(screen.getByText("Walkthru 0.2.0")).toBeTruthy();
  expect(screen.getByText("Build 41")).toBeTruthy();
  expect(buildLine(null, null)).toEqual(["Walkthru", null]);
});

it("names the build by the update it runs, when it runs one", () => {
  updates.updateId = "1a2b3c4d-0000-0000-0000-000000000000";
  render(h(AccountMenu, props));
  expect(screen.getByText("Build 1a2b3c4")).toBeTruthy();
  expect(buildLabel(null, "walkthrough-1")).toBe("Build walkthrough-1");
  expect(buildLabel(undefined, null)).toBe("Build embedded");
});

it("shows the full current email even when two accounts share initials and a long prefix", () => {
  const first = "long.similar.account.name123@example.com";
  const second = "long.similar.account.name124@example.com";
  const menu = render(h(AccountMenu, { ...props, email: first }));
  expect(screen.getByText(first).hasAttribute("data-lines")).toBe(false);
  menu.rerender(h(AccountMenu, { ...props, email: second }));
  expect(screen.queryByText(first)).toBeNull();
  expect(screen.getByText(second).hasAttribute("data-lines")).toBe(false);
});

it("falls back to the email's name when there is no name, never the address twice", () => {
  render(h(AccountMenu, { ...props, name: "" }));
  expect(screen.getByText("taylor")).toBeTruthy();
  expect(screen.getAllByText("taylor@example.com")).toHaveLength(1);
});

it("asks inside the menu before signing out, and Cancel keeps you signed in", () => {
  render(h(AccountMenu, props));
  fireEvent.click(screen.getByLabelText("Sign out"));
  expect(screen.getByText("Sign out of Walkthru?")).toBeTruthy();
  expect(props.onSignOut).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Cancel"));
  expect(screen.queryByText("Sign out of Walkthru?")).toBeNull();
  fireEvent.click(screen.getByLabelText("Sign out"));
  fireEvent.click(screen.getAllByLabelText("Sign out").at(-1)!);
  expect(props.onClose).toHaveBeenCalled();
  // It signs out once the menu has faded away.
  expect(props.onSignOut).not.toHaveBeenCalled();
  menus.exited?.();
  expect(props.onSignOut).toHaveBeenCalledOnce();
});

it("Back steps out of the sign-out question first, then closes the menu", () => {
  render(h(AccountMenu, props));
  fireEvent.click(screen.getByLabelText("Sign out"));
  expect(screen.getByText("Sign out of Walkthru?")).toBeTruthy();
  act(() => menus.back?.());
  expect(screen.queryByText("Sign out of Walkthru?")).toBeNull();
  expect(props.onClose).not.toHaveBeenCalled();
  act(() => menus.back?.());
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(props.onSignOut).not.toHaveBeenCalled();
});

it("runs a row once the menu has gone, and keeps the old help text under Help & support in the app's dialog", () => {
  render(h(AccountMenu, props));
  fireEvent.click(screen.getByLabelText("Archive"));
  expect(props.onArchive).not.toHaveBeenCalled();
  menus.exited?.();
  expect(props.onArchive).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByLabelText("Help & support"));
  menus.exited?.();
  expect(notice).toHaveBeenCalledWith(expect.objectContaining({
    title: "Help & support", message: expect.stringMatching(/same account.*Pull down on Documents.*pending changes/),
  }));
  expect(props.onSignOut).not.toHaveBeenCalled();
});

it("puts the places in the ☰ title menu, the one you're in left out, and Archive only in the avatar's menu", async () => {
  expect(sectionMenuPlaces("walkthroughs").map(([, , label]) => label)).toEqual(["Projects", "Templates"]);
  expect(sectionMenuPlaces("archive").map(([, , label]) => label)).toEqual(["Documents", "Projects", "Templates"]);
  const go = vi.fn();
  render(h(HomeNavContext.Provider, { value: { place: "projects", go } },
    h(HomeHeader, { title: "Projects", count: "3 projects", avatar: "TT", onAvatar: vi.fn() })));
  expect(screen.getByText("3")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Projects, go to"));
  fireEvent.click(await screen.findByLabelText("Documents"));
  expect(go).toHaveBeenCalledWith("walkthroughs");
  expect(screen.queryByLabelText("Archive")).toBeNull();
});

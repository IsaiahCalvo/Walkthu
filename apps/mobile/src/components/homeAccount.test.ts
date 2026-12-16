// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountMenu, buildLabel } from "./home";
import { handleBack, resetBackStack } from "@/lib/backStack";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const notice = vi.hoisted(() => vi.fn(async () => undefined));
function block({ children }: { children?: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => {
  class Value { setValue() {} interpolate() { return this; } }
  return {
    Animated: { View: block, Value, timing: () => ({ start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }) }) },
    StyleSheet: { absoluteFill: {} }, View: block, TextInput: block,
    Text: ({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) =>
      h("span", { "data-lines": numberOfLines }, children),
    Pressable: ({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel?: string }) =>
      h("button", { onClick: onPress, "aria-label": accessibilityLabel }, typeof children === "function" ? null : children),
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0 }) }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "0.2.0", runtimeVersion: "walkthrough-1" } } }));
vi.mock("expo-updates", () => ({ updateId: "1a2b3c4d-0000-0000-0000-000000000000" }));
vi.mock("lucide-react-native", () => ({ CircleHelp: block, Search: block, X: block }));
vi.mock("./SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("./dialogStore", () => ({ notice }));
vi.mock("@/features/auth/accountActions", () => ({ SIGN_OUT_QUESTION: "Sign out of Walkthru?" }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, shadows: {} }));
vi.mock("@/lib/motion", () => ({
  EASE_IN: {}, EASE_OUT: {}, MENU_SHIFT: 8, PRESS_SCALE: 0.92, enterMs: () => 0, exitMs: () => 0, useReduceMotion: () => true,
}));

const props = {
  name: "Taylor Test", avatar: "TT", userId: "user-1", visible: true,
  onClose: vi.fn(), onSettings: vi.fn(), onSignOut: vi.fn(),
};
afterEach(() => { cleanup(); vi.clearAllMocks(); resetBackStack(); });

it("shows the full current email even when two accounts share initials and a long prefix", () => {
  const first = "long.similar.account.name123@example.com";
  const second = "long.similar.account.name124@example.com";
  const menu = render(h(AccountMenu, { ...props, email: first }));
  expect(screen.getByText(first).hasAttribute("data-lines")).toBe(false);
  menu.rerender(h(AccountMenu, { ...props, email: second }));
  expect(screen.queryByText(first)).toBeNull();
  expect(screen.getByText(second).hasAttribute("data-lines")).toBe(false);
});

it("names the account by the email's first part when it has no name, as Survey", () => {
  render(h(AccountMenu, { ...props, name: "", email: "isaiah.calvo@example.com" }));
  expect(screen.getByText("isaiah.calvo")).toBeTruthy();
});

it("offers refresh guidance in the app's dialog without switching accounts or signing out", () => {
  render(h(AccountMenu, { ...props, email: "" }));
  fireEvent.click(screen.getByText("Missing documents?"));
  expect(notice).toHaveBeenCalledWith(expect.objectContaining({
    title: "Missing documents?", message: expect.stringMatching(/same account.*Pull down on Documents.*pending changes/),
  }));
  expect(props.onSignOut).not.toHaveBeenCalled();
});

it("asks to sign out inside the menu, as Survey's does, and Back steps out of the question first", () => {
  render(h(AccountMenu, { ...props, email: "t@example.com" }));
  fireEvent.click(screen.getByLabelText("Sign out"));
  expect(screen.getByText("Sign out of Walkthru?")).toBeTruthy();
  expect(props.onSignOut).not.toHaveBeenCalled();
  act(() => { handleBack(); });
  expect(screen.queryByText("Sign out of Walkthru?")).toBeNull();
  expect(props.onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Sign out"));
  fireEvent.click(screen.getAllByLabelText("Sign out").at(-1)!);
  expect(props.onClose).toHaveBeenCalled();
  expect(props.onSignOut).toHaveBeenCalledOnce();
});

it("ends on the version and the build it runs", () => {
  render(h(AccountMenu, { ...props, email: "t@example.com" }));
  expect(screen.getByText("Walkthru 0.2.0")).toBeTruthy();
  expect(screen.getByText("Build 1a2b3c4")).toBeTruthy();
  expect(buildLabel(null, "walkthrough-1")).toBe("Build walkthrough-1");
  expect(buildLabel(undefined, null)).toBe("Build embedded");
});

// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountMenu } from "./home";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const alert = vi.hoisted(() => vi.fn());
function block({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({
  Alert: { alert }, StyleSheet: {}, Modal: block, View: block,
  Text: ({ children, numberOfLines }: { children: ReactNode; numberOfLines?: number }) =>
    h("span", { "data-lines": numberOfLines }, children),
  Pressable: ({ children, onPress }: { children: ReactNode; onPress: () => void }) =>
    h("button", { onClick: onPress }, children),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("expo-constants", () => ({ default: {} }));
vi.mock("lucide-react-native", () => ({ CircleHelp: block, LogOut: block, Settings: block }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {} }));

const props = {
  name: "Taylor Test", avatar: "TT", visible: true,
  onClose: vi.fn(), onSettings: vi.fn(), onSignOut: vi.fn(),
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("shows the full current email even when two accounts share initials and a long prefix", () => {
  const first = "long.similar.account.name123@example.com";
  const second = "long.similar.account.name124@example.com";
  const menu = render(h(AccountMenu, { ...props, email: first }));
  expect(screen.getByText("Signed in as")).toBeTruthy();
  expect(screen.getByText(first).hasAttribute("data-lines")).toBe(false);
  menu.rerender(h(AccountMenu, { ...props, email: second }));
  expect(screen.queryByText(first)).toBeNull();
  expect(screen.getByText(second).hasAttribute("data-lines")).toBe(false);
});

it("offers refresh guidance without switching accounts or triggering sign-out", () => {
  render(h(AccountMenu, { ...props, email: "" }));
  expect(screen.getByText(props.name)).toBeTruthy();
  fireEvent.click(screen.getByText("Missing documents?"));
  expect(alert).toHaveBeenCalledWith("Missing documents?", expect.stringMatching(/same account.*Pull down on Documents.*pending changes/));
  expect(props.onClose).not.toHaveBeenCalled();
  expect(props.onSignOut).not.toHaveBeenCalled();
  expect(props.onSettings).not.toHaveBeenCalled();
});

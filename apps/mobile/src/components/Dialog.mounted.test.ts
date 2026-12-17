// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
function box({ children }: { children?: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => {
  class Value { setValue() {} interpolate() { return this; } }
  return {
    AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
    Animated: { View: box, Value, timing: () => ({ start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }) }) },
    Pressable: ({ children, onPress, accessibilityLabel }: { children?: ReactNode; onPress?: () => void; accessibilityLabel?: string }) =>
      h("button", { onClick: onPress, "aria-label": accessibilityLabel }, typeof children === "function" ? null : children),
    StyleSheet: { absoluteFill: {} },
    Text: ({ children }: { children?: ReactNode }) => h("span", {}, children),
    View: box,
  };
});
vi.mock("lucide-react-native", () => ({ X: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, shadows: {}, shadowsFor: () => ({}) }));
vi.mock("@/lib/motion", () => ({ DIALOG_SCALE: 0.98, EASE_IN: {}, EASE_OUT: {}, MOTION_MS: {}, PRESS_SCALE: 0.92, useReduceMotion: () => true }));
vi.mock("@/phoneLayout", () => ({ ICON_STROKE: 1.5, hitPad: () => 8 }));
vi.mock("./ui", () => ({
  Button: ({ label, onPress }: { label: string; onPress: () => void }) => h("button", { onClick: onPress, "aria-label": label }, label),
}));

import { DialogHost } from "./Dialog";
import { createDialogStore } from "./dialogStore";
import { handleBack, resetBackStack } from "@/lib/backStack";

afterEach(() => { cleanup(); resetBackStack(); });

it("asks in the app's own card and answers with the action, then shows the next one", async () => {
  const store = createDialogStore();
  render(h(DialogHost, { store }));
  let answer: Promise<boolean> | undefined;
  act(() => { answer = store.open({ title: "Sign out of Walkthru?", confirmLabel: "Sign out", danger: true }); });
  expect(screen.getByText("Sign out of Walkthru?")).toBeTruthy();
  expect(screen.getAllByLabelText("Cancel")).toHaveLength(2); // the scrim and the button
  let second: Promise<boolean> | undefined;
  act(() => { second = store.open({ title: "Account deleted", cancelLabel: null }); });
  act(() => { fireEvent.click(screen.getByText("Sign out")); });
  await expect(answer).resolves.toBe(true);
  expect(screen.getByText("Account deleted")).toBeTruthy();
  act(() => { fireEvent.click(screen.getByText("OK")); });
  await expect(second).resolves.toBe(true);
  expect(screen.queryByText("Account deleted")).toBeNull();
});

it("cancels on Android Back", async () => {
  const store = createDialogStore();
  render(h(DialogHost, { store }));
  let answer: Promise<boolean> | undefined;
  act(() => { answer = store.open({ title: "Discard?" }); });
  act(() => { expect(handleBack()).toBe(true); });
  await expect(answer).resolves.toBe(false);
});

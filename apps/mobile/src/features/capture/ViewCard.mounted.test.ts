// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
type Props = {
  children?: ReactNode; accessibilityRole?: string; accessibilityLabel?: string;
  accessibilityState?: { checked?: boolean; expanded?: boolean; disabled?: boolean }; onPress?: () => void;
};
// Each React Native piece as a plain element that keeps its role, name and state.
const { node } = vi.hoisted(() => ({
  node: (tag: string) => ({ children, accessibilityRole, accessibilityLabel, accessibilityState, onPress }: Props) =>
    h(tag, {
      role: accessibilityRole, "aria-label": accessibilityLabel, onClick: onPress,
      "aria-checked": accessibilityState?.checked, "aria-expanded": accessibilityState?.expanded,
    }, children),
}));
vi.mock("react-native", () => ({ View: node("div"), Text: node("span"), Pressable: node("button") }));
vi.mock("react-native-svg", () => ({ default: node("svg"), Circle: node("circle"), Path: node("path"), Rect: node("rect") }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: ({ name }: { name: string }) => h("i", { "data-icon": name }) }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("@/appearance", () => ({
  makeStyles: () => () => new Proxy({}, { get: () => ({}) }),
  useTheme: () => ({ colors: new Proxy({}, { get: (_target, name) => String(name) }) }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));

import { ViewCard } from "./ViewCard";

const base = {
  percent: 100, fit: "width" as const, zoom: vi.fn(), chooseFit: vi.fn(), paper: "Plain" as const, choosePaper: vi.fn(),
  hideMarks: false, toggleMarks: vi.fn(),
};
afterEach(cleanup);

const footWords = () => Array.from(screen.getByRole("toolbar").querySelectorAll(":scope > button"))
  .map(button => button.getAttribute("aria-label"));

it("puts Lines, Dark and Hide on the foot, in Survey's order and words", () => {
  render(h(ViewCard, { ...base, thinLines: "off", pickThinLines: vi.fn(), darkPages: false, toggleDarkPages: vi.fn() }));
  expect(footWords()).toEqual(["Thin PDF lines", "Dark pages", "Hide all marks"]);
  // Survey's phone tiles say one short word each (Paper, Lines, Grid, Snap, Dark, Hide).
  expect(screen.getByText("Lines")).toBeTruthy();
  expect(screen.getByText("Dark", { selector: "span" })).toBeTruthy();
  expect(screen.getByText("Hide", { selector: "span" })).toBeTruthy();
});

it("leaves out a look whose feature is off", () => {
  render(h(ViewCard, base));
  expect(footWords()).toEqual(["Hide all marks"]);
});

it("switches Dark pages and shows its state", () => {
  const toggleDarkPages = vi.fn();
  const { rerender } = render(h(ViewCard, { ...base, darkPages: false, toggleDarkPages }));
  const dark = screen.getByRole("switch", { name: "Dark pages" });
  expect(dark.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(dark);
  expect(toggleDarkPages).toHaveBeenCalledOnce();
  rerender(h(ViewCard, { ...base, darkPages: true, toggleDarkPages }));
  expect(screen.getByRole("switch", { name: "Dark pages" }).getAttribute("aria-checked")).toBe("true");
});

it("opens Thin PDF lines' levels under the foot, ticks the one in use and picks another", () => {
  const pickThinLines = vi.fn();
  render(h(ViewCard, { ...base, thinLines: "medium", pickThinLines }));
  const button = screen.getByRole("button", { name: "Thin PDF lines" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("radiogroup", { name: "Line boost" })).toBeNull();
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  const levels = screen.getAllByRole("radio").filter(radio => ["Off", "Thin", "Medium", "Thick"].includes(radio.getAttribute("aria-label") ?? ""));
  expect(levels.map(level => [level.getAttribute("aria-label"), level.getAttribute("aria-checked")])).toEqual([
    ["Off", "false"], ["Thin", "false"], ["Medium", "true"], ["Thick", "false"],
  ]);
  expect(levels[2].querySelector("[data-icon='check']")).toBeTruthy();
  expect(screen.getByText("Makes faint lines easier to see. Only on your screen.")).toBeTruthy();
  fireEvent.click(levels[2]);
  expect(pickThinLines).not.toHaveBeenCalled();
  fireEvent.click(levels[3]);
  expect(pickThinLines).toHaveBeenCalledWith("thick");
  fireEvent.click(button);
  expect(screen.queryByRole("radiogroup", { name: "Line boost" })).toBeNull();
});

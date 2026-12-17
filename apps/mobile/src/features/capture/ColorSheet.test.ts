// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ColorPicker } from "./ColorSheet";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type Handlers = Record<string, (event: unknown, gesture?: unknown) => void>;
const grab = vi.hoisted(() => ({ square: null as null | Handlers, hue: null as null | { onChange: (v: number) => void; onCommit: (v: number) => void },
  view: null as null | ((mode: string) => void), opacity: null as null | ((v: number) => void), tabs: null as null | ((tab: string) => void),
  hex: null as null | { onChangeText: (text: string) => void; onEndEditing: () => void }, opacityMin: null as null | number, percentMin: null as null | number }));
vi.mock("react-native", () => ({
  View: (p: { children?: ReactNode; accessibilityLabel?: string; onLayout?: (e: unknown) => void } & Handlers) => {
    if (p.accessibilityLabel === "Saturation and brightness") {
      grab.square = p;
      p.onLayout?.({ nativeEvent: { layout: { width: 100, height: 100 } } });
    }
    return createElement("div", {}, p.children);
  },
  Pressable: (p: { accessibilityLabel?: string; onPress?: () => void }) => createElement("button", { "aria-label": p.accessibilityLabel, onClick: p.onPress }),
  Text: () => null,
  TextInput: (p: { accessibilityLabel?: string; onChangeText: (text: string) => void; onEndEditing: () => void }) => {
    if (p.accessibilityLabel === "Hex color") grab.hex = p;
    return null;
  },
  PanResponder: { create: (handlers: Handlers) => ({ panHandlers: handlers }) },
}));
vi.mock("react-native-svg", () => ({ default: () => null, Defs: () => null, LinearGradient: () => null, Rect: () => null, Stop: () => null }));
vi.mock("@/components/ui", () => ({ Sheet: () => null, SectionLabel: () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => undefined } }));
vi.mock("./SheetControls", () => ({
  Swatch: (p: { label: string; onPick: () => void }) => createElement("button", { "aria-label": p.label, onClick: p.onPick }),
  SheetSegmented: (p: { label: string; onChange: (v: string) => void }) => {
    if (p.label === "Picker view") grab.view = p.onChange;
    if (p.label === "Color target") grab.tabs = p.onChange;
    return null;
  },
  OpacityRow: (p: { onChange: (v: number) => void; min?: number }) => { grab.opacity = p.onChange; grab.opacityMin = p.min ?? null; return null; },
  SizeField: (p: { label: string; min: number }) => { if (p.label === "Opacity percent") grab.percentMin = p.min; return null; },
}));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, theme: "dark" }) }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("./PlanControls", () => ({
  PlanSlider: (p: { label: string; onChange: (v: number) => void; onCommit: (v: number) => void }) => {
    if (p.label === "Hue") grab.hue = p;
    return null;
  },
}));

const element = document.createElement("div");
const root = createRoot(element);
afterEach(() => flushSync(() => root.render(null)));

// Review 2, item 5: a drag previews in the sheet and writes the colour once.
it("writes the colour once when a drag on the square or the hue strip ends", () => {
  const onColor = vi.fn();
  flushSync(() => root.render(createElement(ColorPicker, { color: "#ff0000", onColor })));
  // Survey's picker opens on the grid; the gradient is the other view.
  expect(grab.square).toBeNull();
  flushSync(() => grab.view!("gradient"));
  flushSync(() => grab.square!.onPanResponderGrant!({ nativeEvent: { locationX: 10, locationY: 10 } }));
  flushSync(() => grab.square!.onPanResponderMove!({}, { dx: 20, dy: 0 }));
  flushSync(() => grab.square!.onPanResponderMove!({}, { dx: 40, dy: 0 }));
  expect(onColor).not.toHaveBeenCalled();
  flushSync(() => grab.square!.onPanResponderRelease!({}));
  expect(onColor).toHaveBeenCalledOnce();
  flushSync(() => grab.hue!.onChange(120));
  flushSync(() => grab.hue!.onChange(200));
  expect(onColor).toHaveBeenCalledOnce();
  flushSync(() => grab.hue!.onCommit(200));
  expect(onColor).toHaveBeenCalledTimes(2);
});

it("picks from Survey's presets and grid, writes opacity once, and offers Fill and Border tabs", () => {
  const onColor = vi.fn(), onOpacity = vi.fn(), select = vi.fn();
  flushSync(() => root.render(createElement(ColorPicker, { color: "#ff0000", opacity: 1, onColor, onOpacity,
    tabs: { active: "stroke", strokeLabel: "Border", select } })));
  element.querySelector<HTMLButtonElement>('[aria-label="#0000ff"]')!.click();
  expect(onColor).toHaveBeenLastCalledWith("#0000ff");
  const cells = element.querySelectorAll('[aria-label^="#"]');
  expect(cells.length).toBe(8 + 72);
  (cells[8 + 13] as HTMLButtonElement).click();
  expect(onColor).toHaveBeenCalledTimes(2);
  flushSync(() => grab.opacity!(0.4));
  expect(onOpacity).toHaveBeenCalledExactlyOnceWith(0.4);
  flushSync(() => grab.tabs!("fill"));
  expect(select).toHaveBeenCalledWith("fill");
});

// Review: typing a hex sent it on the sixth character and again when typing ended.
it("sends a typed hex once, and a short form once when typing ends", () => {
  const onColor = vi.fn();
  flushSync(() => root.render(createElement(ColorPicker, { color: "#ff0000", onColor })));
  flushSync(() => grab.hex!.onChangeText("00ff0"));
  expect(onColor).not.toHaveBeenCalled();
  flushSync(() => grab.hex!.onChangeText("00ff00"));
  flushSync(() => grab.hex!.onEndEditing());
  expect(onColor.mock.calls).toEqual([["#00ff00"]]);
  flushSync(() => grab.hex!.onChangeText("abc"));
  flushSync(() => grab.hex!.onEndEditing());
  flushSync(() => grab.hex!.onEndEditing());
  expect(onColor.mock.calls).toEqual([["#00ff00"], ["#aabbcc"]]);
  // The colour it already shows is not sent again.
  flushSync(() => grab.hex!.onChangeText("aabbcc"));
  expect(onColor).toHaveBeenCalledTimes(2);
});

it("lets a fill go to 0% opacity, while a line stops at 5%", () => {
  flushSync(() => root.render(createElement(ColorPicker, { color: "#ff0000", opacity: 0.4, onColor: vi.fn(), onOpacity: vi.fn() })));
  expect([grab.opacityMin, grab.percentMin]).toEqual([0.05, 5]);
  flushSync(() => root.render(createElement(ColorPicker, { color: "#ff0000", opacity: 0.4, onColor: vi.fn(), onOpacity: vi.fn(), opacityMin: 0, allowNone: true })));
  expect([grab.opacityMin, grab.percentMin]).toEqual([0, 0]);
});

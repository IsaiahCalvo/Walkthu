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
const grab = vi.hoisted(() => ({ square: null as null | Handlers, hue: null as null | { onChange: (v: number) => void; onCommit: (v: number) => void } }));
vi.mock("react-native", () => ({
  View: (p: { children?: ReactNode; accessibilityLabel?: string; onLayout?: (e: unknown) => void } & Handlers) => {
    if (p.accessibilityLabel === "Saturation and brightness") {
      grab.square = p;
      p.onLayout?.({ nativeEvent: { layout: { width: 100, height: 100 } } });
    }
    return createElement("div", {}, p.children);
  },
  Pressable: () => null, Text: () => null, TextInput: () => null,
  PanResponder: { create: (handlers: Handlers) => ({ panHandlers: handlers }) },
}));
vi.mock("react-native-svg", () => ({ default: () => null, Defs: () => null, LinearGradient: () => null, Rect: () => null, Stop: () => null }));
vi.mock("@/components/ui", () => ({ Sheet: () => null, SectionLabel: () => null }));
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

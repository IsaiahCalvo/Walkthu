// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const rn = vi.hoisted(() => ({ pans: [] as Array<Record<string, (...args: never[]) => unknown>>, springs: 0 }));
function box({ children }: { children?: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => {
  class Value {
    setValue() {}
    stopAnimation() {}
    interpolate() { return this; }
  }
  const run = { start: (done?: (result: { finished: boolean }) => void) => done?.({ finished: true }), stop() {} };
  return {
    AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
    Animated: {
      View: box, Value,
      add: () => ({}), multiply: () => ({}), subtract: () => ({}),
      timing: () => run, parallel: () => run,
      spring: () => { rn.springs += 1; return run; },
    },
    Dimensions: { get: () => ({ height: 800 }) },
    Easing: { bezier: () => ({}) },
    Keyboard: { metrics: () => undefined, isVisible: () => false, addListener: () => ({ remove() {} }) },
    LayoutAnimation: { configureNext: vi.fn(), Types: {} },
    Modal: box,
    PanResponder: { create: (config: Record<string, (...args: never[]) => unknown>) => { rn.pans.push(config); return { panHandlers: {} }; } },
    Platform: { OS: "android" },
    Pressable: ({ children, onPress, accessibilityLabel }: { children?: ReactNode; onPress?: () => void; accessibilityLabel?: string }) =>
      h("button", { onClick: onPress, "aria-label": accessibilityLabel }, typeof children === "function" ? null : children),
    ScrollView: box,
    StyleSheet: { absoluteFill: {}, hairlineWidth: 1 },
    Text: ({ children }: { children?: ReactNode }) => h("span", {}, children),
    TextInput: box,
    View: box,
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 34 }) }));
vi.mock("lucide-react-native", () => ({ X: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, radius: 6 }));
vi.mock("@/lib/motion", () => ({ EASE_OUT: {}, MOTION_MS: { dialog: 150 }, PRESS_SCALE: 0.92, useReduceMotion: () => false }));

import { Sheet } from "./ui";
import { handleBack, resetBackStack } from "@/lib/backStack";

beforeEach(() => {
  rn.pans.length = 0;
  rn.springs = 0;
});
afterEach(() => {
  cleanup();
  resetBackStack();
  vi.useRealTimers();
});

const gesture = (dy: number, vy = 0) => [{} as never, { dx: 0, dy, vx: 0, vy } as never] as const;

it("closes on a pull past 82pt or a fast flick, and springs back from a short pull", () => {
  const onClose = vi.fn();
  render(h(Sheet, { visible: true, title: "Nodes", onClose, children: h("span", {}, "rows") }));
  const head = rn.pans[0]!;
  expect(head.onMoveShouldSetPanResponderCapture!(...gesture(4))).toBe(false);
  expect(head.onMoveShouldSetPanResponderCapture!(...gesture(12))).toBe(true);
  head.onPanResponderRelease!(...gesture(40, 0.1));
  expect(onClose).not.toHaveBeenCalled();
  expect(rn.springs).toBe(1);
  head.onPanResponderRelease!(...gesture(90, 0.1));
  expect(onClose).toHaveBeenCalledTimes(1);
  head.onPanResponderRelease!(...gesture(20, 0.9));
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("lets the body take the pull only from a list at its top", () => {
  render(h(Sheet, { visible: true, title: "Nodes", onClose: vi.fn(), children: h("span", {}, "rows") }));
  const body = rn.pans[1]!;
  expect(body.onMoveShouldSetPanResponderCapture!(...gesture(12))).toBe(true);
  expect(body.onMoveShouldSetPanResponderCapture!(...gesture(-12))).toBe(false);
});

it("springs back when the caller keeps the sheet after a pull asked it to close", () => {
  vi.useFakeTimers();
  render(h(Sheet, { visible: true, title: "Notes", onClose: vi.fn(), children: h("span", {}, "draft") }));
  rn.pans[0]!.onPanResponderRelease!(...gesture(120, 0));
  expect(rn.springs).toBe(0);
  act(() => { vi.advanceTimersByTime(300); });
  expect(rn.springs).toBe(1);
});

it("is closed by Android Back while it is the newest layer, and by its X when it has no Done", () => {
  const onClose = vi.fn();
  const view = render(h(Sheet, { visible: true, title: "Markup", onClose, hideDone: true, children: h("span", {}, "body") }));
  expect(screen.queryByLabelText("Done")).toBeNull();
  const closes = screen.getAllByLabelText("Close");
  fireEvent.click(closes[closes.length - 1]!);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(handleBack()).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(2);
  view.rerender(h(Sheet, { visible: false, title: "Markup", onClose, hideDone: true, children: h("span", {}, "body") }));
  expect(handleBack()).toBe(false);
});

it("keeps the old API: Done and no X by default", () => {
  const onDone = vi.fn();
  render(h(Sheet, { visible: true, title: "Category", onClose: vi.fn(), onDone, children: h("span", {}, "chips") }));
  fireEvent.click(screen.getByLabelText("Done"));
  expect(onDone).toHaveBeenCalled();
  // Only the scrim's Close, no X in the head.
  expect(screen.getAllByLabelText("Close")).toHaveLength(1);
});

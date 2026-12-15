// @vitest-environment jsdom
import { createElement, createRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LocalNode } from "@/storage/localDatabase";
import { PlanView, type PlanZoomControls } from "./PlanView";
import { makeStroke, markPoint, type PlanMark } from "./marks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type PagePress = {
  onPress: (event: { nativeEvent: { locationX: number; locationY: number } }) => void;
};
type Contact = { changedTouches: { id: number; x: number; y: number }[] };
type Ink = { onTouchesDown: (event: Contact) => void; onTouchesUp: (event: Contact) => void; onTouchesMove: (event: Contact) => void };
type Gesture = { onTouchesDown: (event: { numberOfTouches: number }) => void; onActivate: (event: { x: number; y: number }) => void; minPointers?: number };
const host = vi.hoisted(() => ({
  layout: (_event: { nativeEvent: { layout: { width: number; height: number } } }) => {},
  press: {} as PagePress, ink: {} as Ink, twoPan: {} as Gesture, pan: {} as Gesture, pinch: {} as Gesture,
}));
vi.mock("react-native", () => ({
  View: (props: { onLayout?: typeof host.layout; children: ReactNode }) => {
    if (props.onLayout) host.layout = props.onLayout;
    return props.children;
  },
  Pressable: (props: PagePress & { children: ReactNode }) => { host.press = props; return props.children; },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { absoluteFill: {} }, ActivityIndicator: () => null, Text: () => null,
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: (config: Gesture) => { if (!config.minPointers) host.pan = config; else host.twoPan = config; },
  PointerType: { STYLUS: 1, MOUSE: 2 },
  usePinchGesture: (config: Gesture) => { host.pinch = config; },
  useManualGesture: (config: Ink) => { host.ink = config; },
  useSimultaneousGestures: () => ({}),
}));
vi.mock("react-native-reanimated", async () => {
  const { useRef } = await import("react");
  return {
    default: { View: ({ children }: { children: ReactNode }) => children },
    useSharedValue(initial: unknown) {
      return useRef({ value: initial, get() { return this.value; }, set(value: unknown) { this.value = value; } }).current;
    },
    cancelAnimation: vi.fn(),
    useAnimatedProps: (get: () => object) => get(),
    useAnimatedStyle: (get: () => object) => get(), withTiming: (value: unknown) => value,
  };
});
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: () => void) => fn() }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({}));
vi.mock("@/lib/planImage", () => ({}));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("./CategoryChips", () => ({ nodeTypeColor: () => "#aaa" }));
vi.mock("./PlanRaster", () => ({ PlanRaster: () => null }));
vi.mock("./PlanMarks", () => ({ PlanMarks: () => null }));
vi.mock("./PlanPaper", () => ({ PlanPaper: () => null }));

const mark: PlanMark = {
  id: "line", walkthrough_id: "walk", floor_id: "floor", page_index: 0, version: 3, deleted_at: null,
  stroke: makeStroke("line", [markPoint(0, 0), markPoint(1, 1)]),
};
const editor = vi.hoisted(() => vi.fn());
vi.mock("./MarkAdjustment", () => ({
  MarkAdjustment: (props: unknown) => { editor(props); return null; },
}));

const pick = vi.fn(), select = vi.fn(), page = vi.fn();
const zoom = createRef<PlanZoomControls>();
let root: Root;
function mount(changes: Partial<Parameters<typeof PlanView>[0]> = {}) {
  flushSync(() => root.render(createElement(PlanView, {
    zoomControls: zoom, floorId: "floor", pageIndex: 0, nodes: [], nodeTypes: [], selectedNodeId: null,
    sheet: { pageIndex: 0, blank: true, aspect: 2, rotation: 90 }, marks: [mark],
    onTapPage: page, onTapNode: vi.fn(), onMoveNode: vi.fn(), pickMark: pick, onSelectMark: select,
    ...changes,
  })));
  flushSync(() => host.layout({ nativeEvent: { layout: { width: 224, height: 424 } } }));
}
function tap(x = 100, y = 50) {
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.press.onPress({ nativeEvent: { locationX: x, locationY: y } });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  root = createRoot(document.createElement("div"));
  pick.mockReturnValue(mark);
  mount();
});
afterEach(() => { root.unmount(); vi.useRealTimers(); });

it("uses local unrotated page coordinates and scaled dimensions at 4×", () => {
  zoom.current!.apply(400);
  tap();
  expect(pick).toHaveBeenCalledWith({ xPct: 0.25, yPct: 0.25 }, 1600, 800, 4);

  expect(select.mock.calls).toEqual([[mark]]);
  expect(page).not.toHaveBeenCalled();
});

it.each(["pan", "pinch", "twoPan", "second finger"] as const)(
  "suppresses a press released after %s, then accepts the next tap", mode => {
    mount({ panOnly: true });
    host.pinch.onTouchesDown({ numberOfTouches: 1 });
    if (mode === "second finger") host.pinch.onTouchesDown({ numberOfTouches: 2 });
    else host[mode].onActivate({ x: 120, y: 200 });
    host.press.onPress({ nativeEvent: { locationX: 100, locationY: 50 } });
    expect(select).not.toHaveBeenCalled();
    expect(page).not.toHaveBeenCalled();
    tap();
    expect(select).toHaveBeenCalledWith(mark);
  },
);

it("keeps zoom when the selection toolbar changes the viewport", () => {
  zoom.current!.apply(300);
  flushSync(() => host.layout({ nativeEvent: { layout: { width: 224, height: 380 } } }));
  expect(zoom.current!.percent()).toBe(300);
});

it("leaves blank double taps at the current zoom", () => {
  pick.mockReturnValue(null);
  zoom.current!.apply(200);
  tap();
  tap();
  expect(page).toHaveBeenCalledTimes(2);
  expect(zoom.current!.percent()).toBe(200);
});

it.each(["Box", "Lasso"] as const)("opens one mark on a quick %s tap but respects an existing batch", tool => {
  const choose = vi.fn();
  const batch = { tool, choose, busy: false, selected: [], removing: false };
  const contact = (x: number) => ({ changedTouches: [{ id: 1, x, y: 212 }] });
  mount({ batch });
  flushSync(() => {
    host.ink.onTouchesDown(contact(112));
    host.ink.onTouchesUp(contact(115));
  });
  expect(select).toHaveBeenCalledWith(mark);
  expect(choose).not.toHaveBeenCalled();
  flushSync(() => {
    host.ink.onTouchesDown(contact(112));
    host.ink.onTouchesMove(contact(160));
    host.ink.onTouchesUp(contact(112));
  });
  expect(choose).toHaveBeenCalledOnce();
  mount({ batch: { ...batch, selected: [mark] } });
  flushSync(() => {
    host.ink.onTouchesDown(contact(112));
    host.ink.onTouchesUp(contact(112));
  });
  expect(select).toHaveBeenCalledOnce();
  expect(choose).toHaveBeenLastCalledWith([mark]);
});

it("opens the nearest node above a mark through the Box overlay", () => {
  const onTapNode = vi.fn();
  const nodes = [{ id: "near", x: 50, y: 50 }, { id: "far", x: 52, y: 50 }] as LocalNode[];
  mount({ nodes, onTapNode, batch: { tool: "Box", removing: false, busy: false, selected: [], choose: vi.fn() } });
  const event = { changedTouches: [{ id: 1, x: 112, y: 212 }] };
  flushSync(() => {
    host.ink.onTouchesDown(event);
    host.ink.onTouchesUp(event);
  });
  expect(onTapNode).toHaveBeenCalledWith(nodes[0]);
  expect(select).not.toHaveBeenCalled();
});

it("sends blank presses and node placement immediately and ignores drawing presses", () => {
  pick.mockReturnValueOnce(null);
  tap();
  expect(page).toHaveBeenCalledWith(0.25, 0.25);
  mount({ placingPins: true });
  tap(200, 100);
  expect(page).toHaveBeenLastCalledWith(0.5, 0.5);
  mount({ drawTool: "highlighter" });
  tap();
  vi.advanceTimersByTime(1000);
  expect(pick).toHaveBeenCalledTimes(1);
  expect(page).toHaveBeenCalledTimes(2);
  expect(select).not.toHaveBeenCalled();
});

it("signals a changed adjustment preview and clears the guard on gesture cancellation", () => {
  const onChange = vi.fn();
  mount({ adjustment: { mark, onChange, save: vi.fn(), close: vi.fn() } });
  const current = () => editor.mock.calls.at(-1)![0];
  const moved = makeStroke("line", [markPoint(0.1, 0.1), markPoint(0.9, 0.9)]);
  flushSync(() => current().preview(moved));
  expect(current().changed).toBe(true);
  expect(current().stroke).toBe(moved);
  flushSync(() => current().preview(mark.stroke));
  expect(current().changed).toBe(false);
  expect(onChange.mock.calls).toEqual([[true], [false]]);
});

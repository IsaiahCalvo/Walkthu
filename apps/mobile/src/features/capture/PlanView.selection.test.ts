// @vitest-environment jsdom
import { createElement, createRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlanView, type PlanZoomControls } from "./PlanView";
import { makeStroke, markPoint, type PlanMark } from "./marks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type PagePress = {
  onTouchStart: () => void;
  onPress: (event: { nativeEvent: { locationX: number; locationY: number } }) => void;
};
type Gesture = { onActivate: (event: { x: number; y: number }) => void; minPointers?: number };
const host = vi.hoisted(() => ({
  layout: (_event: { nativeEvent: { layout: { width: number; height: number } } }) => {},
  press: {} as PagePress, double: {} as Gesture, pan: {} as Gesture, pinch: {} as Gesture,
}));
vi.mock("react-native", () => ({
  View: (props: { onLayout?: typeof host.layout; children: ReactNode }) => {
    if (props.onLayout) host.layout = props.onLayout;
    return props.children;
  },
  Pressable: (props: PagePress & { children: ReactNode }) => { host.press = props; return props.children; },
  StyleSheet: { absoluteFill: {} }, ActivityIndicator: () => null, Text: () => null,
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: (config: Gesture) => { if (!config.minPointers) host.pan = config; },
  useTapGesture: (config: Gesture) => { host.double = config; },
  usePinchGesture: (config: Gesture) => { host.pinch = config; },
  useManualGesture: () => ({}),
  useSimultaneousGestures: () => ({}),
}));
vi.mock("react-native-reanimated", async () => {
  const { useRef } = await import("react");
  return {
    default: { View: ({ children }: { children: ReactNode }) => children },
    useSharedValue(initial: unknown) {
      return useRef({ value: initial, get() { return this.value; }, set(value: unknown) { this.value = value; } }).current;
    },
    useAnimatedStyle: (get: () => object) => get(), withTiming: (value: unknown) => value,
  };
});
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: () => void) => fn() }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({}));
vi.mock("@/lib/planImage", () => ({}));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("./CategoryChips", () => ({}));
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
  host.press.onTouchStart();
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
  expect(select).not.toHaveBeenCalled();
  vi.advanceTimersByTime(501);
  expect(select.mock.calls).toEqual([[mark]]);
  expect(page).not.toHaveBeenCalled();
});

it.each(["double", "pan", "pinch", "page", "draw", "node", "menu"] as const)(
  "drops selection when interrupted by %s", mode => {
    tap();
    if (mode === "double") tap();
    if (mode === "double" || mode === "pan" || mode === "pinch") {
      host[mode].onActivate({ x: 120, y: 200 });
    } else if (mode === "page") mount({ pageIndex: 1 });
    else if (mode === "draw") mount({ drawTool: "pen" });
    else if (mode === "node") mount({ placingPins: true });
    else mount({ onSelectMark: undefined });
    vi.advanceTimersByTime(1000);
    expect(select).not.toHaveBeenCalled();
    if (mode === "double") expect(zoom.current!.percent()).toBe(200);
  },
);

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

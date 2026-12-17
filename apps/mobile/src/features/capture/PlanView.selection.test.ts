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
  onLongPress: (event: { nativeEvent: { locationX: number; locationY: number } }) => void;
};
type Contact = { changedTouches: { id: number; x: number; y: number }[] };
type Ink = { onTouchesDown: (event: Contact) => void; onTouchesUp: (event: Contact) => void; onTouchesMove: (event: Contact) => void };
type MotionFrame = { x: number; y: number; scale: number };
type Animation = {
  current: MotionFrame; reduceMotion: boolean;
  onStart: (animation: Animation, current: MotionFrame, time: number) => void;
  onFrame: (animation: Animation, time: number) => boolean;
};
type Gesture = {
  onUpdate: (event: { translationX: number; translationY: number; numberOfPointers: number }) => void;
  onDeactivate: (event: { velocityX: number; velocityY: number; canceled: boolean }) => void;
  onTouchesDown: (event: { numberOfTouches: number }) => void; onActivate: (event: { x: number; y: number }) => void; minPointers?: number };
const host = vi.hoisted(() => ({
  reduced: false,
  release: vi.fn(),
  ring: vi.fn(),
  size: vi.fn(),
  raster: vi.fn(),
  layout: (_event: { nativeEvent: { layout: { width: number; height: number } } }) => {},
  press: {} as PagePress, ink: {} as Ink, twoPan: {} as Gesture, pan: {} as Gesture, pinch: {} as Gesture,
}));
vi.mock("react-native", () => ({
  View: (props: { onLayout?: typeof host.layout; children: ReactNode }) => {
    if (props.onLayout) host.layout = props.onLayout;
    return props.children;
  },
  Pressable: (props: PagePress & { children: ReactNode }) => { host.press = props; return props.children; },
  Image: { getSize: host.size },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { absoluteFill: {} }, useWindowDimensions: () => ({ width: 390, height: 844 }), ActivityIndicator: () => null, Text: () => null,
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
    default: { View: ({ children, style }: { children: ReactNode; style?: { borderRadius?: number }[] }) => {
      if (style?.[0]?.borderRadius) host.ring(style);
      return children;
    } },
    useSharedValue(initial: unknown) {
      return useRef({ value: initial, get() { return this.value; }, set(value: unknown) { this.value = value; } }).current;
    },
    cancelAnimation: vi.fn(),
    useAnimatedReaction: vi.fn(),
    defineAnimation(_initial: unknown, factory: () => Animation) {
      const animation = factory();
      animation.reduceMotion = host.reduced;
      animation.onStart(animation, animation.current, 0);
      for (const time of [0, 100, 3000]) {
        const done = animation.onFrame(animation, time);
        host.release(animation.current);
        if (done) break;
      }
      return animation.current;
    },
    useAnimatedProps: (get: () => object) => get(),
    useAnimatedStyle: (get: () => object) => get, withTiming: (value: unknown) => value,
  };
});
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({}));
vi.mock("@/lib/planImage", () => ({}));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("./CategoryChips", () => ({ nodeTypeColor: () => "#aaa", nodeTypeLook: (nodeType: { name: string }) => ({ name: nodeType.name }) }));
vi.mock("../templates/useIconUrls", () => ({ useIconUrls: () => ({}) }));
vi.mock("../templates/NodePin", () => ({ NodePin: () => null }));
vi.mock("./PlanRaster", () => ({ PlanRaster: (props: unknown) => { host.raster(props); return null; } }));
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
  host.reduced = false;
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

it.each([false, true])("springs back after cancellation and respects reduced motion (%s)", reduced => {
  host.reduced = reduced;
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.pan.onActivate({ x: 112, y: 212 });
  host.pan.onUpdate({ numberOfPointers: 1, translationX: 20, translationY: 100 });
  host.pan.onDeactivate({ canceled: true, velocityX: 800, velocityY: 1200 });
  const frames = host.release.mock.calls.map(call => call[0]);
  expect(frames.at(-1)).toEqual({ x: 12, y: 12, scale: 1 });
  if (reduced) expect(frames).toHaveLength(1);
  else {
    expect(frames[0].y).toBeGreaterThan(frames[1].y);
    expect(frames[1].y).toBeGreaterThan(12);
    expect(frames[0].x).toBe(12);
  }
});

it("keeps the previous picture and zoom during a same-source refresh, but resets for a new source", async () => {
  const sheet = { pageIndex: 0, sourcePageIndex: 4 };
  mount({ sheet, editedPreview: "old" });
  await Promise.resolve();
  flushSync(() => host.size.mock.calls.at(-1)![1](600, 1200));
  zoom.current!.apply(300);
  mount({ sheet, editedPreview: "new", revision: 1 });
  await Promise.resolve();
  expect(host.raster.mock.calls.at(-1)![0].uri).toBe("old");
  expect(zoom.current!.percent()).toBe(300);
  flushSync(() => host.size.mock.calls.at(-1)![1](1200, 2400));
  expect(host.raster.mock.calls.at(-1)![0].uri).toBe("new");
  expect(zoom.current!.percent()).toBe(300);
  mount({ sheet, editedPreview: "unreadable", revision: 2 });
  await Promise.resolve();
  flushSync(() => host.size.mock.calls.at(-1)![2]());
  expect(host.raster.mock.calls.at(-1)![0].uri).toBe("new");
  expect(zoom.current!.percent()).toBe(300);
  mount({ sheet: { ...sheet, sourcePageIndex: 5 }, editedPreview: "other" });
  await Promise.resolve();
  flushSync(() => host.size.mock.calls.at(-1)![1](600, 1200));
  expect(zoom.current!.percent()).toBe(100);
});

it.each([.5, 10, 50] as const)("tracks eraser radius %s in screen points at 4× and hides it on lift", eraserRadius => {
  mount({ drawTool: "eraser", eraserRadius });
  zoom.current!.apply(400);
  const [geometry, animated] = host.ring.mock.calls.at(-1)![0];
  expect(geometry.width).toBe(eraserRadius * 2);
  expect(geometry.height).toBe(eraserRadius * 2);
  const contact = (x: number) => ({ changedTouches: [{ id: 1, x, y: 212 }] });
  flushSync(() => host.ink.onTouchesDown(contact(112)));
  expect(animated()).toEqual({ opacity: 1, transform: [{ translateX: 112 - eraserRadius }, { translateY: 212 - eraserRadius }] });
  flushSync(() => host.ink.onTouchesMove(contact(132)));
  expect(animated().transform[0].translateX).toBe(132 - eraserRadius);
  flushSync(() => host.ink.onTouchesUp(contact(136)));
  expect(animated().opacity).toBe(0);
});

it("opens a mark's menu on a hold (Survey's L1), never after a pan", () => {
  const hold = vi.fn();
  mount({ onLongPressMark: hold });
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.press.onLongPress({ nativeEvent: { locationX: 100, locationY: 50 } });
  expect(hold).toHaveBeenCalledWith(mark);
  hold.mockClear();
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.pan.onActivate({ x: 120, y: 200 });
  host.press.onLongPress({ nativeEvent: { locationX: 100, locationY: 50 } });
  expect(hold).not.toHaveBeenCalled();
});

// Survey's phone pages scroll Down: past a page's edge the next one comes (pageSwipe.ts).
function drag(dy: number, velocityY = 0) {
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.pan.onActivate({ x: 112, y: 212 });
  for (const step of [0.25, 0.5, 0.75, 1]) host.pan.onUpdate({ translationX: 0, translationY: dy * step, numberOfPointers: 1 });
  host.pan.onDeactivate({ velocityX: 0, velocityY, canceled: false });
}
const both = { previous: true, next: true };

it("turns the page on a drag past the bottom or top edge and leaves the old page where it was let go", () => {
  const onSwipePage = vi.fn(() => true);
  mount({ onSwipePage, swipePages: both });
  drag(-300);
  expect(onSwipePage.mock.calls).toEqual([[1]]);
  expect(host.release).not.toHaveBeenCalled();
  // The page you come to starts at fit (PageGlide keeps the old one only for its glide).
  root.unmount();
  root = createRoot(document.createElement("div"));
  mount({ onSwipePage, swipePages: both });
  drag(300);
  expect(onSwipePage.mock.calls).toEqual([[1], [-1]]);
});

it("settles back on a short slow drag, past the last page, or when the screen does not move", () => {
  const onSwipePage = vi.fn(() => false);
  mount({ onSwipePage, swipePages: { previous: true, next: false } });
  drag(-30);
  expect(onSwipePage).not.toHaveBeenCalled();
  drag(-300);
  expect(onSwipePage).not.toHaveBeenCalled();
  expect(host.release).toHaveBeenCalled();
  host.release.mockClear();
  drag(300);
  expect(onSwipePage.mock.calls).toEqual([[-1]]);
  // The screen said no: the page springs back to fit.
  expect(host.release).toHaveBeenLastCalledWith(expect.objectContaining({ scale: 1, y: 12 }));
});

it("turns on a flick from the edge", () => {
  const onSwipePage = vi.fn(() => true);
  mount({ onSwipePage, swipePages: both });
  drag(-40, -1500);
  expect(onSwipePage.mock.calls).toEqual([[1]]);
});

it.each([
  ["a drawing tool", { drawTool: "highlighter" as const, penOnly: true }],
  ["Box", { batch: { tool: "Box" as const, choose: vi.fn(), busy: false, selected: [], removing: false } }],
])("never turns the page while %s is armed", (_name, armed) => {
  const onSwipePage = vi.fn(() => true);
  mount({ onSwipePage, swipePages: both, ...armed });
  drag(-300, -3000);
  expect(onSwipePage).not.toHaveBeenCalled();
});

it("never turns the page after a pinch or a sideways drag of a zoomed page", () => {
  const onSwipePage = vi.fn(() => true);
  mount({ onSwipePage, swipePages: both });
  host.pinch.onTouchesDown({ numberOfTouches: 2 });
  host.pan.onActivate({ x: 112, y: 212 });
  host.pan.onDeactivate({ velocityX: 0, velocityY: -3000, canceled: false });
  expect(onSwipePage).not.toHaveBeenCalled();
  zoom.current!.apply(400);
  host.pinch.onTouchesDown({ numberOfTouches: 1 });
  host.pan.onActivate({ x: 112, y: 212 });
  for (let i = 1; i <= 6; i++) host.pan.onUpdate({ translationX: -40 * i, translationY: 0, numberOfPointers: 1 });
  host.pan.onDeactivate({ velocityX: -2000, velocityY: 0, canceled: false });
  expect(onSwipePage).not.toHaveBeenCalled();
});

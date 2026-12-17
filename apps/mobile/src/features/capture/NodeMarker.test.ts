// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlanPaper } from "./PlanPaper";
import { NodeMarker } from "./PlanView";
import type { LocalNode } from "@/storage/localDatabase";
import type { NodeLook } from "@/lib/templateAppearance";

// Use the same React as the DOM test renderer, as in captureMediaLifecycle.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type Grip = {
  children?: ReactNode;
  animatedProps: { hitSlop: number };
  style: Record<string, number>[];
  onLayout: (event: { nativeEvent: { layout: { width: number } } }) => void;
  onPanResponderStart: (event: null, state: { numberActiveTouches: number }) => void;
  onPanResponderGrant: () => void;
  onPanResponderMove: (event: null, travel: { dx: number; dy: number }) => void;
  onPanResponderRelease: Grip["onPanResponderMove"];
  onPanResponderTerminate: () => void;
};
const native = vi.hoisted(() => ({ dot: {} as Grip, tag: {} as Grip, left: 0, top: 0, pin: null as string | null }));
vi.mock("react-native-svg", () => ({ default: "svg", Path: "path" }));
vi.mock("./MarkAdjustment", () => ({ MarkAdjustment: () => null }));
vi.mock("react-native", () => ({
  StyleSheet: { absoluteFill: {} }, useWindowDimensions: () => ({ width: 390, height: 844 }),
  View: ({ children, style }: Grip) => {
    // The node's wrap is the View placed with left and top.
    if (Array.isArray(style) && style[1] && "left" in style[1]) {
      native.left = style[1].left;
      native.top = style[1].top;
    }
    return children;
  },
  Text: () => null,
  PanResponder: { create: (panHandlers: unknown) => ({ panHandlers }) },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: (props: Grip) => { native[props.children ? "tag" : "dot"] = props; return null; } },
  useAnimatedProps: (get: () => unknown) => get(),
}));
vi.mock("react-native-gesture-handler", () => ({}));
vi.mock("react-native-worklets", () => ({}));
vi.mock("@/lib/planImage", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: (styles: (theme: object) => object) => () => styles({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("@/components/ui", () => ({}));
vi.mock("./CategoryChips", () => ({}));
vi.mock("../templates/useIconUrls", () => ({ useIconUrls: () => ({}) }));
vi.mock("../templates/NodePin", () => ({ NodePin: ({ look }: { look: { name: string } }) => { native.pin = look.name; return null; } }));
vi.mock("./PlanRaster", () => ({ PlanRaster: () => null }));
vi.mock("./PlanMarks", () => ({}));

let root: Root;
const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(3).filter(Boolean));
beforeEach(() => { root = createRoot(document.createElement("div")); });
afterEach(() => { flushSync(() => root.unmount()); });

function mount(scale: number, x = 50, rotation = 0, panOnly = false, look: NodeLook | null = null) {
  const node = { title: "Drill room", x, y: 50 } as LocalNode;
  const onMove = vi.fn(), onTap = vi.fn(), onDragging = vi.fn();
  flushSync(() => root.render(createElement(NodeMarker, {
    node, rotation, page: { width: 200, height: 100 }, ring: "#f00", selected: false, look,
    zoom: { value: { scale } }, panOnly, onDragging, onMove, onTap,
  })));
  flushSync(() => native.tag.onLayout({ nativeEvent: { layout: { width: 56 } } }));
  return { node, onTap, onMove, onDragging };
}

it.each([1, 2, 5])("at %sx the dot scales with the page, and the finger padding and drag distance stay in screen points", (scale) => {
  const { onMove } = mount(scale);
  expect(native.dot.style[0].width).toBe(22);
  for (const grip of [native.dot, native.tag]) expect(grip.animatedProps.hitSlop * scale).toBeCloseTo(11);
  flushSync(() => native.dot.onPanResponderGrant());
  flushSync(() => native.dot.onPanResponderMove(null, { dx: 30, dy: 10 }));
  expect((native.left + 50 - 100) * scale).toBeCloseTo(30);
  expect((native.top + 11 - 50) * scale).toBeCloseTo(10);
  flushSync(() => native.dot.onPanResponderRelease(null, { dx: 40, dy: 20 }));
  expect(onMove.mock.calls[0][0]).toBeCloseTo((native.left + 50) / 200);
  expect(onMove.mock.calls[0][1]).toBeCloseTo((native.top + 11) / 100);
  expect((native.left + 50 - 100) * scale).toBeCloseTo(40);
});

it("shifts the label grip with the text, clamps previews and cancels without moving the node", () => {
  const { onTap, onMove, node } = mount(5, 2);
  expect(native.tag.style[1].left).toBe(24);
  flushSync(() => native.tag.onPanResponderGrant());
  flushSync(() => native.tag.onPanResponderMove(null, { dx: -80, dy: 400 }));
  expect(native.left + 50).toBe(0);
  expect(native.top + 11).toBe(100);
  flushSync(() => native.tag.onPanResponderTerminate());
  expect(native.left + 50).toBe(4);
  expect(native.top + 11).toBe(50);
  flushSync(() => native.tag.onPanResponderGrant());
  flushSync(() => native.tag.onPanResponderRelease(null, { dx: 4, dy: 0 }));
  expect(onTap).toHaveBeenCalledOnce();
  expect(onMove).not.toHaveBeenCalled();
  expect(node.x).toBe(2);
});

it.each([[90, 0.55, 0.30], [180, 0.40, 0.4], [270, 0.45, 0.70]])(
  "keeps drag preview and stored coordinates aligned at 2× after a %i degree turn",
  (rotation, x, y) => {
    const { onMove } = mount(2, 50, rotation);
    flushSync(() => native.dot.onPanResponderGrant());
    flushSync(() => native.dot.onPanResponderMove(null, { dx: 40, dy: 20 }));
    expect((native.left + 50) / 200).toBeCloseTo(x);
    expect((native.top + 11) / 100).toBeCloseTo(y);
    flushSync(() => native.dot.onPanResponderRelease(null, { dx: 40, dy: 20 }));
    expect(onMove.mock.calls[0][0]).toBeCloseTo(x);
    expect(onMove.mock.calls[0][1]).toBeCloseTo(y);
  },
);

it("draws bounded, touch-transparent paper guides at the same spacing in both directions", () => {
  const page = { width: 480, height: 240 };
  expect(PlanPaper({ ...page, paper: "Plain" })).toBeNull();
  const ruled = PlanPaper({ ...page, paper: "Ruled" })!;
  expect(ruled.props.pointerEvents).toBe("none");
  expect(ruled.props.children.props.d).toContain("M0,10H480");
  expect(ruled.props.children.props.d).not.toContain("V");
  const graph = PlanPaper({ ...page, paper: "Graph" })!;
  expect(graph.props.children.props.d).toContain("M10,0V240");
  expect(graph.props.children.props.d).toContain("M0,10H480");
  const long = PlanPaper({ width: 100000, height: 42, paper: "Graph" })!;
  expect(long.props.children.props.d.split(" ").length).toBeLessThanOrEqual(120);
});

it("opens nodes in Pan while leaving drag and flick gestures to the plan", () => {
  const { onMove, onDragging, onTap } = mount(2, 50, 0, true);
  native.dot.onPanResponderGrant();
  native.dot.onPanResponderRelease(null, { dx: 5, dy: 0 });
  native.tag.onPanResponderGrant();
  native.tag.onPanResponderMove(null, { dx: 15, dy: 10 });
  native.tag.onPanResponderRelease(null, { dx: 0, dy: 0 });
  expect(onTap).toHaveBeenCalledOnce();
  expect(onMove).not.toHaveBeenCalled();
  expect(onDragging).not.toHaveBeenCalled();
});

it("cancels a node drag as soon as another finger lands", () => {
  const { onMove, onTap, onDragging } = mount(2);
  native.dot.onPanResponderGrant();
  native.dot.onPanResponderStart(null, { numberActiveTouches: 2 });
  native.dot.onPanResponderRelease(null, { dx: 20, dy: 10 });
  expect(onDragging).toHaveBeenLastCalledWith(false);
  expect(onTap).not.toHaveBeenCalled();
  expect(onMove).not.toHaveBeenCalled();
});

it("draws a Category's whole look on the plan, keeping the dot's size and drag", () => {
  native.pin = null;
  const look = { name: "Camera", color: "#2563eb", fill: "#1e3a8a", textColor: "#ffffff", glyph: "C" } as NodeLook;
  const { onMove } = mount(2, 50, 0, false, look);
  expect(native.pin).toBe("Camera");
  // The touch target is the dot's size, with no ring of its own over the pin.
  expect(flat(native.dot.style)).toMatchObject({ width: 22, height: 22 });
  expect(flat(native.dot.style)).not.toHaveProperty("borderColor");
  flushSync(() => native.dot.onPanResponderGrant());
  flushSync(() => native.dot.onPanResponderRelease(null, { dx: 40, dy: 0 }));
  expect(onMove).toHaveBeenCalledOnce();
});

it("keeps a default node (no Category) as the plain ring", () => {
  native.pin = null;
  mount(1);
  expect(native.pin).toBeNull();
  expect(flat(native.dot.style)).toMatchObject({ borderColor: "#f00", width: 22, borderWidth: 3 });
});

// Review 2, item 6: Nodes stay page content (they grow with the plan, as
// Survey's markers do) and are drawn finer at high zoom so they stay sharp.
it("draws a Node finer at high zoom without changing its size on the page, its padding or its label room", () => {
  const node = { title: "Drill room", x: 50, y: 50 } as LocalNode;
  const onTagLayout = vi.fn();
  flushSync(() => root.render(createElement(NodeMarker, {
    node, page: { width: 200, height: 100 }, ring: "#f00", selected: false, detail: 4, onTagLayout,
    zoom: { value: { scale: 8 } }, onDragging: vi.fn(), onMove: vi.fn(), onTap: vi.fn(),
  })));
  expect(flat(native.dot.style)).toMatchObject({ width: 88, height: 88, borderWidth: 12 });
  // Scaled back by 1/4, then by the page's 8x: 11 screen points of padding.
  expect(native.dot.animatedProps.hitSlop / 4 * 8).toBeCloseTo(11);
  flushSync(() => native.tag.onLayout({ nativeEvent: { layout: { width: 224 } } }));
  expect(onTagLayout).toHaveBeenCalledWith(expect.objectContaining({ width: 56 }));
});

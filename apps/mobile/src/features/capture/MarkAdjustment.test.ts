// @vitest-environment jsdom
import { createElement, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MarkAdjustment } from "./MarkAdjustment";
import { makeStroke, markPoint, type MarkStroke, type PlanMark } from "./marks";
import { updatedPlanMark } from "./markSelection";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

type Props = { children: ReactNode; style: unknown[]; accessibilityLabel: string;
  onPanResponderGrant: (e: unknown) => void; onPanResponderMove: (e: unknown, g: unknown) => void;
  onPanResponderRelease: (e: unknown, g: unknown) => void; onPanResponderTerminate: () => void };
const capture = vi.hoisted(() => new Map<string, Props>());
let typeAngle: (value: string) => void;
vi.mock("react-native", () => ({
  TextInput: (p: { onChangeText: typeof typeAngle }) => { typeAngle = p.onChangeText; return null; },
  View: (p: Props) => p.children, Text: (p: Props) => p.children,
  PanResponder: { create: (handlers: Props) => ({ panHandlers: handlers }) },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: (p: Props) => { capture.set(p.accessibilityLabel, p); return p.children; } },
  useAnimatedStyle: (get: () => object) => get(),
}));
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock("@/components/ui", () => ({
  Button: (p: { label: string; disabled: boolean; onPress: () => void }) =>
    createElement("button", { onClick: p.onPress, disabled: p.disabled }, p.label),
}));

const view = { width: 600, height: 800, rotation: 0 };
const callout = makeStroke("callout", [markPoint(0.1, 0.25), markPoint(0.5, 0.52)], "Note", 600);
const zoom = { value: { x: 0, y: 0, scale: 1 }, get() { return this.value; } };
const stored: PlanMark = { id: "a", version: 1, page_index: 0, floor_id: "f", walkthrough_id: "w",
  deleted_at: null, stroke: callout, kind: "pen" };
const close = vi.fn();
const save = vi.fn(async (stroke: MarkStroke) => { updatedPlanMark(stored, stroke); });
const element = document.createElement("div");
let root: ReturnType<typeof createRoot>;
let current = callout;
function TestEditor({ initial }: { initial: MarkStroke }) {
  const [stroke, preview] = useState(initial);
  current = stroke;
  return createElement(MarkAdjustment, { stroke, view, zoom, page: view, box: view, preview, close,
    save: () => save(stroke), changed: stroke !== initial });
}
function mount(scale: number, initial = callout) {
  zoom.value = { x: 0, y: 0, scale };
  root = createRoot(element);
  flushSync(() => root.render(createElement(TestEditor, { initial })));
}
function button(label: string) {
  return Array.from(element.querySelectorAll("button")).find(b => b.textContent === label)!;
}
afterEach(() => {
  flushSync(() => root.unmount());
  vi.clearAllMocks();
  capture.clear();
});

for (const scale of [1, 2, 4]) it("keeps painted and touch sizes steady at " + scale + "x while moving a callout", async () => {
  mount(scale);
  for (const label of ["Move markup", "Leader tip", "Leader bend", "Top right corner"]) {
    const grip = capture.get(label)!;
    const diameter = label === "Move markup" ? 36 : 11;
    expect(grip.style[0]).toMatchObject({ width: 44, height: 44 });
    expect((grip.children as { props: {style: object} }).props.style).toMatchObject({ width: diameter, height: diameter });
  }
  const grip = capture.get("Leader tip")!;
  grip.onPanResponderGrant({ nativeEvent: {locationX: 22, locationY: 22} });
  flushSync(() => grip.onPanResponderMove({}, {dx: 18, dy: 0, numberActiveTouches: 1}));
  expect(save).not.toHaveBeenCalled();
  flushSync(() => grip.onPanResponderRelease({}, {dx: 24, dy: 0, numberActiveTouches: 0}));
  expect(current.geometry!.segments[1]![0]!.xPct).toBeCloseTo(0.1 + 24 / (600 * scale));
  flushSync(() => button("Done").click());
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledOnce();
  expect(updatedPlanMark(stored, current).version).toBe(2);
});

it("discards a drag interrupted by another finger and cancels without saving", () => {
  mount(2);
  const handle = capture.get("Bottom right corner")!;
  handle.onPanResponderGrant({ nativeEvent: { locationX: 22, locationY: 22 } });
  flushSync(() => handle.onPanResponderMove({}, { dx: 8, dy: 6, numberActiveTouches: 1 }));
  expect(current).not.toEqual(callout);
  flushSync(() => handle.onPanResponderMove({}, { dx: 20, dy: 20, numberActiveTouches: 2 }));
  expect(current).toEqual(callout);
  expect(button("Done").disabled).toBe(true);
  button("Cancel").click();
  expect(close).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
});

const rectangle = makeStroke("rectangle", [markPoint(.4,.42), markPoint(.6,.58)]);
it("shows a live numeric rotation preview, rejects bad values and saves a single angle", async () => {
  save.mockImplementationOnce(async stroke => { updatedPlanMark({ ...stored, stroke: rectangle }, stroke); });
  mount(1, rectangle);
  flushSync(() => button("Rotate").click());
  flushSync(() => typeAngle("32,5"));
  expect(current.rotationDeg).toBe(32.5);
  const previous = current;
  for (const invalid of ["", "361", "--4", "2e2", "0.003"]) {
    flushSync(() => typeAngle(invalid));
    expect(button("Done").disabled).toBe(true);
    expect(current).toBe(previous);
  }
  flushSync(() => typeAngle("-90"));
  expect(current.rotationDeg).toBe(270);
  flushSync(() => button("Done").click());
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledExactlyOnceWith(current);
});

it("rotates around the center by grip and restores the last angle after touch cancellation", () => {
  mount(1, rectangle);
  flushSync(() => button("Rotate").click());
  const grip = capture.get("Rotate markup")!;
  grip.onPanResponderGrant({});
  flushSync(() => grip.onPanResponderMove({}, { dx: 88, dy: 88, numberActiveTouches: 1 }));
  expect(current.rotationDeg).toBe(90);
  expect(current.points[0]!.xPct).toBeCloseTo(.5 + .08 * 800 / 600);
  flushSync(() => grip.onPanResponderTerminate());
  expect(current).toBe(rectangle);
  expect(button("Done").disabled).toBe(true);
  grip.onPanResponderGrant({});
  flushSync(() => grip.onPanResponderRelease({}, { dx: -88, dy: 88, numberActiveTouches: 0 }));
  expect(current.rotationDeg).toBe(270);
  flushSync(() => button("Cancel").click());
  expect(save).not.toHaveBeenCalled();
});

it("uses the live zoom at touch start and cancels if it changes during a turn", () => {
  mount(1, rectangle);
  flushSync(() => button("Rotate").click());
  zoom.value = {x: -150, y: -400, scale: 2};
  const grip = capture.get("Rotate markup")!;
  grip.onPanResponderGrant({});
  flushSync(() => grip.onPanResponderMove({}, { dx: 88, dy: 88, numberActiveTouches: 1 }));
  expect(current.rotationDeg).toBe(90);
  zoom.value = {x: -160, y: -400, scale: 2};
  flushSync(() => grip.onPanResponderRelease({}, { dx: 88, dy: 88, numberActiveTouches: 0 }));
  expect(current).toBe(rectangle);
  expect(save).not.toHaveBeenCalled();
});

it.each(["polygon", "polyline"] as const)("moves only one %s vertex at 8×, then saves the original shape type", async tool => {
  const stroke = makeStroke(tool, [markPoint(.1, .2), markPoint(.7, .3), markPoint(.5, .7)]);
  save.mockImplementationOnce(async next => { updatedPlanMark({ ...stored, stroke }, next); });
  mount(8, stroke);
  const grip = capture.get("Vertex 1")!;
  expect(grip.style[0]).toMatchObject({ width: 44, height: 44 });
  expect((grip.children as { props: {style: object} }).props.style).toMatchObject({ width: 11, height: 11 });
  expect(capture.has("Vertex 4")).toBe(false);
  grip.onPanResponderGrant({ nativeEvent: { locationX: 22, locationY: 22 } });
  flushSync(() => grip.onPanResponderRelease({}, { dx: 48, dy: 0, numberActiveTouches: 0 }));
  expect(current.points[0]!.xPct).toBeCloseTo(.11);
  expect(current.points.slice(1, 3)).toEqual(stroke.points.slice(1, 3));
  expect(current.geometry?.segments).toEqual([current.points]);
  if (tool === "polygon") expect(current.points.at(-1)).toEqual(current.points[0]);
  flushSync(() => button("Done").click());
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledOnce();
});

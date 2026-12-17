// @vitest-environment jsdom
import { createElement, createRef, Fragment, useEffect, type ReactNode } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GestureStateManager } from "react-native-gesture-handler";
import { PlanView, type PlanColumn, type PlanZoomControls } from "./PlanView";
import { columnLayout } from "./pageColumn";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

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
type NavTouch = { id: number; x: number; y: number };
type Nav = Record<"onTouchesDown" | "onTouchesMove" | "onTouchesUp", (event: { handlerTag: number; changedTouches: NavTouch[] }) => void>
  & { onFinalize: () => void };
type Watch = { onCurrent: (index: number) => void; onRange: (first: number, last: number) => void; transform: { value: MotionFrame } };
const host = vi.hoisted(() => ({
  layout: (_event: { nativeEvent: { layout: { width: number; height: number } } }) => {},
  ink: {} as Ink, pan: {} as Gesture, nav: {} as Nav,
  watch: null as Watch | null, rasters: [] as {
    pageIndex: number; lite?: boolean; scope?: unknown; thick?: { pageIndex: number; uri: string };
    thinPages?: { pageIndex: number; pixels: number; stamp: string }[]; onThinPage?: (picture: object) => void;
  }[],
  pages: [] as { entry: { pageIndex: number }; onTap: (page: number, x: number, y: number) => void }[],
  frame: 0, buttons: [] as string[],
}));
vi.mock("react-native", () => ({
  View: (props: { onLayout?: typeof host.layout; children: ReactNode }) => {
    if (props.onLayout) host.layout = props.onLayout;
    return props.children;
  },
  Pressable: (props: { children: ReactNode }) => props.children,
  Image: { getSize: vi.fn() },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { absoluteFill: {} }, Text: () => null, Platform: { OS: "ios" }, PixelRatio: { get: () => 2 },
  useWindowDimensions: () => ({ width: 375, height: 812 }),
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: (config: Gesture) => { host.pan = config; },
  PointerType: { STYLUS: 1, MOUSE: 2 },
  GestureStateManager: { activate: vi.fn(), deactivate: vi.fn() },
  useManualGesture: (config: Ink & Nav & { runOnJS?: boolean }) => { if (config.runOnJS) host.ink = config; else host.nav = config; },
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
    useAnimatedReaction: vi.fn(),
    defineAnimation(_initial: unknown, factory: () => Animation) {
      const animation = factory();
      animation.reduceMotion = false;
      animation.onStart(animation, animation.current, 0);
      for (const time of [0, 100, 3000]) if (animation.onFrame(animation, time)) break;
      return animation.current;
    },
    useAnimatedProps: (get: () => object) => get(),
    useDerivedValue: (get: () => unknown) => ({ value: get() }),
    useAnimatedStyle: (get: () => object) => get, withTiming: (value: unknown) => value,
  };
});
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
vi.mock("./PlanColumnParts", async () => {
  const actual = await vi.importActual<typeof import("./PlanColumnParts")>("./PlanColumnParts");
  return {
    ...actual,
    ColumnWatch: (props: Watch) => { host.watch = props; return null; },
    ColumnRaster: (props: { pageIndex: number; lite?: boolean; scope?: unknown }) => { host.rasters.push(props); return null; },
    ColumnAdjustment: () => null,
  };
});
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {} }) }));
vi.mock("@/theme", () => ({}));
vi.mock("@/lib/planImage", () => ({ planImageUri: vi.fn(async (_floor: string, page: number) => `file:///page-${page}.jpg`) }));
vi.mock("@/components/ui", () => ({ Button: ({ label }: { label: string }) => { host.buttons.push(label); return null; } }));
vi.mock("./CategoryChips", () => ({ nodeTypeColor: () => "#aaa", nodeTypeLook: () => null }));
vi.mock("../templates/useIconUrls", () => ({ useIconUrls: () => ({}) }));
vi.mock("../templates/NodePin", () => ({ NodePin: () => null }));
vi.mock("./PlanRaster", () => ({ PlanRaster: () => null }));
vi.mock("./PlanMarks", () => ({ PlanMarks: () => null }));
vi.mock("./PlanPaper", () => ({ PlanPaper: () => null }));
vi.mock("./MarkAdjustment", () => ({ MarkAdjustment: () => null }));

// Three blank sheets of known shapes: no picture to fetch.
const pages = [
  { pageIndex: 0, blank: true, aspect: 2 },
  { pageIndex: 1, blank: true, aspect: 1 },
  { pageIndex: 2, blank: true, aspect: 2 },
];
const box = { width: 375, height: 600 };
const layout = columnLayout(box.width, pages.map(page => page.aspect));
const zoom = createRef<PlanZoomControls>();
const draw = vi.fn(), activate = vi.fn(() => true), current = vi.fn();
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let pageIndex = 0;
let jump: PlanColumn["jump"] = null;

function column(): PlanColumn {
  return { pages, marksFor: () => [], nodesFor: () => [], onCurrentPage: current, onActivatePage: activate, jump };
}
async function mount(changes: Partial<Parameters<typeof PlanView>[0]> = {}) {
  await act(async () => root.render(createElement(PlanView, {
    zoomControls: zoom, floorId: "floor", pageIndex, nodes: [], nodeTypes: [], selectedNodeId: null,
    sheet: pages[pageIndex], onTapPage: vi.fn(), onTapNode: vi.fn(), onMoveNode: vi.fn(), onDraw: draw,
    column: column(), drawTool: "pen", ...changes,
  })));
}
const touch = (x: number, y: number): Contact => ({ changedTouches: [{ id: 1, x, y }] });
function stroke(from: { x: number; y: number }, to: { x: number; y: number }) {
  act(() => {
    host.nav.onFinalize(); host.nav.onTouchesDown({ handlerTag: 1, changedTouches: [{ id: 1, x: 100, y: 100 }] });
    host.ink.onTouchesDown(touch(from.x, from.y));
    host.ink.onTouchesMove(touch(to.x, to.y));
    host.ink.onTouchesUp(touch(to.x, to.y));
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  host.rasters = [];
  pageIndex = 0;
  jump = null;
  root = createRoot(document.createElement("div"));
  await mount();
  await act(async () => host.layout({ nativeEvent: { layout: box } }));
});
afterEach(() => { act(() => root.unmount()); });

it("opens on the first page at fit width and zooms the whole column", async () => {
  expect(zoom.current!.percent()).toBe(100);
  await act(async () => zoom.current!.apply(200));
  expect(zoom.current!.percent()).toBe(200);
  await act(async () => zoom.current!.apply("width"));
  expect(zoom.current!.percent()).toBe(100);
});

it("draws on the page in use in that page's own coordinates", () => {
  // Page 0 at fit width: 347 x 173.5, 12 from the top and 14 from the left.
  stroke({ x: 14 + 347 * 0.25, y: 12 + 173.5 * 0.5 }, { x: 14 + 347 * 0.75, y: 12 + 173.5 * 0.5 });
  expect(activate).not.toHaveBeenCalled();
  const [points, width, height, scale, page] = draw.mock.calls[0]!;
  expect(page).toBe(0);
  expect([width, height, scale]).toEqual([347, 173.5, 1]);
  expect(points[0].xPct).toBeCloseTo(0.25);
  expect(points[0].yPct).toBeCloseTo(0.5);
});

it("makes a page the one in use when a stroke begins on it, and draws there", async () => {
  const top = layout.tops[1]!;
  stroke({ x: 14 + 347 * 0.5, y: top + 347 * 0.1 }, { x: 14 + 347 * 0.6, y: top + 347 * 0.2 });
  expect(activate).toHaveBeenCalledWith(1);
  const [points, width, height, , page] = draw.mock.calls[0]!;
  expect(page).toBe(1);
  expect([width, height]).toEqual([347, 347]);
  expect(points[0].xPct).toBeCloseTo(0.5);
  expect(points[0].yPct).toBeCloseTo(0.1);
});

it("draws nothing when the page can't be the one in use, or the touch is in a gap", () => {
  activate.mockReturnValueOnce(false);
  stroke({ x: 100, y: layout.tops[1]! + 40 }, { x: 120, y: layout.tops[1]! + 60 });
  expect(draw).not.toHaveBeenCalled();
  stroke({ x: 100, y: layout.tops[1]! - 6 }, { x: 120, y: layout.tops[1]! - 4 });
  expect(draw).not.toHaveBeenCalled();
});

it("scrolls the whole column 1:1 under a one-finger drag, with no drawing tool armed", async () => {
  await mount({ drawTool: undefined });
  act(() => {
    host.nav.onFinalize(); host.nav.onTouchesDown({ handlerTag: 1, changedTouches: [{ id: 1, x: 100, y: 100 }] });
    host.pan.onActivate({ x: 100, y: 300 });
    host.pan.onUpdate({ translationX: 0, translationY: -100, numberOfPointers: 1 });
  });
  // The column moved up by the finger's travel: page 1 now starts 100 higher.
  await mount({ drawTool: "pen" });
  const top = layout.tops[1]! - 100;
  stroke({ x: 14 + 347 * 0.5, y: top + 347 * 0.5 }, { x: 14 + 347 * 0.5, y: top + 347 * 0.6 });
  expect(draw.mock.calls[0]![4]).toBe(1);
  expect(draw.mock.calls[0]![0][0].yPct).toBeCloseTo(0.5);
});

it("never scrolls under a one-finger drag while a drawing tool is armed", () => {
  expect(host.pan.onActivate).toBeDefined();
  // The pan is off: its config says so (Gesture Handler keeps it idle).
  expect((host.pan as unknown as { enabled: boolean }).enabled).toBe(false);
});

it("glides to a page asked for and lands with its gap at the top", async () => {
  jump = { pageIndex: 2, key: 1 };
  await mount();
  const top = layout.tops[2]!;
  // The column is 12 + 173.5 + 12 + 347 + 12 + 173.5 + 12 = 742 tall: page 2 lands as far as it can go.
  const shift = Math.min(top - 12, layout.height - box.height);
  stroke({ x: 100, y: top - shift + 20 }, { x: 110, y: top - shift + 30 });
  expect(activate).toHaveBeenCalledWith(2);
  expect(draw.mock.calls[0]![4]).toBe(2);
});

it("reports the page counted on screen by its page index", () => {
  act(() => host.watch!.onCurrent(1));
  expect(current).toHaveBeenCalledWith(1);
});

it("gives the page in use its PDF detail and the others a light picture", async () => {
  const { planImageUri } = await import("@/lib/planImage");
  const { Image } = await import("react-native");
  vi.mocked(Image.getSize).mockImplementation((_uri, done) => (done as (w: number, h: number) => void)(200, 100));
  const photoPages = [{ pageIndex: 0 }, { pageIndex: 1 }];
  const scope = { userId: "me", walkthroughId: "walk", floorId: "floor", assetId: "asset" };
  await mount({ column: { ...column(), pages: photoPages }, sheet: photoPages[0], detailScope: scope });
  await act(async () => host.watch!.onRange(0, 1));
  await act(async () => { for (let n = 0; n < 6; n++) await Promise.resolve(); });
  expect(planImageUri).toHaveBeenCalledWith("floor", 0);
  expect(planImageUri).toHaveBeenCalledWith("floor", 1);
  const last = new Map(host.rasters.map(raster => [raster.pageIndex, raster]));
  expect(last.get(0)).toMatchObject({ lite: false, scope });
  expect(last.get(1)).toMatchObject({ lite: true, scope: undefined });
  // Only pages near the view draw: page 1 leaves when the view moves off it.
  host.rasters = [];
  await act(async () => host.watch!.onRange(0, 0));
  expect(new Set(host.rasters.map(raster => raster.pageIndex))).toEqual(new Set([0]));
});

// Review (KAL-951): only the page in use had thick lines, so they thickened
// after each scroll settled. Its host draws the page either side too, and the
// column keeps those pictures for whichever page draws them.
it("has the page in use's host draw it and its neighbour whole with Thin PDF lines, and gives each its picture", async () => {
  const { Image } = await import("react-native");
  vi.mocked(Image.getSize).mockImplementation((_uri, done) => (done as (w: number, h: number) => void)(200, 100));
  const photoPages = [{ pageIndex: 0 }, { pageIndex: 1 }];
  const scope = { userId: "me", walkthroughId: "walk", floorId: "floor", assetId: "asset" };
  await mount({ column: { ...column(), pages: photoPages }, sheet: photoPages[0], detailScope: scope, thinLines: "medium" });
  await act(async () => host.watch!.onRange(0, 1));
  await act(async () => { for (let n = 0; n < 6; n++) await Promise.resolve(); });
  const latest = () => new Map(host.rasters.map(raster => [raster.pageIndex, raster]));
  const active = latest().get(0)!;
  expect(active.thinPages?.map(page => page.pageIndex)).toEqual([0, 1]);
  expect(latest().get(1)!.thinPages).toBeUndefined();
  const asked = active.thinPages!.find(page => page.pageIndex === 1)!;
  await act(async () => active.onThinPage!({ ...asked, id: 1, uri: "thick-1", source: { width: 1, height: 1 }, level: "medium" }));
  expect(latest().get(1)!.thick).toMatchObject({ uri: "thick-1" });
  // Drawn: no longer asked for.
  expect(latest().get(0)!.thinPages?.map(page => page.pageIndex)).toEqual([0]);
  // Off drops every picture.
  await mount({ column: { ...column(), pages: photoPages }, sheet: photoPages[0], detailScope: scope, thinLines: "off" });
  expect(latest().get(1)!.thick).toBeUndefined();
});

// Survey's revealUndoneHistoryPage: Undo and Redo show the page they change,
// but a page already on screen never scrolls.
it("reveals a page for Undo only when none of it is on screen", async () => {
  const tall = [0, 1, 2, 3, 4].map(pageIndex => ({ pageIndex, blank: true, aspect: 1 }));
  const tallLayout = columnLayout(box.width, tall.map(page => page.aspect));
  const tallColumn = (next: PlanColumn["jump"]) => ({ ...column(), pages: tall, jump: next });
  await mount({ column: tallColumn(null), sheet: tall[0] });
  await mount({ column: tallColumn({ pageIndex: 1, key: 1, reveal: true }), sheet: tall[0] });
  // Page 1 shows below page 0: the view stays at the top.
  stroke({ x: 100, y: tallLayout.tops[1]! + 50 }, { x: 110, y: tallLayout.tops[1]! + 60 });
  expect(draw.mock.calls[0]![4]).toBe(1);
  expect(draw.mock.calls[0]![0][0].yPct).toBeCloseTo(50 / 347);
  await mount({ column: tallColumn({ pageIndex: 4, key: 2, reveal: true }), sheet: tall[1], pageIndex: 1 });
  // Page 4 was off screen: the column glides till it lands as far up as it goes.
  const shift = Math.min(tallLayout.tops[4]! - 12, tallLayout.height - box.height);
  stroke({ x: 100, y: tallLayout.tops[4]! - shift + 100 }, { x: 110, y: tallLayout.tops[4]! - shift + 110 });
  expect(draw.mock.calls[1]![4]).toBe(4);
  expect(draw.mock.calls[1]![0][0].yPct).toBeCloseTo(100 / 347);
});

// Review (KAL-950): a Box or Lasso tap that began on another page hit-tested
// the old page's marks with the new page's point.
it("never picks or chooses on the old page for a selection touch that began on another page", async () => {
  const pick = vi.fn(), select = vi.fn(), tapPage = vi.fn(), choose = vi.fn();
  await mount({ drawTool: undefined, pickMark: pick, onSelectMark: select, onTapPage: tapPage,
    batch: { tool: "Box", choose, busy: false, selected: [], removing: false } });
  const top = layout.tops[1]!;
  act(() => {
    host.ink.onTouchesDown(touch(100, top + 40));
    host.ink.onTouchesUp(touch(100, top + 40));
  });
  expect(activate).toHaveBeenCalledWith(1);
  expect(pick).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
  expect(tapPage).not.toHaveBeenCalled();
  expect(choose).not.toHaveBeenCalled();
  // On the page in use the same tap picks as before.
  act(() => {
    host.ink.onTouchesDown(touch(100, 60));
    host.ink.onTouchesUp(touch(100, 60));
  });
  expect(pick).toHaveBeenCalledOnce();
  expect(tapPage).toHaveBeenCalledOnce();
});

// Review (KAL-950): the view's anchor, the page counted and a page move under
// way were kept as places in the column, so a page hidden by a sync moved
// them to the next page.
it("keeps the page you look at in place when a sync hides a page above it", async () => {
  const five = [0, 1, 2, 3, 4].map(pageIndex => ({ pageIndex, blank: true, aspect: 1 }));
  const four = five.slice(1);
  const after = columnLayout(box.width, four.map(page => page.aspect));
  await mount({ column: { ...column(), pages: five } });
  await mount({ column: { ...column(), pages: five, jump: { pageIndex: 2, key: 1 } } });
  // Page 0 hidden: page 2 stays at the top of the view, not page 3.
  await mount({ column: { ...column(), pages: four, jump: { pageIndex: 2, key: 1 } }, pageIndex: 2, sheet: five[2] });
  stroke({ x: 100, y: after.gap + 50 }, { x: 110, y: after.gap + 60 });
  expect(draw.mock.calls[0]![4]).toBe(2);
  expect(draw.mock.calls[0]![0][0].yPct).toBeCloseTo(50 / 347);
});

// Review (KAL-950): the view kept its anchor in a passive effect, so the frame
// after a page's shape or the page list changed was drawn off its page.
it("keeps the anchor before the frame is drawn", async () => {
  const five = [0, 1, 2, 3, 4].map(pageIndex => ({ pageIndex, blank: true, aspect: 1 }));
  const seen: number[] = [];
  // A sibling before the plan: its effect runs before any passive effect of the plan.
  function Probe() {
    useEffect(() => { if (host.watch) seen.push(host.watch.transform.value.y); });
    return null;
  }
  const tree = (pages: typeof five, page: number, jumpTo: PlanColumn["jump"] = { pageIndex: 2, key: 1 }) => createElement(Fragment, null, createElement(Probe),
    createElement(PlanView, {
      zoomControls: zoom, floorId: "floor", pageIndex: page, nodes: [], nodeTypes: [], selectedNodeId: null,
      sheet: pages.find(entry => entry.pageIndex === page), onTapPage: vi.fn(), onTapNode: vi.fn(), onMoveNode: vi.fn(), onDraw: draw,
      column: { ...column(), pages, jump: jumpTo }, drawTool: "pen",
    }));
  act(() => root.unmount());
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(tree(five, 0, null)));
  await act(async () => host.layout({ nativeEvent: { layout: box } }));
  await act(async () => root.render(tree(five, 0)));
  // Page 2 at the top of the view: 359 per square page.
  expect(host.watch!.transform.value.y).toBeCloseTo(-718);
  seen.length = 0;
  await act(async () => root.render(tree(five.slice(1), 2)));
  expect(seen[0]).toBeCloseTo(-359);
});

// Review (KAL-950): the View card took 100% for fit page. The column zooms out
// to its whole tallest page and tells which Fit a step lands on.
it("tells the View card how far out it zooms and which Fit a step lands on", async () => {
  const tall = [{ pageIndex: 0, blank: true, aspect: 0.5 }, { pageIndex: 1, blank: true, aspect: 0.5 }];
  act(() => root.unmount());
  root = createRoot(document.createElement("div"));
  await mount({ column: { ...column(), pages: tall }, sheet: tall[0] });
  await act(async () => host.layout({ nativeEvent: { layout: box } }));
  // Survey's floor is a quarter of fit width; the page opens whole, a
  // 347 x 694 page in a 600-tall view at (600 - 24) / 694.
  expect(zoom.current!.minPercent!()).toBe(25);
  const whole = Math.round((600 - 24) / 694 * 100);
  expect(zoom.current!.percent()).toBe(whole);
  expect(zoom.current!.fit(null)).toBe("page");
  expect(zoom.current!.fitAfter!(whole, "page")).toBe("page");
  expect(zoom.current!.fitAfter!(150, "page")).toBeNull();
});

// The single page's note survives in the column: the page in use with no
// picture on this device says so and offers Retry page.
it("offers Retry page on the page in use when its picture is not on this device", async () => {
  const { Image } = await import("react-native");
  vi.mocked(Image.getSize).mockImplementation((_uri, _done, failed) => (failed as () => void)());
  const photo = [{ pageIndex: 0 }];
  await mount({ column: { ...column(), pages: photo }, sheet: photo[0] });
  await act(async () => { for (let n = 0; n < 6; n++) await Promise.resolve(); });
  host.buttons = [];
  await mount({ column: { ...column(), pages: photo }, sheet: photo[0] });
  expect(host.buttons).toContain("Retry page");
});

// Survey's phone pinch (PdfjsViewerContainer.jsx touch handlers), driven
// through the plan's own touch gesture.
describe("two fingers pinch and pan the column, as Survey's phone viewer", () => {
  const fingers = (kind: "onTouchesDown" | "onTouchesMove" | "onTouchesUp", ...touches: [number, number, number][]) =>
    act(() => host.nav[kind]({ handlerTag: 7, changedTouches: touches.map(([id, x, y]) => ({ id, x, y })) }));
  const view = () => ({ ...host.watch!.transform.value });
  const under = (shown: MotionFrame, at: { x: number; y: number }) =>
    ({ x: (at.x - shown.x) / shown.scale, y: (at.y - shown.y) / shown.scale });

  it("starts at the second finger with no jump, keeps the page under the fingers, and never draws with a tool armed", () => {
    act(() => host.nav.onFinalize());
    const start = view();
    fingers("onTouchesDown", [1, 150, 300]);
    act(() => host.ink.onTouchesDown(touch(150, 300)));
    fingers("onTouchesDown", [2, 250, 300]);
    expect(view()).toEqual(start);
    expect(vi.mocked(GestureStateManager.activate)).toHaveBeenCalledWith(7);
    // Spread 100 -> 200 while the midpoint moves from (200, 300) to (200, 280).
    fingers("onTouchesMove", [1, 100, 280], [2, 300, 280]);
    const zoomed = view();
    expect(zoomed.scale).toBeCloseTo(start.scale * 2);
    expect(under(zoomed, { x: 200, y: 280 }).x).toBeCloseTo(under(start, { x: 200, y: 300 }).x);
    expect(under(zoomed, { x: 200, y: 280 }).y).toBeCloseTo(under(start, { x: 200, y: 300 }).y);
    act(() => {
      host.ink.onTouchesMove(touch(100, 280));
      host.ink.onTouchesUp(touch(100, 280));
    });
    expect(draw).not.toHaveBeenCalled();
  });

  it("lets go with no fling, and the finger left down moves nothing till every finger is up", () => {
    act(() => host.nav.onFinalize());
    fingers("onTouchesDown", [1, 150, 300], [2, 250, 300]);
    fingers("onTouchesMove", [1, 120, 200], [2, 280, 200]);
    const shown = view();
    fingers("onTouchesUp", [2, 280, 200]);
    // In bounds: the settle leaves the view where the fingers left it.
    expect(view()).toEqual(shown);
    fingers("onTouchesMove", [1, 60, 40]);
    act(() => host.pan.onUpdate({ translationX: -60, translationY: -160, numberOfPointers: 1 }));
    expect(view()).toEqual(shown);
    fingers("onTouchesUp", [1, 60, 40]);
    expect(vi.mocked(GestureStateManager.deactivate)).toHaveBeenCalledWith(7);
  });

  it("leaves a third finger out, and hands on to the two still down when one of its own lifts, with no jump", () => {
    act(() => host.nav.onFinalize());
    fingers("onTouchesDown", [1, 150, 300], [2, 250, 300]);
    fingers("onTouchesMove", [1, 140, 300], [2, 260, 300]);
    const before = view();
    fingers("onTouchesDown", [3, 300, 500]);
    fingers("onTouchesMove", [3, 340, 560]);
    expect(view()).toEqual(before);
    fingers("onTouchesUp", [1, 140, 300]);
    expect(view()).toEqual(before);
    // Now fingers 2 and 3: their spread doubles about their midpoint.
    const mid = { x: 300, y: 430 };
    fingers("onTouchesMove", [2, 300 - 80, 430 - 260], [3, 300 + 80, 430 + 260]);
    const after = view();
    expect(after.scale).toBeCloseTo(before.scale * 2);
    expect(under(after, mid).x).toBeCloseTo(under(before, mid).x);
    expect(under(after, mid).y).toBeCloseTo(under(before, mid).y);
  });

  it("gives past the max zoom with resistance and settles back to it about the fingers", async () => {
    await act(async () => zoom.current!.apply(1600));
    act(() => host.nav.onFinalize());
    fingers("onTouchesDown", [1, 150, 300], [2, 250, 300]);
    const start = view();
    fingers("onTouchesMove", [1, 50, 300], [2, 350, 300]);
    const over = view();
    expect(over.scale).toBeGreaterThan(20);
    expect(over.scale).toBeLessThan(start.scale * 3);
    fingers("onTouchesUp", [1, 50, 300], [2, 350, 300]);
    expect(zoom.current!.percent()).toBe(2000);
    expect(under(view(), { x: 200, y: 300 }).x).toBeCloseTo(under(over, { x: 200, y: 300 }).x);
  });

  it("zooms out to a quarter of fit width and no further once settled", () => {
    act(() => host.nav.onFinalize());
    fingers("onTouchesDown", [1, 100, 300], [2, 300, 300]);
    fingers("onTouchesMove", [1, 195, 300], [2, 205, 300]);
    expect(view().scale).toBeLessThan(0.25);
    expect(view().scale).toBeGreaterThan(0.25 * 0.43);
    fingers("onTouchesUp", [1, 195, 300], [2, 205, 300]);
    expect(zoom.current!.percent()).toBe(25);
  });
});

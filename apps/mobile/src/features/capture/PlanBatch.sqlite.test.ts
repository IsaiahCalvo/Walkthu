// @vitest-environment jsdom
import { createRequire } from "node:module";
import { createElement as h, createRef, type ReactNode } from "react";
import { useBatchSelection } from "./BatchSelection";
import { PlanView, type PlanZoomControls } from "./PlanView";
import { rotateMark } from "./markRotation";
import { dragMark } from "./adjustMarkGeometry";
import { duplicateStrokes } from "./markSelection";
import { markLines } from "./markLines";
import { marksInGesture } from "./markBatch";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeLocalDatabase, listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { eraserHitTest, makeStroke, markPoint, type PlanMark } from "./marks";
import { usePlanMarks } from "./usePlanMarks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
vi.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => adapter }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: async () => ({ deadLettered: 0 }) }));

// Use the actual local schema, mutations and outbox. No device or server needed.
type Params = Array<string | number | null>;
type Database = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: Params): unknown;
    get(...values: Params): unknown;
    all(...values: Params): unknown[];
  };
};
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (file: string) => Database };
const db = new DatabaseSync(":memory:");
const adapter = {
  execAsync: async (sql: string) => db.exec(sql),
  getFirstAsync: async (sql: string, params: Params = []) => db.prepare(sql).get(...params) ?? null,
  getAllAsync: async (sql: string, params: Params = []) => db.prepare(sql).all(...params),
  runAsync: async (sql: string, params: Params = []) => db.prepare(sql).run(...params),
  withExclusiveTransactionAsync: async (fn: (tx: unknown) => Promise<void>) => {
    db.exec("begin");
    try { await fn(adapter); db.exec("commit"); }
    catch (error) { db.exec("rollback"); throw error; }
  },
};
function operations() {
  return db.prepare("select payload from outbox where entity = 'annotation' order by rowid").all()
    .map(row => JSON.parse((row as { payload: string }).payload).operation);
}
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: ReactNode }) => children,
  usePanGesture: (config: Gesture) => { if (config.minPointers) host.pan = config; },
  GestureStateManager: { activate: () => {}, deactivate: () => {} },
  useManualGesture: (config: Nav & { runOnJS?: boolean }) => { if (!config.runOnJS) host.nav = config; return {}; },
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
    // A glide lands on its target at once here.
    defineAnimation(_target: unknown, factory: () => { current: unknown; onStart: (...args: unknown[]) => void; onFrame: (...args: unknown[]) => boolean }) {
      const animation = factory();
      animation.onStart(animation, animation.current, 0);
      animation.onFrame(animation, 10_000);
      return animation.current;
    },
    useAnimatedReaction: () => {},
    useDerivedValue: (get: () => unknown) => ({ value: get() }),
    cancelAnimation: () => {},
  };
});
vi.mock("react-native-worklets", () => ({ scheduleOnRN: (fn: () => void) => fn() }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({}));
vi.mock("@/lib/planImage", () => ({}));
vi.mock("@/components/ui", () => ({ Button: () => null }));
vi.mock("./CategoryChips", () => ({}));
vi.mock("./PlanRaster", () => ({ PlanRaster: () => null }));
vi.mock("./PlanMarks", () => ({ PlanMarks: () => null }));
vi.mock("./PlanPaper", () => ({ PlanPaper: () => null }));

vi.mock("./MarkAdjustment", () => ({ MarkAdjustment: () => null }));
type Gesture = { onActivate: (e: object) => void; minPointers?: number };
type Nav = { onTouchesDown: (e: { handlerTag: number; changedTouches: { id: number; x: number; y: number }[] }) => void };
type Press = (event: { nativeEvent: Record<string, unknown> }) => void;
type Overlay = Record<"onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onPointerLeave", Press>;
const host = vi.hoisted(() => ({
  layout: (_event: { nativeEvent: { layout: { width: number; height: number } } }) => {},
  overlay: {} as Overlay, pan: {} as Gesture, nav: {} as Nav,
}));
vi.mock("react-native", () => ({
  View: (props: Overlay & { onLayout?: typeof host.layout; children: ReactNode }) => {
    if (props.onLayout) host.layout = props.onLayout;
    if ("onPointerDown" in props) host.overlay = props;
    return props.children;
  },
  Text: ({ children }: { children: ReactNode }) => h("span", {}, children),
  Pressable: (p: { accessibilityLabel?: string; children: ReactNode; disabled: boolean; onPress: () => void }) =>
    p.accessibilityLabel ? h("button", { disabled: p.disabled, onClick: p.onPress }, p.children) : p.children,
  StyleSheet: { absoluteFill: {} }, useWindowDimensions: () => ({ width: 390, height: 844 }), ActivityIndicator: () => null,
}));

const walk = "31000000-0000-4000-8000-000000000110";
const floor = "31000000-0000-4000-8000-000000000111";
function row(id: string, y: number): PlanMark {
  return { id, kind: "pen", floor_id: floor, walkthrough_id: walk, version: 1, page_index: 0, deleted_at: null,
    stroke: makeStroke("line", [markPoint(0.36, y), markPoint(0.64, y)]) };
}
const first = row("first", 0.4), second = row("second", 0.6);
const locked = row("locked", 0.7);
locked.stroke.locked = true;
const hidden = row("hidden", 0.5);
hidden.stroke.opacity = 0;
const linked = row("linked", 0.3);
Object.assign(linked.stroke, { layerId: "web-only" });
const other = { ...row("other", 0.5), page_index: 1 };
const originals = [first, second, locked, hidden, linked, other];
const fail = vi.fn(), draw = vi.fn(), tap = vi.fn();
let view: ReturnType<typeof usePlanMarks>;
let batch: ReturnType<typeof useBatchSelection>;
const zoom = createRef<PlanZoomControls>();
let root: Root, container: HTMLElement;

function Screen({ page, owner }: { page: number; owner: string }) {
  view = usePlanMarks("me", walk, floor, page, fail, owner);
  batch = useBatchSelection(String(page), view.visible, view.duplicateSelection);
  return h("div", {}, batch.controls, h(PlanView, {
    zoomControls: zoom, floorId: floor, pageIndex: page, nodes: [], nodeTypes: [], selectedNodeId: null,
    sheet: { pageIndex: page, blank: true, aspect: 2, rotation: 90 }, marks: view.visible,
    onTapPage: tap, onTapNode: tap, onMoveNode: tap, onDraw: draw, batch: batch.gesture,
    // A floor of one page: a column of one.
    column: { pages: [{ pageIndex: page, blank: true, aspect: 2, rotation: 90 }], marksFor: () => [], nodesFor: () => [],
      onCurrentPage: () => {}, onActivatePage: () => true, jump: null },
  }));
}
function open(page = 0, owner = "me") {
  flushSync(() => root.render(h(Screen, { page, owner })));
}
function press(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(b => b.textContent === label);
  expect(button?.disabled).toBe(false);
  flushSync(() => button!.click());
}
function send(name: keyof Overlay, x: number, y: number, pointerId = 1) {
  const scale = zoom.current!.percent() / 100;
  // A 400x200 point plan turned clockwise, in a column 14pt from each side and 12pt from the top.
  const offsetX = 114 + (0.5 - y) * 200 * scale;
  const offsetY = 212 + (x - 0.5) * 400 * scale;
  flushSync(() => host.overlay[name]({ nativeEvent: { pointerId, pointerType: "touch", button: 0,
    width: 8, height: 8, offsetX, offsetY } }));
}
function touch(x: number, y: number) {
  send("onPointerDown", x, y);
  send("onPointerUp", x, y);
}
function box() {
  press("Box");
  send("onPointerDown", 0.28, 0.27);
  send("onPointerUp", 0.72, 0.73);
}
const ids = () => batch.gesture?.selected.map(mark => mark.id);
const read = () => listPlanMarks("me", walk);

beforeEach(async () => {
  vi.clearAllMocks();
  await initializeLocalDatabase();
  db.exec(`drop trigger if exists fail_second;
    delete from plan_marks; delete from outbox; delete from walkthroughs; delete from walkthrough_cache_access;
    insert into walkthroughs (id,owner_id,status,updated_at,name) values ('${walk}','me','active','now','test');
    insert into walkthrough_cache_access values ('me','${walk}');`);
  await storePlanMarks("me", originals);
  await mount(5);
});

async function mount(count: number) {
  container = document.createElement("div");
  root = createRoot(container);
  open();
  await vi.waitFor(() => expect(view.visible).toHaveLength(count));
  flushSync(() => host.layout({ nativeEvent: { layout: { width: 228, height: 424 } } }));
  flushSync(() => batch.start("0"));
}
afterEach(() => {
  root.unmount();
  expect(fail).not.toHaveBeenCalled();
  expect(draw).not.toHaveBeenCalled();
  expect(tap).not.toHaveBeenCalled();
});

it("adds once and removes tapped marks at 2x on a rotated page, and clears on page change", () => {
  zoom.current!.apply(200);
  touch(0.5, 0.4);
  touch(0.5, 0.4);
  touch(0.5, 0.6);
  expect(ids()).toEqual(["first", "second"]);
  press("Remove");
  touch(0.5, 0.4);
  expect(ids()).toEqual(["second"]);
  press("Add");
  touch(0.5, 0.4);
  expect(ids()).toEqual(["second", "first"]);
  open(1);
  open(0);
  expect(batch.gesture).toBeUndefined();
  expect(operations()).toEqual([]);
});

it("crosses one line, encloses both by box, subtracts and adds with a lasso, then cancels", () => {
  press("Box");
  send("onPointerDown", 0.48, 0.37);
  send("onPointerUp", 0.53, 0.43);
  expect(ids()).toEqual(["first"]);
  box();
  expect(ids()).toEqual(["first", "second"]);
  press("Lasso");
  const lasso = () => {
    send("onPointerDown", 0.3, 0.34);
    send("onPointerMove", 0.72, 0.33);
    send("onPointerMove", 0.71, 0.45);
    send("onPointerUp", 0.28, 0.46);
  };
  press("Remove");
  lasso();
  expect(ids()).toEqual(["second"]);
  press("Add");
  lasso();
  expect(ids()).toEqual(["second", "first"]);
  press("Cancel");
  expect(batch.gesture).toBeUndefined();
  expect(operations()).toEqual([]);
});

it.each(["pinch", "two fingers", "cancel", "leave", "tool"])("discards an unfinished box after %s", kind => {
  press("Box");
  send("onPointerDown", 0.28, 0.27);
  send("onPointerMove", 0.66, 0.68);
  if (kind === "two fingers") send("onPointerDown", 0.6, 0.58, 2);
  if (kind === "pinch") flushSync(() => host.nav.onTouchesDown({ handlerTag: 1, changedTouches: [{ id: 1, x: 100, y: 200 }, { id: 2, x: 160, y: 200 }] }));
  if (kind === "cancel") send("onPointerCancel", 0.66, 0.68);
  if (kind === "leave") send("onPointerLeave", 0.66, 0.68);
  if (kind === "tool") press("Lasso");
  send("onPointerUp", 0.72, 0.73);
  expect(ids()).toEqual([]);
  expect(operations()).toEqual([]);
});

it("copies only eligible marks in one local transaction and undoes and redoes the pair together", async () => {
  box();
  expect(ids()).toEqual(["first", "second"]);
  press("Duplicate");
  await view.waitForWrites();
  await vi.waitFor(() => expect(batch.gesture).toBeUndefined());
  const copies = (await read()).filter(mark => !originals.some(row => row.id === mark.id));
  expect(copies).toHaveLength(2);
  expect(copies.map(mark => mark.stroke.points[0]!.yPct).sort()).toEqual([0.4 + 0.02, 0.6 + 0.02]);
  expect(new Set((await read()).filter(row => originals.some(mark => mark.id === row.id)))).toEqual(new Set(originals));
  for (const direction of ["undo", "redo"] as const) {
    view.restoreHistory(direction);
    await view.waitForWrites();
    expect((await read()).filter(row => copies.some(copy => copy.id === row.id) && !!row.deleted_at))
      .toHaveLength(direction === "undo" ? 2 : 0);
  }
  expect(operations().map(op => op.type)).toEqual(["create","create","delete","delete","restore","restore"]);
  expect(new Set(operations().map(op => op.annotationId))).toEqual(new Set(copies.map(row => row.id)));
});

it("leaves no partial copies or history if the second outbox insert fails and retries once", async () => {
  db.exec("create trigger fail_second before insert on outbox when (select count(*) from outbox) = 1 begin select raise(abort,'disk full'); end;");
  box();
  press("Duplicate");
  await vi.waitFor(() => expect(container.textContent).toContain("disk full"));
  expect(new Set(await read())).toEqual(new Set(originals));
  expect(operations()).toEqual([]);
  expect(view.history.undo).toHaveLength(0);
  expect(ids()).toHaveLength(2);
  db.exec("drop trigger fail_second");
  press("Duplicate");
  await vi.waitFor(() => expect(operations()).toHaveLength(2));
});

it.each(["locked", "changed", "owner", "access", "other page", "duplicate id"])("rejects the entire batch for %s", async reason => {
  if (reason === "locked") await storePlanMarks("me", [{ ...second, stroke: { ...second.stroke, locked: true } }]);
  if (reason === "changed") await storePlanMarks("me", [{ ...second, version: 2 }]);
  if (reason === "owner") db.exec("update walkthroughs set owner_id='other'");
  if (reason === "access") db.exec("delete from walkthrough_cache_access");
  const picks = [first, reason === "duplicate id" ? first : reason === "other page" ? other : second];
  await expect(view.duplicateSelection(picks)).rejects.toThrow();
  expect(operations()).toEqual([]);
  expect(view.history.undo).toHaveLength(0);
});

it("does not tap through a locked overlay and never selects a fully transparent or linked mark", () => {
  const top = { ...locked, stroke: { ...first.stroke, locked: true } };
  expect(marksInGesture([first, top], "Tap", [markPoint(0.5, 0.4)], 400, 200, 1)).toEqual([]);
  const clear = { ...second, stroke: { ...second.stroke, color: "#ffffff00" } };
  expect(marksInGesture([hidden, locked, linked, clear], "Box", [markPoint(0, 0), markPoint(1, 1)], 400, 200, 1)).toEqual([]);
});

it("keeps standalone text plain and translates a rotated shape away from the page edge", async () => {
  root.unmount();
  db.exec("delete from plan_marks");
  const label = makeStroke("rectangle", [markPoint(0.2, 0.2), markPoint(0.6, 0.38)]);
  delete label.shape;
  label.text = { kind: "text", value: "Lobby\nSuite 101", fontSizePx: 14 };
  const tilted = rotateMark(makeStroke("rectangle", [markPoint(0.9267, 0.3434), markPoint(0.9833, 0.4566)]),
    45, { width: 400, height: 200, rotation: 90 })!;
  expect(Math.max(...tilted.points.map(p => p.xPct))).toBeGreaterThan(0.99);
  await storePlanMarks("me", [{ ...first, stroke: label }, { ...second, stroke: tilted }]);
  await mount(2);
  press("Box");
  send("onPointerDown", 0.05, 0.1);
  send("onPointerUp", 0.998, 0.9);
  expect(ids()).toHaveLength(2);
  press("Duplicate");
  await vi.waitFor(() => expect(batch.gesture).toBeUndefined());
  const copies = (await read()).filter(mark => !["first", "second"].includes(mark.id));
  expect(copies).toHaveLength(2);
  for (const { stroke } of copies) {
    const original = stroke.text ? label : tilted;
    expect(stroke.rotationDeg).toEqual(original.rotationDeg);
    expect(stroke.text).toEqual(original.text);
    expect(stroke.shape).toEqual(original.shape);
    expect(stroke.geometry!.segments).toEqual([stroke.points]);
    expect(stroke.points).toEqual(original.points.map(p => ({ xPct: p.xPct - 0.02, yPct: p.yPct + 0.02 })));
    expect(stroke.points.every(p => p.xPct <= 1 && p.xPct >= 0 && p.yPct <= 1 && p.yPct >= 0)).toBe(true);
  }
});

it.each(["text", "callout"] as const)("encloses visible %s without selecting an invisible frame", kind => {
  const raw = makeStroke("rectangle", [markPoint(0.4, 0.4), markPoint(0.6, 0.6)]);
  delete raw.shape;
  raw.text = { kind, value: "Door", fontSizePx: 16,
    ...(kind === "callout" && { format: { borderOpacity: 0, fillColor: "transparent" } }) };
  const mark = { ...first, stroke: raw };
  const select = (a: number, b: number, c: number, d: number) =>
    marksInGesture([mark], "Box", [markPoint(a,b), markPoint(c,d)], 1000, 1000, 1);
  if (kind === "callout") {
    expect(select(0.404, 0.404, 0.456, 0.43)).toEqual([mark]);
    expect(select(0.396, 0.396, 0.404, 0.404)).toEqual([]);
    raw.text.format = { borderOpacity: 1, fillColor: "transparent" };
    expect(select(0.404, 0.404, 0.456, 0.43)).toEqual([mark]);
    expect(select(0.396, 0.396, 0.404, 0.404)).toEqual([mark]);
    raw.text.format = { borderColor: "#0000", fillColor: "#FFFFFF00" };
    expect(select(0.396, 0.396, 0.404, 0.404)).toEqual([]);
  } else {
    // Plain text starts at the top left with no callout padding.
    expect(select(0.394, 0.394, 0.456, 0.43)).toEqual([mark]);
    expect(select(0.596, 0.596, 0.604, 0.604)).toEqual([]);
  }
});

it("keeps the entire rotated curve on the sheet after offsetting a pair at opposite edges", () => {
  const v = { width: 360, height: 700, rotation: 0 };
  const arrow = makeStroke("arrow", [markPoint(0.2,0.3), markPoint(0.55,0.55)]);
  arrow.shape = { kind: "arrow", arrowheadStyle: "vShape", midpoint: markPoint(0.14,0.22) };
  const near = dragMark(rotateMark(arrow, 46, v)!, "move", 760, 0, 1, v);
  const shifted = dragMark(near, "move", -2, 0, 1, v);
  const rect = makeStroke("rectangle", [markPoint(0.001,0.4), markPoint(0.056,0.43)]);
  const [copy] = duplicateStrokes([shifted, rect], [{...first, stroke: shifted}, {...second, stroke: rect}]);
  expect(Math.max(...markLines(copy!, v.width, v.height).paths[0]!.map(p => p.xPct))).toBeLessThan(1);
});

it.each(["#FFFFFF00", "#0000"])("ignores invisible %s ink above a visible stroke when tapping or erasing", color => {
  const overlay = { ...second, stroke: { ...first.stroke, color } };
  const point = markPoint(0.5, 0.4);
  expect(marksInGesture([first, overlay], "Tap", [point], 400, 200, 1)).toEqual([first]);
  const erase = eraserHitTest([point], 400, 200, 1);
  expect(erase(overlay.stroke)).toBe(false);
  expect(erase(first.stroke)).toBe(true);
});

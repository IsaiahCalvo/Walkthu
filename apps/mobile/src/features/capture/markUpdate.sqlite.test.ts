import { quadFromRect } from "../../../../web/src/lib/text-markup";
import { dragMark } from "./adjustMarkGeometry";
// @vitest-environment jsdom
import { createRequire } from "node:module";
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeLocalDatabase, listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { calloutFrame, lineDashes, makeStroke, markPoint, type PlanMark, type MarkStroke } from "./marks";
import { updatablePlanMark, updatedPlanMark } from "./markSelection";
import { editedStroke, markFields } from "./markFields";
import { paintedStroke, selectionPaint } from "./selectionPaint";
import { usePlanMarks } from "./usePlanMarks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ type: {}, colors: {} }) }));
vi.mock("@/theme", () => ({ radius: 8 }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  Text: ({ children }: { children?: ReactNode }) => createElement("span", null, children),
  TextInput: () => null,
  Pressable: (p: { accessibilityLabel: string; accessibilityState: { selected: boolean };
    onPress: () => void; children: ReactNode; disabled: boolean }) =>
    createElement("button", { "aria-label": p.accessibilityLabel, "aria-pressed": p.accessibilityState.selected,
      onClick: p.onPress, disabled: p.disabled }, p.children),
}));
vi.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => adapter }));
const incoming = vi.hoisted(() => [] as PlanMark[]);
vi.mock("@/lib/supabase", () => {
  const query = {
    select: () => query, eq: () => query, order: () => query,
    range: async () => ({ data: incoming, error: null }),
  };
  return { supabase: { from: () => query } };
});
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
const walk = "aaffee00-0000-4000-b000-000000000001";
const floor = "aaffee00-0000-4000-b000-000000000002";
const id = "aaffee00-0000-4000-b000-000000000003";
const otherId = "aaffee00-0000-4000-b000-000000000004";
const points = [markPoint(0.1, 0.3), markPoint(0.4, 0.6)];
const source: PlanMark = {
  id, kind: "highlighter", floor_id: floor, walkthrough_id: walk,
  page_index: 0, version: 4, deleted_at: null, stroke: makeStroke("highlighter", points),
};
const styled = { ...source.stroke, widthPx: 8, opacity: 0.8, color: "#00ab22" };
function operations() {
  return db.prepare("select payload from outbox where entity = 'annotation' and owner_id = 'me' order by rowid").all()
    .map(row => {
      const payload = JSON.parse((row as { payload: string }).payload);
      expect(payload.walkthrough_id).toBe(walk);
      expect(payload.id).toBe(payload.operation.annotationId);
      expect(payload.mutationId).toMatch(/^[a-f0-9-]{36}$/);
      return payload.operation;
    });
}
const fail = vi.fn();
let view: ReturnType<typeof usePlanMarks>;
let root: Root;
function Screen({ page, owner }: { page: number; owner: string }) {
  view = usePlanMarks("me", walk, floor, page, fail, owner);
  return null;
}
function open(page = 0, owner = "me") {
  flushSync(() => root.render(createElement(Screen, { page, owner })));
}
const read = async () => (await listPlanMarks("me", walk)).find(mark => mark.id === id);
const current = () => view.visible[0]!;
async function replay(direction: "undo" | "redo") {
  view.restoreHistory(direction);
  await view.waitForWrites();
}

beforeEach(async () => {
  await initializeLocalDatabase();
  incoming.length = 0;
  db.exec(`delete from plan_marks; delete from outbox; drop trigger if exists block_write;
    delete from walkthroughs; delete from walkthrough_cache_access;
    insert into walkthroughs (id,name,status,owner_id,updated_at) values ('${walk}','Test','active','me','now');
    insert into walkthrough_cache_access values ('me','${walk}');`);
  await storePlanMarks("me", [{ ...source, serverNote: "preserve" } as PlanMark, { ...source, id: otherId, page_index: 1 }]);
  root = createRoot(document.createElement("div"));
  open();
  await vi.waitFor(() => expect(current()?.id).toBe(id));
});
afterEach(() => {
  root.unmount();
  expect(fail).not.toHaveBeenCalled();
});

// Survey's history covers the whole document: Undo and Redo act on the
// newest step of the floor, whichever page is in use.
it("keeps identity, hidden record data and revision order through sheet switches, delete, undo and redo", async () => {
  expect(view.canUpdate(current())).toBe(true);
  await view.update(current(), styled);
  expect(await read()).toEqual({ ...source, serverNote: "preserve", version: 5, stroke: styled });
  await vi.waitFor(() => expect(current().version).toBe(5));
  await view.remove(current());
  open(1);
  expect(view.history.undo).toEqual([0, 0]);
  await view.update(current(), styled);
  open();
  await vi.waitFor(() => expect(view.history.undo).toEqual([0, 0, 1]));
  // The newest step is page 1's, though page 0 is in use.
  await replay("undo");
  await replay("undo");
  expect(await read()).toMatchObject({ ...source, stroke: styled, version: 7 });
  open(1);
  await vi.waitFor(() => expect(view.history.undo).toEqual([0]));
  // And page 0's oldest step undoes from page 1.
  await replay("undo");
  open();
  await replay("redo");
  expect(await read()).toMatchObject({ ...source, stroke: styled, version: 9 });
  expect(operations()).toEqual([
    { type: "update", annotationId: id, expectedRevision: 4, stroke: styled },
    { type: "delete", annotationId: id, expectedRevision: 5 },
    { type: "update", annotationId: otherId, expectedRevision: 4, stroke: styled },
    { type: "update", annotationId: otherId, expectedRevision: 5, stroke: source.stroke },
    { type: "restore", annotationId: id, expectedRevision: 6 },
    { type: "update", annotationId: id, expectedRevision: 7, stroke: source.stroke },
    { type: "update", annotationId: id, expectedRevision: 8, stroke: styled },
  ]);
});

it("holds a copy while queued and rejects a second save or old gesture at the same revision", async () => {
  const mark = current();
  const next = structuredClone(styled);
  const first = view.update(mark, next);
  next.points[0]!.xPct = 0.75;
  next.color = "#ffccbb";
  const second = view.update(mark, next);
  await first;
  await expect(second).rejects.toThrow(/changed/);
  expect(view.canUpdate(mark)).toBe(false);
  await expect(view.update(mark, styled)).rejects.toThrow(/changed/);
  expect((await read())?.stroke).toEqual(styled);
  expect(operations()).toHaveLength(1);
});

// Review: a second strip change while the first still saved failed, or was lost.
it("applies quick strip changes to the newest row: one write and one Undo step each, none lost", async () => {
  const { paintChange, repaintedStroke } = await import("./selectionPaint");
  const mark = current();
  const shown = selectionPaint(mark)!.paint;
  // Three changes from the same shown paint, all before the first lands.
  const writes = [{ ...shown, color: "#3b82f6" }, { ...shown, widthPx: 9 }, { ...shown, opacity: 0.4 }]
    .map(paint => view.updateLatest(mark, row => repaintedStroke(row, paintChange(shown, paint))));
  await Promise.all(writes);
  expect((await read())).toMatchObject({ version: 7, stroke: { color: "#3b82f6", widthPx: 9, opacity: 0.4 } });
  expect(operations().map(op => op.expectedRevision)).toEqual([4, 5, 6]);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(3));
  await replay("undo");
  expect((await read())?.stroke).toMatchObject({ color: "#3b82f6", widthPx: 9, opacity: source.stroke.opacity });
  await replay("undo");
  await replay("undo");
  expect((await read())?.stroke).toEqual(source.stroke);
  // A change that changes nothing writes nothing; a deleted mark is stale.
  await view.updateLatest(mark, () => null);
  expect(operations()).toHaveLength(6);
  await vi.waitFor(() => expect(current().version).toBe(10));
  await view.remove(current());
  await expect(view.updateLatest(mark, row => repaintedStroke(row, { color: "#000000" }))).rejects.toThrow(/changed/);
});

it("keeps pending updates through refresh and clears only the affected sheet on a same-version sync conflict", async () => {
  await view.update(current(), styled);
  open(1);
  await view.update(current(), styled);
  open();
  incoming.push({ ...source, version: 5, stroke: { ...styled, color: "#008800" } });
  await view.refresh();
  expect((await read())?.stroke).toEqual(styled);
  db.exec("delete from outbox");
  await view.refresh();
  await vi.waitFor(() => expect(current().stroke.color).toBe("#008800"));
  // Page 0's step is gone; page 1's stays, and Undo from page 0 reaches it.
  expect(view.history.undo).toEqual([1]);
  await replay("undo");
  expect(operations()).toEqual([{ type: "update", annotationId: otherId, expectedRevision: 5, stroke: source.stroke }]);
  await vi.waitFor(() => expect(view.history.redo).toEqual([1]));
  expect(view.history.undo).toEqual([]);
});

it.each([
  "delete from walkthrough_cache_access",
  "update walkthroughs set archived_at = 'now'",
  "update walkthroughs set owner_id = 'other'",
])("blocks a cached grant revoked before the transaction (%s)", async sql => {
  db.exec(sql);
  await expect(view.update(current(), styled)).rejects.toThrow(/no longer available/);
  expect(operations()).toEqual([]);
  expect((await read())?.version).toBe(4);
});

it("rejects old selection, changed page and shared-user attempts", async () => {
  const old = view;
  const mark = current();
  const queued = old.update(mark, styled);
  open(1);
  await expect(queued).rejects.toThrow(/changed/);
  await expect(old.update(mark, styled)).rejects.toThrow(/changed/);
  open(0, "other");
  await vi.waitFor(() => expect(current()?.id).toBe(id));
  expect(view.canUpdate(current())).toBe(false);
  await expect(view.update(current(), styled)).rejects.toThrow(/View only/);
  expect(operations()).toEqual([]);
});

it.each([{ version: 6 }, { stroke: styled }, { stroke: { ...source.stroke, locked: true } }, { page_index: 1 }])(
  "guards against an unseen concurrent SQLite change %j", async patch => {
    const next = { ...source, ...patch };
    await storePlanMarks("me", [next]);
    await expect(view.update(current(), styled)).rejects.toThrow(/changed/);
    expect(await read()).toEqual(next);
    expect(operations()).toEqual([]);
  },
);

it("skips identical strokes and rolls back both writes on storage failure without advancing history", async () => {
  await view.update(current(), current().stroke);
  db.exec("create trigger block_write before insert on outbox begin select raise(abort,'disk full'); end;");
  await expect(view.update(current(), styled)).rejects.toThrow(/disk full/);
  expect((await read())?.stroke).toEqual(source.stroke);
  expect(operations()).toEqual([]);
  expect(view.history.undo).toEqual([]);
  db.exec("drop trigger block_write");
  await view.update(current(), styled);
  expect(operations()).toHaveLength(1);
});

it.each(["pen", "highlighter", "rectangle", "ellipse", "line", "arrow", "callout"] as const)(
  "saves %s styling and geometry with a reversible canonical operation", async tool => {
    const stroke = makeStroke(tool, points, "Old", 640);
    stroke.stackOrder = 7;
    if (tool === "line" || tool === "arrow") stroke.shape = { kind: tool, midpoint: markPoint(0.2, 0.55), arrowheadStyle: "vShape" };
    if (stroke.text) stroke.text.format = { borderColor: "#ffcc00", fillColor: "#aaa", fillOpacity: 0.5 };
    incoming.push({ ...source, kind: tool === "highlighter" ? "highlighter" : "pen", stroke, version: 7 });
    await view.refresh();
    await vi.waitFor(() => expect(current().version).toBe(7));
    expect(view.canUpdate(current())).toBe(true);
    const next: MarkStroke = structuredClone(stroke);
    next.color = "#00ff99";
    const paths = next.geometry!.segments;
    for (const path of paths) for (const point of new Set(path)) point.yPct += 0.05;
    next.points = paths[0]!;
    if (next.shape && "midpoint" in next.shape) next.shape.midpoint = markPoint(0.2, 0.6);
    if (next.text) {
      paths[1]![0] = markPoint(0.2, 0.7);
      paths[1]![1] = markPoint(0.3, 0.8);
      next.text.value = "New";
      next.text.format = { ...next.text.format, borderWidth: 2, borderOpacity: 0.6 };
    } else {
      next.widthPx = 5;
      next.opacity = 0.6;
    }
    await view.update(current(), next);
    await replay("undo");
    await replay("redo");
    expect(operations().map(op => op.stroke)).toEqual([next, stroke, next]);
    expect(await read()).toMatchObject({ id, version: 10, stroke: next });
  },
);

it("rejects linked, locked, invalid or structurally changed marks", async () => {
  for (const patch of [
    { groupId: "group" }, { layerId: "layer" }, { locked: true }, { penWidths: [1, 2] },
    { widthPx: 0 }, { opacity: NaN }, { shape: { kind: "polygon" } }, { color: "wrong" },
    { geometry: { type: "centerline", segments: [points, points] } },
    { shape: { kind: "line", midpoint: { xPct: 2, yPct: 0 } } },
  ]) {
    const stroke = { ...source.stroke, ...patch } as MarkStroke;
    expect(updatablePlanMark({ ...source, stroke })).toBe(false);
    await expect(view.update(current(), stroke)).rejects.toThrow();
  }
  for (const patch of [{ rotationDeg: 25 }, { stackOrder: 4 }, { shape: { kind: "line" } }, { lineStyle: "cloud" }]) {
    expect(() => updatedPlanMark(source, { ...source.stroke, ...patch } as MarkStroke)).toThrow();
  }
  const callout = makeStroke("callout", points, "Original", 640);
  const mark = { ...source, stroke: callout };
  for (const patch of [
    { value: " " }, { value: "a".repeat(4001) }, { fontSizePx: 5.999 }, { fontSizePx: 201 }, { fontSizePx: NaN }, { format: { borderWidth: 0 } },
    { format: { borderOpacity: 1.1 } }, { format: { fillColor: "#abc" } }, { format: { borderColor: "#abc" } },
  ]) {
    expect(() => updatedPlanMark(mark, { ...callout, text: { ...callout.text!, ...patch } })).toThrow();
  }
  expect(() => updatedPlanMark(mark, { ...callout, geometry: { type: "centerline", segments: [callout.points] } })).toThrow();
  expect(operations()).toEqual([]);
});

it("rejects an operation over the web byte limit without leaving any partial local write", async () => {
  const longPath = Array.from({ length: 9998 }, (_, i) => markPoint(i / 14001, (i + 1) / 14001));
  const large = { ...source, stroke: makeStroke("pen", longPath) };
  await storePlanMarks("me", [large]);
  const proposed = { ...large, version: 5, stroke: { ...large.stroke, color: "#005599" } };
  await expect(storePlanMarks("me", [proposed], "update", large)).rejects.toThrow(/too large/);
  expect((await read())?.version).toBe(4);
  expect(operations()).toEqual([]);
});

it("keeps history for equal JSON in a different key order, then drops Redo when sync locks the mark", async () => {
  await view.update(current(), styled);
  db.exec("delete from outbox");
  incoming.push({ ...source, version: 5, stroke: { color: styled.color, widthPx: styled.widthPx,
    opacity: styled.opacity, points, geometry: styled.geometry } });
  await view.refresh();
  await replay("undo");
  expect(operations()[0]).toMatchObject({ expectedRevision: 5, stroke: source.stroke });
  db.exec("delete from outbox");
  incoming[0] = { ...source, version: 7, stroke: { ...source.stroke, locked: true } };
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  expect(view.history.redo).toHaveLength(0);
  await replay("redo");
  expect(operations()).toEqual([]);
});

it.each(["pen", "highlighter", "line", "arrow", "rectangle", "ellipse", "callout"] as const)(
  "writes each line style on %s live, in place, and reverses it through SQLite", async tool => {
    const initial = makeStroke(tool, points, "Label", 600);
    if (initial.text) initial.text.format = { borderWidth: 2, borderColor: "#331122" };
    incoming.push({ ...source, kind: tool === "highlighter" ? "highlighter" : "pen", stroke: initial, version: 7 });
    await view.refresh();
    await vi.waitFor(() => expect(current().version).toBe(7));
    for (const value of ["dashed", "dotted", "longDash", "dashDot", undefined] as const) {
      const before = current().stroke;
      const version = current().version;
      const { paint } = selectionPaint(current())!;
      const next = paintedStroke(before, { ...paint, lineStyle: value ?? "solid" })!;
      expect(next).not.toBeNull();
      await view.update(current(), next);
      await view.waitForWrites();
      const after = (await read())!.stroke;
      expect(after.geometry).toEqual(initial.geometry);
      if (after.text) {
        expect(after.text.format).toEqual({ ...initial.text!.format, ...(value && { lineStyle: value }) });
        expect(calloutFrame(after)?.border?.dashArray).toEqual(lineDashes(value, 2));
        expect(after.lineStyle).toBeUndefined();
      } else {
        expect(after).toEqual({ ...initial, ...(value && { lineStyle: value }) });
      }
      // The same style again writes nothing.
      expect(paintedStroke(after, selectionPaint({ ...current(), stroke: after })!.paint)).toBeNull();
      await replay("undo");
      expect((await read())?.stroke).toEqual(before);
      await replay("redo");
      expect(operations().slice(-3)).toEqual([after, before, after].map((stroke, j) =>
        ({ type: "update", annotationId: id, expectedRevision: version + j, stroke })));
      await vi.waitFor(() => expect(current().version).toBe(version + 3));
    }
    expect((await read())?.stroke).toEqual(initial);
  },
);

it("keeps rotated geometry and angle together across save, undo and redo", async () => {
  const { rotateMark } = await import("./markRotation");
  const rotated = rotateMark(source.stroke, 32, { width: 600, height: 800, rotation: 90 })!;
  await view.update(current(), rotated);
  expect(await read()).toMatchObject({ ...source, version: 5, stroke: rotated });
  await replay("undo");
  expect((await read())?.stroke).toEqual(source.stroke);
  await replay("redo");
  expect((await read())?.stroke).toEqual(rotated);
  expect(operations()).toEqual([rotated, source.stroke, rotated].map((stroke, j) =>
    ({ type: "update", annotationId: id, expectedRevision: 4 + j, stroke })));
});

it("updates plain text on its original frame and keeps other kinds and rich text read-only", async () => {
  const raw = makeStroke("callout", points, "Room", 600);
  const initial: MarkStroke = { ...raw, text: {kind: "text", value: "Lobby", fontSizePx: 14},
    geometry: { type: "centerline", segments: [raw.points] } };
  expect(updatablePlanMark({ ...source, stroke: { ...raw, text: initial.text } })).toBe(false);
  expect(updatablePlanMark({ ...source, stroke: { ...initial, text: { ...initial.text!, format: { fillColor:"#ffffff" } } } })).toBe(false);
  incoming.push({ ...source, kind: "pen", stroke: initial, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  const edited = editedStroke(initial, { ...markFields(initial), text: "Suite 101" })!;
  await view.update(current(), edited);
  expect((await read())?.stroke).toEqual({ ...initial, text: {...initial.text, value: "Suite 101"} });
  await replay("undo");
  expect((await read())?.stroke).toEqual(initial);
  await replay("redo");
  expect((await read())?.stroke).toEqual(edited);
});

it.each(["polygon", "polyline"] as const)("saves a single rotated-page %s vertex and undoes and redoes it", async tool => {
  const stroke = makeStroke(tool, [markPoint(.2, .2), markPoint(.5, .8), markPoint(.7, .2)]);
  incoming.push({ ...source, stroke, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  expect(view.canUpdate(current())).toBe(true);
  const next = dragMark(stroke, "vertex:0", 80, 100, 2, { width: 500, height: 400, rotation: 90 });
  expect(next.points[0]!.xPct).toBeCloseTo(.3);
  expect(next.points[0]!.yPct).toBeCloseTo(.1);
  expect(next.points[1]).toEqual(stroke.points[1]);
  await view.update(current(), next);
  await replay("undo");
  await replay("redo");
  expect(operations().map(op => op.stroke)).toEqual([next, stroke, next]);
  expect(await read()).toMatchObject({ id, version: 10, stroke: next });
});

it("puts the scale only in an explicitly saved measurement and replays its history", async () => {
  const scale = { unit: "ft", ptPerUnit: 18, label: "Calibrated" } as const;
  await view.saveMeasurement("Area", points, scale);
  expect(operations()).toEqual([]);
  await view.saveMeasurement("Length", points, scale);
  expect(operations()[0]).toMatchObject({ type: "create", stroke: { shape: { kind: "line" }, measure: { kind: "length", scale } } });
  const mark = (await listPlanMarks("me", walk)).find(item => item.stroke.measure)!;
  expect(mark.stroke.measure?.scale).toEqual(scale);
  await replay("undo");
  await replay("redo");
  expect(operations().map(op => op.type)).toEqual(["create", "delete", "restore"]);
});

it.each(["text", "callout"] as const)("changes %s font size through SQLite and undo/redo without moving its anchor", async kind => {
  const initial = makeStroke(kind, points, "Room label", 600);
  incoming.push({ ...source, stroke: initial, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  const stroke = editedStroke(initial, { ...markFields(initial), fontSizePx: 32 })!;
  expect(stroke).toEqual({ ...initial, text: { ...initial.text, fontSizePx: 32 } });
  await view.update(current(), stroke);
  expect((await read())?.stroke).toEqual(stroke);
  await replay("undo");
  expect((await read())?.stroke).toEqual(initial);
  await replay("redo");
  expect((await read())?.stroke).toEqual(stroke);
});

it.each(["rectangle", "ellipse", "cloud"] as const)("updates %s fill and restores the outline without losing geometry", async tool => {
  const initial = makeStroke(tool, points);
  incoming.push({ ...source, stroke: initial, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  const fields = markFields(initial);
  const stroke = editedStroke(initial, { ...fields, fillColor: "#3388ff", fillOpacity: 0.25 })!;
  expect(stroke).toEqual({ ...initial, shape: { ...initial.shape, fillColor: "#3388ff", fillOpacity: 0.25 } });
  await view.update(current(), stroke);
  expect((await read())?.stroke).toEqual(stroke);
  await replay("undo");
  expect((await read())?.stroke).toEqual(initial);
  await replay("redo");
  expect((await read())?.stroke).toEqual(stroke);
});

it.each(["line", "arrow", "polyline"] as const)("edits both %s heads and undoes the change without moving the shaft", async tool => {
  const initial = makeStroke(tool, points);
  incoming.push({ ...source, stroke: initial, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  const stroke = editedStroke(initial, { ...markFields(initial), start: "diamond", end: "solidTriangle" })!;
  expect(stroke).toEqual({ ...initial, shape: { ...initial.shape, startArrowheadStyle: "diamond", arrowheadStyle: "solidTriangle" } });
  await view.update(current(), stroke);
  expect((await read())?.stroke).toEqual(stroke);
  await replay("undo");
  expect((await read())?.stroke).toEqual(initial);
  await replay("redo");
  expect((await read())?.stroke).toEqual(stroke);
});

it.each(["arrow", "rectangle", "callout"] as const)("keeps edited %s paint through resizing, reopening and the queued update", async tool => {
  const initial = makeStroke(tool, points, "Conference room", 640);
  incoming.push({ ...source, kind: "pen", stroke: initial, version: 7 });
  await view.refresh();
  await vi.waitFor(() => expect(current().version).toBe(7));
  const fields = markFields(initial);
  const stroke = editedStroke(initial, { ...fields, color: "#3b82f6", width: 3.333, opacity: .25, lineStyle: "dashDot",
    ...(tool === "arrow" && { start: "diamond", end: "solidTriangle" }),
    ...(tool === "rectangle" && { fillColor: "#ffff00", fillOpacity: .1 }),
    ...(tool === "callout" && { fontSizePx: 21.333 }),
  })!;
  await view.update(current(), stroke);
  await vi.waitFor(() => expect(current().version).toBe(8));
  const resized = dragMark(current().stroke, "br", 25, 20, 2, { width: 640, height: 800, rotation: 0 });
  expect(resized.points).not.toEqual(stroke.points);
  expect(markFields(resized)).toEqual(markFields(stroke));
  await view.update(current(), resized);
  expect(operations().at(-1)).toMatchObject({ type: "update", stroke: resized, expectedRevision: 8 });
  root.unmount();
  root = createRoot(document.createElement("div"));
  open();
  await vi.waitFor(() => expect(current()?.version).toBe(9));
  expect(current().stroke).toEqual(resized);
  expect(markFields(current().stroke)).toEqual(markFields(stroke));
});

it.each(["highlight", "underline", "strikeout", "squiggly"] as const)("saves %s words on the source page only and replays history", async kind => {
  const markup = { kind, text: "Lobby", quads: [quadFromRect({ left: .1, top: .1, right: .3, bottom: .2 })] };
  expect(view.saveMarkup(1, markup)).toBeUndefined();
  await view.saveMarkup(0, markup);
  expect(operations()).toMatchObject([{ type: "create", stroke: { textMarkup: markup } }]);
  await replay("undo");
  await replay("redo");
  expect(operations().map(op => op.type)).toEqual(["create", "delete", "restore"]);
  expect((await listPlanMarks("me", walk)).find(row => row.stroke.textMarkup)).toMatchObject({
    page_index: 0, kind: "highlighter", deleted_at: null, stroke: { textMarkup: markup },
  });
});

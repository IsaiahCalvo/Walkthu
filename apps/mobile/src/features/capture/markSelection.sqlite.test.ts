// @vitest-environment jsdom
import { createRequire } from "node:module";
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeLocalDatabase, listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { makeStroke, markPoint, type PlanMark } from "./marks";
import { usePlanMarks } from "./usePlanMarks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
vi.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => adapter }));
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
const source: PlanMark = {
  id: "source", kind: "highlighter", floor_id: "floor", walkthrough_id: "walk",
  page_index: 0, version: 4, deleted_at: null,
  stroke: makeStroke("highlighter", [markPoint(0.1, 0.5), markPoint(0.8, 0.5)]),
};
const fail = vi.fn();
let view: ReturnType<typeof usePlanMarks>;
let root: Root;
function Screen({ page, owner }: { page: number; owner?: string }) {
  view = usePlanMarks("me", "walk", "floor", page, fail, owner);
  return null;
}
function open(page = 0, owner?: string) {
  flushSync(() => root.render(createElement(Screen, { page, owner })));
}
const read = () => listPlanMarks("me", "walk");
const pick = () => view.pick(markPoint(0.4, 0.5), 1200, 800, 1);

beforeEach(async () => {
  await initializeLocalDatabase();
  db.exec("delete from plan_marks; delete from outbox; drop trigger if exists block_write;");
  await storePlanMarks("me", [source, { ...source, id: "other", page_index: 1 }]);
  root = createRoot(document.createElement("div"));
  open(0, "me");
  await vi.waitFor(() => expect(pick()?.id).toBe("source"));
});
afterEach(() => {
  root.unmount();
  expect(fail).not.toHaveBeenCalled();
});

it("duplicates with a fresh ID and undoes on the correct page, even after opening a different sheet", async () => {
  const mark = pick()!;
  expect(view.canEdit(mark)).toBe(true);
  await view.duplicate(mark);
  const copy = (await read()).find(row => row.id !== "source" && row.id !== "other")!;
  expect(copy).toMatchObject({ page_index: 0, kind: "highlighter", version: 1, deleted_at: null });
  expect(copy.stroke.points[0]!.xPct).toBeCloseTo(0.12);
  expect(copy.stroke.points[0]!.yPct).toBeCloseTo(0.52);
  expect((await read()).find(row => row.id === "source")).toEqual(source);
  expect(operations()).toEqual([{ type: "create", annotationId: copy.id, floorId: "floor", pageIndex: 0,
    kind: "highlighter", stroke: copy.stroke }]);
  open(1, "me");
  expect(pick()?.id).toBe("other");
  // The floor's history: the copy's step, on page 0.
  expect(view.history.undo).toEqual([0]);
  await expect(view.remove(mark)).rejects.toThrow(/changed/);
  open(0, "me");
  view.restoreHistory("undo");
  await view.waitForWrites();
  expect((await read()).find(row => row.id === copy.id)?.deleted_at).toBeTruthy();
  view.restoreHistory("redo");
  await view.waitForWrites();
  expect(operations().slice(1)).toEqual([
    { type: "delete", annotationId: copy.id, expectedRevision: 1 },
    { type: "restore", annotationId: copy.id, expectedRevision: 2 },
  ]);
});

it("rejects a duplicate queued behind deletion and rejects the stale pick again after Undo", async () => {
  const mark = pick()!;
  const deleting = view.remove(mark);
  const copying = view.duplicate(mark);
  await deleting;
  await expect(copying).rejects.toThrow(/changed/);
  view.restoreHistory("undo");
  await view.waitForWrites();
  await expect(view.remove(mark)).rejects.toThrow(/changed/);
  expect((await read()).find(row => row.id === "source")).toEqual({ ...source, version: 6 });
  expect(operations()).toEqual([
    { type: "delete", annotationId: "source", expectedRevision: 4 },
    { type: "restore", annotationId: "source", expectedRevision: 5 },
  ]);
});

it.each(["shared", undefined])("keeps %s ownership read-only and invalidates the old callback", async owner => {
  const old = view;
  const mark = pick()!;
  const queued = old.duplicate(mark);
  open(0, owner);
  await expect(queued).rejects.toThrow(/changed/);
  await vi.waitFor(() => expect(pick()).toBeTruthy());
  expect(view.canEdit(pick()!)).toBe(false);
  await expect(view.duplicate(mark)).rejects.toThrow(/View only/);
  await expect(view.remove(mark)).rejects.toThrow(/View only/);
  await expect(old.remove(mark)).rejects.toThrow(/changed/);
  expect(operations()).toHaveLength(0);
});

it("rolls back both the selected mark and history if SQLite cannot queue the delete", async () => {
  db.exec("create trigger block_write before insert on outbox begin select raise(abort, 'disk full'); end;");
  await expect(view.remove(pick()!)).rejects.toThrow(/disk full/);
  expect((await read()).find(row => row.id === "source")).toEqual(source);
  expect(operations()).toEqual([]);
  expect(view.history.undo).toHaveLength(0);
  db.exec("drop trigger block_write");
  await view.remove(pick()!);
  expect(operations()).toHaveLength(1);
});

it("applies the requested radius to the queued eraser without changing mark selection tolerance", async () => {
  const point = markPoint(0.4, 0.52);
  view.draw("eraser", [point], 1200, 800, 1, 6);
  await view.waitForWrites();
  expect(operations()).toHaveLength(0);
  view.draw("eraser", [point], 1200, 800, 1, 24);
  await view.waitForWrites();
  expect(operations()).toHaveLength(1);
});

it("keeps repeated copies distinct and undoes a double delete exactly once", async () => {
  const mark = pick()!;
  await view.duplicate(mark);
  await view.duplicate(mark);
  await vi.waitFor(() => expect(view.visible).toHaveLength(3));
  const [a, b] = view.visible.filter(row => row.id !== mark.id);
  expect(a!.id).not.toEqual(b!.id);
  expect(a!.stroke.points).not.toEqual(b!.stroke.points);
  const first = view.remove(b!);
  const late = view.remove(b!);
  await first;
  await expect(late).rejects.toThrow(/changed/);
  for (const direction of ["undo", "redo", "undo", "undo", "undo"] as const) {
    view.restoreHistory(direction);
    await view.waitForWrites();
  }
  await vi.waitFor(() => expect(view.visible).toEqual([source]));
  expect(operations().map(op => [op.type, op.annotationId])).toEqual([
    ["create", a!.id], ["create", b!.id], ["delete", b!.id],
    ["restore", b!.id], ["delete", b!.id], ["restore", b!.id],
    ["delete", b!.id], ["delete", a!.id],
  ]);
});

it("does not queue Duplicate or Delete on a locked or linked mark", async () => {
  for (const extra of [{ locked: true }, { layerId: "layer-1" }]) {
    open(0, "other");
    await storePlanMarks("me", [{ ...source, stroke: { ...source.stroke, ...extra } }]);
    open(0, "me");
    await vi.waitFor(() => expect(pick()?.stroke).toMatchObject(extra));
    const mark = pick()!;
    expect(view.canEdit(mark)).toBe(false);
    await expect(view.duplicate(mark)).rejects.toThrow(/no longer editable/);
    await expect(view.remove(mark)).rejects.toThrow(/no longer editable/);
  }
  expect(operations()).toEqual([]);
});

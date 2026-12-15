// @vitest-environment jsdom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type PlanMark } from "./marks";
import { usePlanMarks } from "./usePlanMarks";

// Match the renderer's React version, as in captureMediaLifecycle.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const db = vi.hoisted(() => ({
  listPlanMarks: vi.fn(async () => [] as PlanMark[]),
  storePlanMarks: vi.fn(async (_owner: string, _rows: PlanMark[], _edit: string) => {}),
}));
vi.mock("@/storage/localDatabase", () => db);
vi.mock("@/lib/ids", () => ({ createUuid: () => crypto.randomUUID() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const sync = vi.hoisted(() => vi.fn(async () => ({ deadLettered: 0 })));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: sync }));

let root: Root | undefined;
let view: ReturnType<typeof usePlanMarks>;
const fail = vi.fn();
const points = [{ xPct: 0.1, yPct: 0.1 }, { xPct: 0.7, yPct: 0.7 }];

function Screen({ page, owner }: { page: number; owner: string }) {
  view = usePlanMarks(owner, "walk", "floor", page, fail);
  return null;
}

function open(page: number, owner = "A") {
  flushSync(() => root!.render(createElement(Screen, { page, owner })));
}

function close() {
  root?.unmount();
  root = undefined;
}

beforeEach(() => {
  vi.clearAllMocks();
  root = createRoot(document.createElement("div"));
  open(0);
});
afterEach(close);

it.each(["turn page", "close", "switch account"])("saves both strokes if you %s before the first write finishes", async (exit) => {
  const gate = Promise.withResolvers<void>();
  db.storePlanMarks.mockImplementationOnce(() => gate.promise);
  view.draw("pen", points, 300, 400, 1);
  await vi.waitFor(() => expect(db.storePlanMarks).toHaveBeenCalledTimes(1));
  view.draw("line", points, 300, 400, 1);
  const stale = view;
  if (exit === "close") close();
  else if (exit === "turn page") open(1);
  else open(0, "B");
  stale.create("callout", points, "Late gesture");
  gate.resolve();
  await vi.waitFor(() => expect(db.storePlanMarks).toHaveBeenCalledTimes(2));
  expect(sync).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenLastCalledWith("A", { afterWrite: true });
  for (const [owner, rows, action] of db.storePlanMarks.mock.calls) {
    expect(owner).toBe("A");
    expect(action).toBe("create");
    expect(rows).toMatchObject([{ walkthrough_id: "walk", floor_id: "floor", page_index: 0 }]);
  }
  expect(fail).not.toHaveBeenCalled();
  if (root) {
    expect(view.visible).toEqual([]);
    expect(view.history.undo).toEqual([]);
  }
  if (exit === "turn page") {
    open(0);
    expect(view.visible).toHaveLength(2);
  }
});

it("finishes a queued erasure and undo at the right revisions after closing", async () => {
  const gate = Promise.withResolvers<void>();
  db.storePlanMarks.mockImplementationOnce(() => gate.promise);
  view.draw("pen", points, 300, 400, 1);
  await vi.waitFor(() => expect(db.storePlanMarks).toHaveBeenCalledTimes(1));
  view.draw("eraser", points, 300, 400, 1);
  view.restoreHistory("undo");
  close();
  gate.resolve();
  await vi.waitFor(() => expect(db.storePlanMarks).toHaveBeenCalledTimes(3));
  const [first] = db.storePlanMarks.mock.calls[0][1];
  expect(db.storePlanMarks.mock.calls.map(([, [mark], action]) => [mark.id, mark.version, action])).toEqual([
    [first.id, 1, "create"], [first.id, 2, "delete"], [first.id, 3, "restore"],
  ]);
  expect(fail).not.toHaveBeenCalled();
});

it.each(["highlighter", "rectangle", "ellipse"] as const)("saves and undoes a %s without accepting a stray tap", async tool => {
  view.draw(tool, points.slice(0, 1), 300, 400, 1);
  if (tool !== "highlighter") {
    view.draw(tool, [points[0]!, { ...points[0]!, yPct: 0.6 }], 300, 400, 1);
    view.draw(tool, [points[0]!, { xPct: 0.100001, yPct: 0.6 }], 300, 400, 1);
  }
  view.draw(tool, points, 300, 400, 1);
  await vi.waitFor(() => expect(view.visible).toHaveLength(1));
  const row = view.visible[0]!;
  if (tool === "highlighter") expect(row).toMatchObject({ kind: "highlighter", stroke: { opacity: 0.5, points } });
  else expect(row.stroke.shape?.kind).toBe(tool === "rectangle" ? "rect" : "ellipse");
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.visible).toHaveLength(0));
  view.restoreHistory("redo");
  await vi.waitFor(() => expect(view.visible[0]?.stroke).toEqual(row.stroke));
  expect(db.storePlanMarks.mock.calls.map(call => call[2])).toEqual(["create", "delete", "restore"]);
});

it("holds web opening for a local write and reports a failed save", async () => {
  const write = Promise.withResolvers<void>();
  db.storePlanMarks.mockImplementationOnce(() => write.promise);
  view.draw("highlighter", points, 300, 400, 1);
  const done = vi.fn();
  const settled = view.waitForWrites().then(done);
  await vi.waitFor(() => expect(db.storePlanMarks).toHaveBeenCalledOnce());
  expect(done).not.toHaveBeenCalled();
  write.reject(new Error("disk full"));
  await expect(settled).rejects.toThrow("disk full");
  expect(done).not.toHaveBeenCalled();
});

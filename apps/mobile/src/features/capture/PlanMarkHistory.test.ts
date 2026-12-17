// @vitest-environment jsdom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeStroke, markPoint, type MarkStroke, type PlanMark } from "./marks";
import { usePlanMarks } from "./usePlanMarks";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const db = vi.hoisted(() => ({
  records: new Map<string, PlanMark>(),
  incoming: [] as PlanMark[],
  listPlanMarks: vi.fn(async () => structuredClone([...db.records.values()])),
  storePlanMarks: vi.fn(async (_user: string, rows: PlanMark[], _action: string) => {
    for (const row of rows) db.records.set(row.id, structuredClone(row));
  }),
}));
vi.mock("@/storage/localDatabase", () => db);
vi.mock("@/lib/ids", () => ({ createUuid: () => crypto.randomUUID() }));
vi.mock("@/lib/supabase", () => {
  const query = {
    select: () => query, eq: () => query, order: () => query,
    range: async () => ({ data: db.incoming, error: null }),
  };
  return { supabase: { from: () => query } };
});
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: async () => ({ deadLettered: 0 }) }));

let root: Root;
let view: ReturnType<typeof usePlanMarks>;
const fail = vi.fn();
const points = [markPoint(0.1, 0.5), markPoint(0.45, 0.5), markPoint(0.9, 0.5)];
function Screen({ page, floor, owner, walk }: { page: number; floor: string; owner: string; walk: string }) {
  view = usePlanMarks(owner, walk, floor, page, fail);
  return null;
}
function open(page: number, floor = "floor", owner = "owner", walk = "walk") {
  flushSync(() => root.render(createElement(Screen, { page, floor, owner, walk })));
}
const actions = () => db.storePlanMarks.mock.calls.map(([, , action]) => action);

beforeEach(() => {
  vi.clearAllMocks();
  db.records.clear();
  db.incoming = [];
  root = createRoot(document.createElement("div"));
});
afterEach(() => {
  root.unmount();
  expect(fail).not.toHaveBeenCalled();
});

it("persists pen samples, erases the whole mark and keeps redo after an empty swipe", async () => {
  open(0);
  view.draw("pen", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.visible[0]?.stroke.points).toEqual(points));
  const original = view.visible[0]!;
  root.unmount();
  root = createRoot(document.createElement("div"));
  open(0);
  await vi.waitFor(() => expect(view.visible).toEqual([original]));
  view.draw("eraser", [markPoint(0.65, 0.5)], 4000, 2000, 4);
  await vi.waitFor(() => expect(view.visible).toEqual([]));
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.visible[0]?.stroke).toEqual(original.stroke));
  expect(view.history.undo).toHaveLength(0);
  expect(view.history.redo).toHaveLength(1);
  view.draw("eraser", [markPoint(0.5, 0.8)], 1000, 500, 1);
  view.restoreHistory("redo");
  await vi.waitFor(() => expect(view.visible).toEqual([]));
  expect(actions()).toEqual(["create", "delete", "restore", "delete"]);
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toHaveLength(1));
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.redo).toHaveLength(0));
  expect(view.visible).toHaveLength(2);
  expect(view.visible[0]?.stroke).toEqual(original.stroke);
  expect(view.visible[1]?.stroke.points).toEqual([points[0], points[2]]);
});

it("erases just the crossing unlocked members in one undo step, retaining group and style", async () => {
  const groupId = "00000000-0000-4000-8000-000000000017";
  const curve = { ...makeStroke("line", points), groupId, lineStyle: "longDash" as const,
    shape: { kind: "line" as const, midpoint: markPoint(0.5, 0.25), startArrowheadStyle: "openCircle" as const } };
  function seed(id: string, stroke: MarkStroke, page = 0) {
    db.records.set(id, { id, walkthrough_id: "walk", floor_id: "floor", page_index: page,
      version: 1, deleted_at: null, stroke });
  }
  seed("curve", curve);
  seed("line", { ...curve, shape: { kind: "line" } });
  seed("other", { ...curve, color: "#091123" });
  seed("locked", { ...curve, locked: true });
  seed("other page", curve, 1);
  open(0);
  await vi.waitFor(() => expect(view.visible).toHaveLength(4));
  view.draw("eraser", [markPoint(0.5, 0.1), markPoint(0.5, 0.4)], 4000, 2000, 4);
  await vi.waitFor(() => expect(view.visible.map(({ id }) => id)).toEqual(["line", "locked"]));
  expect(view.history.undo).toHaveLength(1);
  expect(db.records.get("other page")?.version).toBe(1);
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.visible).toHaveLength(4));
  expect(view.visible[0]?.stroke).toEqual(curve);
  expect(view.visible[2]?.stroke).toEqual({ ...curve, color: "#091123" });
  expect(actions()).toEqual(["delete", "restore"]);
});

it("retains undo and redo on return to a sheet without replaying stale gestures", async () => {
  open(0);
  view.draw("arrow", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  const stale = view;
  open(1);
  stale.restoreHistory("undo");
  stale.draw("line", points, 1000, 500, 1);
  open(0);
  expect(view.history.undo).toHaveLength(1);
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.visible).toHaveLength(0));
  open(1);
  open(0);
  expect(view.history.redo).toHaveLength(1);
  view.restoreHistory("redo");
  await vi.waitFor(() => expect(view.visible).toHaveLength(1));
  expect(actions()).toEqual(["create", "delete", "restore"]);
  expect(db.storePlanMarks.mock.calls.map(([, [row]]) => [row.page_index, row.version])).toEqual([
    [0, 1], [0, 2], [0, 3],
  ]);
});

it("isolates floor histories even with a pending write and fresh callbacks on return", async () => {
  open(0);
  const gate = Promise.withResolvers<void>();
  db.storePlanMarks.mockImplementationOnce(async (_user, rows) => {
    await gate.promise;
    db.records.set(rows[0]!.id, rows[0]!);
  });
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(actions()).toEqual(["create"]));
  open(0, "second");
  expect(view.history.undo).toHaveLength(0);
  view.draw("pen", points, 1000, 500, 1);
  open(0);
  gate.resolve();
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toHaveLength(1));
  open(0, "second");
  expect(view.visible[0]?.stroke.points).toEqual(points);
  expect(view.history.redo).toHaveLength(0);
  expect(view.history.undo).toHaveLength(1);
  expect(db.storePlanMarks.mock.calls.map(([, [row]]) => row.floor_id)).toEqual(["floor", "second", "floor"]);
});

it.each(["owner", "walk"])("does not reuse retained sheet history after changing %s", async (field) => {
  open(0);
  view.draw("pen", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  const first = view;
  open(0, "floor", field === "owner" ? "other" : "owner", field === "walk" ? "other" : "walk");
  expect(view.history.undo).toHaveLength(0);
  first.restoreHistory("undo");
  open(0);
  expect(view.history.undo).toHaveLength(0);
  await view.refresh();
  expect(actions()).toEqual(["create"]);
});

it.each(["revision", "move", "lock", "missing"])("invalidates only the changed sheet after a remote %s", async (change) => {
  open(0);
  view.draw("pen", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  const old = view.visible[0]!;
  open(1);
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toEqual([0, 1]));
  if (change === "missing") db.records.delete(old.id);
  else db.incoming = [change === "move" ? { ...old, page_index: 2 } :
    change === "lock" ? { ...old, stroke: { ...old.stroke, locked: true } } : { ...old, version: 2 }];
  await view.refresh();
  await vi.waitFor(() => expect(view.history.undo).toEqual([1]));
  open(0);
  expect(view.history.undo).toEqual([1]);
  view.restoreHistory("undo");
  open(1);
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toEqual([1]));
  expect(db.storePlanMarks.mock.calls.filter(([, , action]) => action === "delete").map(([, [row]]) => row.page_index)).toEqual([1]);
});

it("rejects a stale server copy after undo and retains the next revision for redo", async () => {
  open(0);
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  db.incoming = [view.visible[0]!];
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toHaveLength(1));
  await view.refresh();
  view.restoreHistory("redo");
  await vi.waitFor(() => expect(view.visible[0]?.version).toBe(3));
  expect(actions()).toEqual(["create", "delete", "restore"]);
});

it("does not replay a queued Undo against a synced edit after a transient read failure", async () => {
  open(0);
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toHaveLength(1));
  db.incoming = [{ ...view.visible[0]!, version: 3 }];
  db.listPlanMarks.mockRejectedValueOnce(new Error("read failed"));
  await expect(view.refresh()).rejects.toThrow("read failed");
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.visible[0]?.version).toBe(3));
  expect(view.history.undo).toHaveLength(0);
  expect(actions()).toEqual(["create", undefined]);
});

// Review (KAL-950): Undo acted on the page in use, which follows the page
// counted on screen, not on the user's last change. Survey's history covers
// the whole document.
it("undoes and redoes the floor's newest change, whichever page is in use", async () => {
  open(0);
  view.draw("line", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toEqual([0]));
  open(1);
  view.draw("arrow", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toEqual([0, 1]));
  // Scrolled back to page 0: Undo still takes the arrow off page 1 first.
  open(0);
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toEqual([1]));
  view.restoreHistory("undo");
  await vi.waitFor(() => expect(view.history.redo).toEqual([1, 0]));
  expect(db.storePlanMarks.mock.calls.map(([, [row], action]) => [action, row.page_index])).toEqual([
    ["create", 0], ["create", 1], ["delete", 1], ["delete", 0],
  ]);
  // Redo from page 1 brings back page 0's line first.
  open(1);
  view.restoreHistory("redo");
  await vi.waitFor(() => expect(view.history.undo).toEqual([0]));
  expect(db.storePlanMarks.mock.calls.at(-1)).toMatchObject([expect.anything(), [{ page_index: 0 }], "restore"]);
  // A new change on any page ends every Redo of the floor.
  view.draw("pen", points, 1000, 500, 1);
  await vi.waitFor(() => expect(view.history.undo).toEqual([0, 1]));
  expect(view.history.redo).toEqual([]);
  open(0);
  expect(view.history.redo).toEqual([]);
  view.restoreHistory("redo");
  await view.waitForWrites();
  expect(actions().at(-1)).toBe("create");
});

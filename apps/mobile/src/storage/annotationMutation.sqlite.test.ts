// The phone plan page's mark saves (KAL-953 step 2) on the real local schema:
// one transaction per mutation, one outbox operation per change.
import { createRequire } from "node:module";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("expo-sqlite", () => ({ openDatabaseAsync: async () => adapter }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

type Params = Array<string | number | null>;
type Database = {
  exec(sql: string): void;
  prepare(sql: string): { run(...values: Params): unknown; get(...values: Params): unknown; all(...values: Params): unknown[] };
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

const { applyAnnotationMutation, initializeLocalDatabase, listPlanMarks } = await import("./localDatabase");

const walk = "bbffee00-0000-4000-b000-000000000001";
const floor = "bbffee00-0000-4000-b000-000000000002";
const a = "bbffee00-0000-4000-b000-000000000003";
const b = "bbffee00-0000-4000-b000-000000000004";
const mutation = "bbffee00-0000-4000-b000-000000000009";
const scope = { floorIds: [floor] };
const stroke = { points: [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.3, yPct: 0.4 }], color: "#000000", widthPx: 2, opacity: 1 };

function queued() {
  return db.prepare("select payload from outbox where entity = 'annotation' and owner_id = 'me' order by rowid").all()
    .map((row) => JSON.parse((row as { payload: string }).payload) as { mutationId: string; operation: { type: string } });
}

beforeEach(async () => {
  await initializeLocalDatabase();
  db.exec(`delete from plan_marks; delete from outbox; delete from walkthroughs; delete from walkthrough_cache_access;
    insert into walkthroughs (id,name,status,owner_id,updated_at) values ('${walk}','Test','active','me','now');
    insert into walkthrough_cache_access values ('me','${walk}');`);
});

it("creates, changes, deletes and brings back marks, each change its own outbox operation", async () => {
  const created = await applyAnnotationMutation("me", {
    walkthroughId: walk,
    mutationId: mutation,
    operations: [
      { type: "create", annotationId: a, floorId: floor, pageIndex: 2, kind: "pen", stroke },
      { type: "create", annotationId: b, floorId: floor, pageIndex: 2, kind: "highlighter", stroke },
    ],
  }, scope);
  expect(created).toMatchObject({ ok: true, mutationId: mutation, annotations: [{ id: a, revision: 1, deletedAt: null }, { id: b, revision: 1 }] });
  const moved = { ...stroke, points: [{ xPct: 0.5, yPct: 0.5 }] };
  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation,
    operations: [{ type: "update", annotationId: a, expectedRevision: 1, stroke: moved }],
  }, scope)).resolves.toMatchObject({ ok: true, annotations: [{ id: a, revision: 2, stroke: moved }] });
  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation, operations: [{ type: "delete", annotationId: b, expectedRevision: 1 }],
  }, scope)).resolves.toMatchObject({ ok: true, annotations: [{ id: b, revision: 2 }] });
  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation, operations: [{ type: "restore", annotationId: b, expectedRevision: 2 }],
  }, scope)).resolves.toMatchObject({ ok: true, annotations: [{ id: b, revision: 3, deletedAt: null }] });

  const marks = await listPlanMarks("me", walk);
  expect(marks.find((m) => m.id === a)).toMatchObject({ version: 2, floor_id: floor, page_index: 2, kind: "pen", stroke: moved });
  expect(marks.find((m) => m.id === b)).toMatchObject({ version: 3, deleted_at: null, kind: "highlighter" });
  const ops = queued();
  expect(ops.map((op) => op.operation.type)).toEqual(["create", "create", "update", "delete", "restore"]);
  // Each queued operation replays on its own, so each has its own mutation id.
  expect(new Set(ops.map((op) => op.mutationId)).size).toBe(5);
  expect(ops[2]!.operation).toEqual({ type: "update", annotationId: a, expectedRevision: 1, stroke: moved });
});

it("saves nothing when any change is refused", async () => {
  await applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation,
    operations: [{ type: "create", annotationId: a, floorId: floor, pageIndex: 0, kind: "pen", stroke }],
  }, scope);
  const stale = await applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation,
    operations: [
      { type: "create", annotationId: b, floorId: floor, pageIndex: 0, kind: "pen", stroke },
      { type: "update", annotationId: a, expectedRevision: 7, stroke },
    ],
  }, scope);
  expect(stale).toEqual({ ok: false, reason: "This mark changed. Select it again." });
  expect((await listPlanMarks("me", walk)).map((m) => m.id)).toEqual([a]);
  expect(queued()).toHaveLength(1);

  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation, operations: [{ type: "explode", annotationId: a }],
  }, scope)).resolves.toEqual({ ok: false, reason: "Invalid annotation mutation." });
  await expect(applyAnnotationMutation("someone-else", {
    walkthroughId: walk, mutationId: mutation,
    operations: [{ type: "create", annotationId: b, floorId: floor, pageIndex: 0, kind: "pen", stroke }],
  }, scope)).resolves.toEqual({ ok: false, reason: "This walkthrough is no longer available to edit." });
});

it("refuses a new mark on a floor the walkthrough doesn't have, and a change to a locked mark", async () => {
  const elsewhere = "bbffee00-0000-4000-b000-0000000000ff";
  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation,
    operations: [{ type: "create", annotationId: a, floorId: elsewhere, pageIndex: 0, kind: "pen", stroke }],
  }, scope)).resolves.toEqual({ ok: false, reason: "Plan not found." });
  expect(await listPlanMarks("me", walk)).toEqual([]);

  await expect(applyAnnotationMutation("me", {
    walkthroughId: walk, mutationId: mutation,
    operations: [{ type: "create", annotationId: a, floorId: floor, pageIndex: 0, kind: "pen", stroke: { ...stroke, locked: true } }],
  }, scope)).resolves.toMatchObject({ ok: true });
  for (const op of [
    { type: "update", annotationId: a, expectedRevision: 1, stroke },
    { type: "delete", annotationId: a, expectedRevision: 1 },
  ]) {
    await expect(applyAnnotationMutation("me", { walkthroughId: walk, mutationId: mutation, operations: [op] }, scope))
      .resolves.toEqual({ ok: false, reason: "This mark is locked." });
  }
  expect((await listPlanMarks("me", walk))[0]).toMatchObject({ version: 1, deleted_at: null, stroke: { locked: true } });
  expect(queued()).toHaveLength(1);
});
